import type { Response } from "express";
import type { OAuthRegisteredClientsStore } from "@modelcontextprotocol/sdk/server/auth/clients.js";
import {
  InvalidClientMetadataError,
  InvalidGrantError,
  InvalidScopeError,
  InvalidTargetError,
  InvalidTokenError,
} from "@modelcontextprotocol/sdk/server/auth/errors.js";
import type {
  AuthorizationParams,
  OAuthServerProvider,
} from "@modelcontextprotocol/sdk/server/auth/provider.js";
import type { AuthInfo } from "@modelcontextprotocol/sdk/server/auth/types.js";
import {
  OAuthClientInformationFullSchema,
  type OAuthClientInformationFull,
  type OAuthTokens,
} from "@modelcontextprotocol/sdk/shared/auth.js";
import type { CollectionReference, Firestore, Transaction } from "firebase-admin/firestore";
import { z } from "zod";
import { converter } from "../store/converter.js";
import { timestampConverter } from "./converter.js";
import type { Identity } from "./identity.js";
import {
  loginPageCsp,
  renderLoginPage,
  type FirebaseWebConfig,
} from "../../core/oauth/loginPage.js";
import { mcpResourceUrl, normalizeResource } from "./resource.js";
import {
  codeDocSchema,
  pendingDocSchema,
  tokenDocSchema,
  type CodeDoc,
  type PendingDoc,
  type TokenDoc,
} from "../../core/oauth/schemas.js";
import { hashSecret, newSecret } from "./secrets.js";

/** How long an access token is valid. */
export const ACCESS_TOKEN_TTL_SECONDS = 60 * 60;
/** How long a refresh token family lasts from the code exchange; rotation does not extend it. */
export const REFRESH_TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60;
/** How long an authorization code can be exchanged for tokens. */
export const AUTH_CODE_TTL_SECONDS = 5 * 60;
/** How long the user has to sign in on the login page. */
export const PENDING_AUTH_TTL_SECONDS = 10 * 60;

/** Name of the cookie that ties the login page to the browser that requested it (the only cookie Firebase Hosting forwards). */
export const NONCE_COOKIE = "__session";
export const LOGIN_CALLBACK_PATH = "/login/callback";

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);
const NONCE_FORMAT = /^[A-Za-z0-9_-]{43}$/;

export interface OAuthProviderDeps {
  firestore: Firestore;
  clock: () => Date;
  /** The public origin of this server; the authorization server issuer. */
  issuerUrl: URL;
  identity: Identity;
  firebase: FirebaseWebConfig;
  authEmulatorUrl: string | undefined;
}

export interface LoginCompletion {
  pendingId: string;
  idToken: string;
  /** The value of the nonce cookie the browser sent, if any. */
  nonce: string | undefined;
}

export type LoginResult =
  { ok: true; redirectTo: string } | { ok: false; status: 400 | 403; message: string };

/** The value of one cookie in a `Cookie` header. */
export function cookieValue(header: string | undefined, name: string): string | undefined {
  const pair = header?.split(";").find((part) => part.trim().startsWith(`${name}=`));
  return pair?.trim().slice(name.length + 1);
}

const nonEmpty = (scopes: readonly string[] | undefined): string[] =>
  (scopes ?? []).filter((scope) => scope !== "");

type TokenGrant = Pick<TokenDoc, "uid" | "clientId" | "resource" | "familyId">;

/** The outcome of a transaction that exchanges a single-use secret: new tokens, or the family whose secret was reused. */
type Exchange = { tokens: OAuthTokens } | { reusedFamilyId: string };

/** OAuth 2.1 authorization server backed by Firestore and Google sign-in through Firebase Auth. */
export class FirebaseOAuthProvider implements OAuthServerProvider {
  private readonly deps: OAuthProviderDeps;
  private readonly resourceUrl: URL;

  constructor(deps: OAuthProviderDeps) {
    this.deps = deps;
    this.resourceUrl = mcpResourceUrl(deps.issuerUrl);
  }

