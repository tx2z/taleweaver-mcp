import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { authorizationHandler } from "@modelcontextprotocol/sdk/server/auth/handlers/authorize.js";
import { clientRegistrationHandler } from "@modelcontextprotocol/sdk/server/auth/handlers/register.js";
import { tokenHandler } from "@modelcontextprotocol/sdk/server/auth/handlers/token.js";
import { requireBearerAuth } from "@modelcontextprotocol/sdk/server/auth/middleware/bearerAuth.js";
import type { OAuthTokenVerifier } from "@modelcontextprotocol/sdk/server/auth/provider.js";
import {
  createOAuthMetadata,
  getOAuthProtectedResourceMetadataUrl,
  mcpAuthMetadataRouter,
} from "@modelcontextprotocol/sdk/server/auth/router.js";
import type { Rng } from "@taleweaver/core";
import express, {
  type Express,
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
} from "express";
import { rateLimit } from "express-rate-limit";
import type { Firestore } from "firebase-admin/firestore";
import type { Content } from "./content.js";
import { apiRouter } from "./api/routes.js";
import type { SessionVerifier } from "./api/sessions.js";
import { createMcpServer } from "./server.js";
import { Store } from "./store/store.js";
import { describeError } from "../core/errors.js";
import {
  cookieValue,
  LOGIN_CALLBACK_PATH,
  NONCE_COOKIE,
  type FirebaseOAuthProvider,
} from "./oauth/provider.js";
import { mcpResourceUrl, MCP_PATH } from "./oauth/resource.js";
import { loginCallbackBodySchema } from "../core/oauth/schemas.js";
import type { ToolContext } from "./tools/context.js";

const MCP_RATE_WINDOW_MS = 60 * 1000;
/** MCP requests one user can make per window, counted by each running instance of the function. */
export const MCP_RATE_MAX_REQUESTS = 120;

export interface AppDeps {
  /** The authorization server: dynamic client registration, authorization, tokens and the login callback. */
  oauth: FirebaseOAuthProvider;
  /** Resolves the Bearer access token of an MCP request; the real server passes `oauth`. */
  tokenVerifier: OAuthTokenVerifier;
  /** Public origin of this server; the OAuth issuer and the only origin the `/api` routes accept. */
  issuerUrl: URL;
  /** Resolves the Firebase ID token of an `/api` request. */
  sessions: SessionVerifier;
  firestore: Firestore;
  rng: Rng;
  clock: () => Date;
  content: Content;
  /** Whether the rate limits are on: per address on `/register`, `/authorize` and `/api`, per user on the MCP endpoint. */
  rateLimits: boolean;
}

const jsonRpcError = (message: string) => ({
  jsonrpc: "2.0",
  error: { code: -32000, message },
  id: null,
});