  private get clients(): CollectionReference<OAuthClientInformationFull> {
    return this.deps.firestore
      .collection("oauth_clients")
      .withConverter(converter(OAuthClientInformationFullSchema));
  }
  private get tokens(): CollectionReference<TokenDoc> {
    return this.deps.firestore
      .collection("oauth_tokens")
      .withConverter(timestampConverter(tokenDocSchema));
  }
  private get codes(): CollectionReference<CodeDoc> {
    return this.deps.firestore
      .collection("oauth_codes")
      .withConverter(timestampConverter(codeDocSchema));
  }
  private get pending(): CollectionReference<PendingDoc> {
    return this.deps.firestore
      .collection("oauth_pending")
      .withConverter(timestampConverter(pendingDocSchema));
  }

  private now(): Date {
    return this.deps.clock();
  }

  private isExpired(expiresAt: Date): boolean {
    return expiresAt.getTime() <= this.now().getTime();
  }

  private after(seconds: number): Date {
    return new Date(this.now().getTime() + seconds * 1000);
  }

  get clientsStore(): OAuthRegisteredClientsStore {
    return {
      getClient: async (clientId) =>
        z.uuid().safeParse(clientId).success
          ? (await this.clients.doc(clientId).get()).data()
          : undefined,
      registerClient: async (client) => {
        const method = client.token_endpoint_auth_method;
        if (method !== undefined && method !== "none") {
          throw new InvalidClientMetadataError(
            'Only public clients are supported: use token_endpoint_auth_method "none".',
          );
        }
        for (const uri of client.redirect_uris) {
          const { protocol, hostname } = new URL(uri);
          if (protocol !== "https:" && !(protocol === "http:" && LOOPBACK_HOSTS.has(hostname))) {
            throw new InvalidClientMetadataError(
              "A redirect URI must use https, or http on a loopback host.",
            );
          }
        }
        // The SDK has already added the generated id; the registered client is a public client without a secret.
        const { client_id } = z.object({ client_id: z.string() }).parse(client);
        const registered: OAuthClientInformationFull = {
          ...client,
          client_id,
          token_endpoint_auth_method: "none",
          client_secret: undefined,
          client_secret_expires_at: undefined,
        };
        await this.clients.doc(client_id).set(registered);
        return registered;
      },
    };
  }

  async authorize(
    client: OAuthClientInformationFull,
    params: AuthorizationParams,
    res: Response,
  ): Promise<void> {
    this.requireSameResource(params.resource, this.resourceUrl.href);
    const pendingId = newSecret();
    // A browser keeps one nonce cookie, so several authorizations started in it stay completable.
    const existing = cookieValue(res.req.headers.cookie, NONCE_COOKIE);
    const nonce = existing !== undefined && NONCE_FORMAT.test(existing) ? existing : newSecret();
    await this.pending.doc(hashSecret(pendingId)).set({
      clientId: client.client_id,
      redirectUri: params.redirectUri,
      codeChallenge: params.codeChallenge,
      ...(params.state === undefined ? {} : { state: params.state }),
      scopes: nonEmpty(params.scopes),
      resource: this.resourceUrl.href,
      nonceHash: hashSecret(nonce),
      expiresAt: this.after(PENDING_AUTH_TTL_SECONDS),
    });
    const cspNonce = newSecret();
    const redirect = new URL(params.redirectUri);
    res
      .cookie(NONCE_COOKIE, nonce, {
        httpOnly: true,
        sameSite: "strict",
        secure: this.deps.issuerUrl.protocol === "https:",
        path: LOGIN_CALLBACK_PATH,
        maxAge: PENDING_AUTH_TTL_SECONDS * 1000,
      })
      .set({
        "content-security-policy": loginPageCsp(
          cspNonce,
          this.deps.firebase.authDomain,
          this.deps.authEmulatorUrl === undefined
            ? undefined
            : new URL(this.deps.authEmulatorUrl).origin,
        ),
        "x-content-type-options": "nosniff",
        "referrer-policy": "no-referrer",
      })
      .type("html")
      .send(
        renderLoginPage({
          pendingId,
          clientName: client.client_name ?? client.client_id,
          redirectHost: redirect.host,
          redirectIsLoopback: LOOPBACK_HOSTS.has(redirect.hostname),
          callbackUrl: new URL(LOGIN_CALLBACK_PATH, this.deps.issuerUrl).href,
          firebase: this.deps.firebase,
          authEmulatorUrl: this.deps.authEmulatorUrl,
          cspNonce,
        }),
      );
  }