/** The HTTP entry point: OAuth endpoints, the MCP endpoint (Bearer token, stateless) and the web's `/api` routes. */
export function createApp(deps: AppDeps): Express {
  const ctx: ToolContext = {
    store: new Store(deps.firestore),
    content: deps.content,
    rng: deps.rng,
    publicBaseUrl: deps.issuerUrl.origin,
    now: () => deps.clock().toISOString(),
  };
  const resourceUrl = mcpResourceUrl(deps.issuerUrl);
  const resourceMetadataUrl = getOAuthProtectedResourceMetadataUrl(resourceUrl);

  const rejectBrowserOrigins: RequestHandler = (req, res, next) => {
    if (req.headers.origin !== undefined) {
      res.status(403).json(jsonRpcError("Forbidden: this origin is not allowed."));
      return;
    }
    next();
  };

  const requirePost: RequestHandler = (req, res, next) => {
    if (req.method !== "POST") {
      res
        .status(405)
        .set("allow", "POST")
        .json(jsonRpcError("Method not allowed: send MCP requests with POST."));
      return;
    }
    next();
  };

  const limitPerUser = rateLimit({
    windowMs: MCP_RATE_WINDOW_MS,
    limit: MCP_RATE_MAX_REQUESTS,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => !deps.rateLimits,
    keyGenerator: (req) => String(req.auth?.extra?.["uid"]),
    handler: (_req, res) => {
      res.status(429).json(jsonRpcError("Too many requests: wait a minute and try again."));
    },
  });

  /** Adds `iss` (RFC 9207) to the error redirects of the SDK's authorization handler. */
  const addIssuerToRedirects: RequestHandler = (_req, res, next) => {
    const setLocation = res.location.bind(res);
    res.location = (target) => {
      const location = new URL(target);
      location.searchParams.set("iss", deps.issuerUrl.href);
      return setLocation(location.href);
    };
    next();
  };

  const handleMcp: RequestHandler = async (req, res) => {
    // No sessionIdGenerator: the SDK serves each request statelessly.
    const server = createMcpServer(ctx);
    const transport = new StreamableHTTPServerTransport({ enableJsonResponse: true });
    res.on("close", () => {
      void transport.close();
      void server.close();
    });
    await server.connect(transport);
    // `req.auth` was set by the Bearer middleware; `req.body` is undefined unless a framework already read the stream.
    await transport.handleRequest(req, res, req.body);
  };

  const handleLoginCallback: RequestHandler = async (req, res) => {
    res.set("cache-control", "no-store");
    const body = loginCallbackBodySchema.safeParse(req.body);
    if (!body.success) {
      res.status(400).json({
        error: "invalid_request",
        error_description: "Send the pending id and the ID token.",
      });
      return;
    }
    const result = await deps.oauth.completeLogin({
      ...body.data,
      nonce: cookieValue(req.headers.cookie, NONCE_COOKIE),
    });
    if (result.ok) {
      res.clearCookie(NONCE_COOKIE, { path: LOGIN_CALLBACK_PATH });
      res.json({ redirect_to: result.redirectTo });
    } else {
      res.status(result.status).json({ error: "access_denied", error_description: result.message });
    }
  };

  const oauthMetadata = {
    ...createOAuthMetadata({ provider: deps.oauth, issuerUrl: deps.issuerUrl }),
    token_endpoint_auth_methods_supported: ["none"],
    authorization_response_iss_parameter_supported: true,
  };
  const sdkRateLimit = deps.rateLimits ? {} : { rateLimit: false as const };

  const app = express();
  app.disable("x-powered-by");
  // Reads the client address from the X-Forwarded-For entry added by the one proxy in front of the function.
  app.set("trust proxy", 1);

  app.post(LOGIN_CALLBACK_PATH, express.json(), handleLoginCallback);
  app.use(
    "/api",
    apiRouter({
      store: ctx.store,
      sessions: deps.sessions,
      origin: deps.issuerUrl.origin,
      clock: deps.clock,
      rateLimits: deps.rateLimits,
    }),
  );
  app.use(
    "/authorize",
    addIssuerToRedirects,
    authorizationHandler({ provider: deps.oauth, ...sdkRateLimit }),
  );
  // Token requests come from shared client backends, so the per-address limit is off.
  app.use("/token", tokenHandler({ provider: deps.oauth, rateLimit: false }));
  app.use(
    "/register",
    clientRegistrationHandler({ clientsStore: deps.oauth.clientsStore, ...sdkRateLimit }),
  );
  app.use(
    mcpAuthMetadataRouter({
      oauthMetadata,
      resourceServerUrl: resourceUrl,
      resourceName: "TaleWeaver",
    }),
  );
  app.all(
    MCP_PATH,
    rejectBrowserOrigins,
    requirePost,
    requireBearerAuth({
      verifier: deps.tokenVerifier,
      resourceMetadataUrl,
      expectedResource: resourceUrl,
    }),
    limitPerUser,
    handleMcp,
  );
  app.use((_req, res) => {
    res.status(404).json({ error: "not_found" });
  });
  // Express recognises an error handler by its four parameters.
  app.use((error: unknown, _req: Request, res: Response, next: NextFunction) => {
    console.error(`Request failed: ${describeError(error)}`);
    if (res.headersSent) {
      next(error);
      return;
    }
    res.status(500).json(jsonRpcError("Internal server error."));
  });
  return app;
}