  /** Signs the user in with the Firebase ID token the login page posted and issues the authorization code. */
  async completeLogin(input: LoginCompletion): Promise<LoginResult> {
    const user = await this.deps.identity.verifyIdToken(input.idToken);
    if (user === null) {
      return { ok: false, status: 403, message: "Sign in with a Google account." };
    }
    const nonceHash = input.nonce === undefined ? undefined : hashSecret(input.nonce);
    const code = newSecret();
    const pending = await this.deps.firestore.runTransaction(async (tx) => {
      const ref = this.pending.doc(hashSecret(input.pendingId));
      const stored = (await tx.get(ref)).data();
      if (
        stored === undefined ||
        this.isExpired(stored.expiresAt) ||
        stored.nonceHash !== nonceHash
      ) {
        return undefined;
      }
      tx.delete(ref);
      tx.set(this.codes.doc(hashSecret(code)), {
        uid: user.uid,
        clientId: stored.clientId,
        scopes: stored.scopes,
        resource: stored.resource,
        familyId: newSecret(),
        expiresAt: this.after(AUTH_CODE_TTL_SECONDS),
        redirectUri: stored.redirectUri,
        codeChallenge: stored.codeChallenge,
        used: false,
      });
      return stored;
    });
    if (pending === undefined) {
      return {
        ok: false,
        status: 400,
        message:
          "This sign-in request expired or was already used: start again from your MCP client.",
      };
    }
    const redirect = new URL(pending.redirectUri);
    redirect.searchParams.set("code", code);
    if (pending.state !== undefined) {
      redirect.searchParams.set("state", pending.state);
    }
    redirect.searchParams.set("iss", this.deps.issuerUrl.href);
    return { ok: true, redirectTo: redirect.href };
  }

  async challengeForAuthorizationCode(
    client: OAuthClientInformationFull,
    authorizationCode: string,
  ): Promise<string> {
    const code = (await this.codes.doc(hashSecret(authorizationCode)).get()).data();
    if (code?.clientId !== client.client_id || this.isExpired(code.expiresAt)) {
      throw new InvalidGrantError(
        "The authorization code is invalid, expired or was already used.",
      );
    }
    if (code.used) {
      await this.revokeFamily(code.familyId);
      throw new InvalidGrantError(
        "The authorization code is invalid, expired or was already used.",
      );
    }
    return code.codeChallenge;
  }

  async exchangeAuthorizationCode(
    client: OAuthClientInformationFull,
    authorizationCode: string,
    _codeVerifier?: string,
    redirectUri?: string,
    resource?: URL,
  ): Promise<OAuthTokens> {
    const exchange = await this.deps.firestore.runTransaction<Exchange>(async (tx) => {
      const ref = this.codes.doc(hashSecret(authorizationCode));
      const code = (await tx.get(ref)).data();
      if (code?.clientId !== client.client_id || this.isExpired(code.expiresAt)) {
        throw new InvalidGrantError(
          "The authorization code is invalid, expired or was already used.",
        );
      }
      if (code.used) {
        return { reusedFamilyId: code.familyId };
      }
      if (redirectUri !== undefined && redirectUri !== code.redirectUri) {
        throw new InvalidGrantError("redirect_uri does not match the authorization request.");
      }
      this.requireSameResource(resource, code.resource);
      tx.update(ref, { used: true });
      return {
        tokens: this.stageTokens(tx, code, {
          accessScopes: code.scopes,
          refreshScopes: code.scopes,
          refreshExpiresAt: this.after(REFRESH_TOKEN_TTL_SECONDS),
        }),
      };
    });
    return this.tokensOrRevoke(
      exchange,
      "The authorization code is invalid, expired or was already used.",
    );
  }

  async exchangeRefreshToken(
    client: OAuthClientInformationFull,
    refreshToken: string,
    scopes?: string[],
    resource?: URL,
  ): Promise<OAuthTokens> {
    const invalid = "The refresh token is invalid, expired or was already used.";
    const ref = this.tokens.doc(hashSecret(refreshToken));
    const peeked = (await ref.get()).data();
    if (peeked?.kind === "refresh" && !(await this.deps.identity.isActiveUser(peeked.uid))) {
      throw new InvalidGrantError(invalid);
    }
    const exchange = await this.deps.firestore.runTransaction<Exchange>(async (tx) => {
      const stored = (await tx.get(ref)).data();
      if (
        stored?.kind !== "refresh" ||
        stored.clientId !== client.client_id ||
        this.isExpired(stored.expiresAt)
      ) {
        throw new InvalidGrantError(invalid);
      }
      if (stored.used) {
        return { reusedFamilyId: stored.familyId };
      }
      const requested = nonEmpty(scopes);
      if (requested.some((scope) => !stored.scopes.includes(scope))) {
        throw new InvalidScopeError(
          "The requested scope exceeds the scope granted by the refresh token.",
        );
      }
      this.requireSameResource(resource, stored.resource);
      tx.update(ref, { used: true });
      return {
        tokens: this.stageTokens(tx, stored, {
          accessScopes: requested.length > 0 ? requested : stored.scopes,
          refreshScopes: stored.scopes,
          refreshExpiresAt: stored.expiresAt,
        }),
      };
    });
    return this.tokensOrRevoke(exchange, invalid);
  }

  async verifyAccessToken(token: string): Promise<AuthInfo> {
    const stored = (await this.tokens.doc(hashSecret(token)).get()).data();
    if (stored?.kind !== "access" || this.isExpired(stored.expiresAt)) {
      throw new InvalidTokenError("The access token is invalid or expired.");
    }
    return {
      token,
      clientId: stored.clientId,
      scopes: stored.scopes,
      expiresAt: Math.floor(stored.expiresAt.getTime() / 1000),
      resource: new URL(stored.resource),
      extra: { uid: stored.uid },
    };
  }

  private async tokensOrRevoke(exchange: Exchange, message: string): Promise<OAuthTokens> {
    if ("reusedFamilyId" in exchange) {
      await this.revokeFamily(exchange.reusedFamilyId);
      throw new InvalidGrantError(message);
    }
    return exchange.tokens;
  }

  /** Deletes every token descended from one authorization. */
  private async revokeFamily(familyId: string): Promise<void> {
    const family = await this.deps.firestore
      .collection("oauth_tokens")
      .where("familyId", "==", familyId)
      .get();
    await Promise.all(family.docs.map((doc) => doc.ref.delete()));
  }

  private requireSameResource(requested: URL | undefined, expected: string): void {
    if (requested !== undefined && normalizeResource(requested) !== normalizeResource(expected)) {
      throw new InvalidTargetError(`The only valid resource is ${expected}.`);
    }
  }

  /** Writes a new access and refresh token in the transaction and returns them. */
  private stageTokens(
    tx: Transaction,
    grant: TokenGrant,
    options: { accessScopes: string[]; refreshScopes: string[]; refreshExpiresAt: Date },
  ): OAuthTokens {
    const accessToken = newSecret();
    const refreshToken = newSecret();
    const identity = {
      uid: grant.uid,
      clientId: grant.clientId,
      resource: grant.resource,
      familyId: grant.familyId,
    };
    tx.set(this.tokens.doc(hashSecret(accessToken)), {
      ...identity,
      kind: "access",
      scopes: options.accessScopes,
      expiresAt: this.after(ACCESS_TOKEN_TTL_SECONDS),
      used: false,
    });
    tx.set(this.tokens.doc(hashSecret(refreshToken)), {
      ...identity,
      kind: "refresh",
      scopes: options.refreshScopes,
      expiresAt: options.refreshExpiresAt,
      used: false,
    });
    return {
      access_token: accessToken,
      token_type: "Bearer",
      expires_in: ACCESS_TOKEN_TTL_SECONDS,
      refresh_token: refreshToken,
      ...(options.accessScopes.length > 0 ? { scope: options.accessScopes.join(" ") } : {}),
    };
  }
}
