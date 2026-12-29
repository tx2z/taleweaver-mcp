import {
  chooseCharacterBodySchema,
  idPattern,
  joinBodySchema,
  readingPaceBodySchema,
  type CampaignRecord,
} from "@taleweaver/core";
import { randomBytes } from "node:crypto";
import { rateLimit } from "express-rate-limit";
import express, {
  Router,
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
} from "express";
import { describeError } from "../../core/errors.js";
import { hashSecret } from "../oauth/secrets.js";
import { MAX_PLAYERS, type Store } from "../store/store.js";
import type { Session, SessionKind, SessionVerifier } from "./sessions.js";

const INVITE_LIFETIME_MS = 24 * 60 * 60 * 1000;
const TOKEN_SECRET_BYTES = 16;
const MAX_BODY = "2kb";
const RATE_WINDOW_MS = 15 * 60 * 1000;
const RATE_MAX_REQUESTS = 100;

export interface ApiDeps {
  store: Store;
  sessions: SessionVerifier;
  /** The only origin allowed to call the API: the public origin of the web. */
  origin: string;
  clock: () => Date;
  /** Whether requests are limited per address, like the OAuth endpoints. */
  rateLimits: boolean;
}

type SessionHandler = (session: Session, req: Request, res: Response) => Promise<void>;

const fail = (res: Response, status: number, error: string, message: string): void => {
  res.status(status).json({ error, message });
};

const bearerToken = (req: Request): string | undefined =>
  /^Bearer (.+)$/i.exec(req.headers.authorization ?? "")?.[1];

const campaignIdOf = (req: Request): string | undefined => {
  const value: unknown = req.params["campaignId"];
  return typeof value === "string" && idPattern.test(value) ? value : undefined;
};

/** The status of a 4xx error raised while reading the request (malformed JSON, body too large). */
function clientErrorStatus(error: unknown): number | undefined {
  const status: unknown =
    typeof error === "object" && error !== null && "status" in error ? error.status : undefined;
  return typeof status === "number" && status >= 400 && status < 500 ? status : undefined;
}

/**
 * The `/api` routes: the only writes the web makes. Every route verifies the Firebase ID token of the caller and
 * requires the request to come from the web's own origin.
 */
export function apiRouter(deps: ApiDeps): Router {
  const requireWebOrigin: RequestHandler = (req, res, next) => {
    if (req.headers.origin !== deps.origin) {
      fail(res, 403, "forbidden", "This origin is not allowed.");
      return;
    }
    next();
  };

  const asSession =
    (kind: SessionKind, handler: SessionHandler): RequestHandler =>
    async (req, res) => {
      const idToken = bearerToken(req);
      const session = idToken === undefined ? null : await deps.sessions.verify(idToken);
      if (session === null) {
        fail(res, 401, "unauthorized", "Send a valid Firebase ID token as a Bearer token.");
      } else if (session.kind !== kind) {
        fail(
          res,
          403,
          "forbidden",
          kind === "owner" ? "Sign in with Google to do this." : "Only a player can do this.",
        );
      } else {
        await handler(session, req, res);
      }
    };

  /** The campaign of the `:campaignId` path parameter when the owner owns it; otherwise answers 404 and returns `undefined`. */
  async function ownedCampaign(
    session: Session,
    req: Request,
    res: Response,
  ): Promise<CampaignRecord | undefined> {
    const id = campaignIdOf(req);
    const campaign = id === undefined ? undefined : await deps.store.getCampaign(session.uid, id);
    if (campaign === undefined) {
      fail(res, 404, "not_found", "Campaign not found.");
    }
    return campaign;
  }

  const createInvite: SessionHandler = async (session, req, res) => {
    const campaign = await ownedCampaign(session, req, res);
    if (campaign === undefined) return;
    const token = `${campaign.id}.${randomBytes(TOKEN_SECRET_BYTES).toString("base64url")}`;
    const now = deps.clock();
    const expiresAt = new Date(now.getTime() + INVITE_LIFETIME_MS).toISOString();
    const id = hashSecret(token);
    await deps.store.replaceInvite(campaign.id, id, { createdAt: now.toISOString(), expiresAt });
    res.status(201).json({ id, token, expiresAt });
  };

  const revokeInvite: SessionHandler = async (session, req, res) => {
    const campaign = await ownedCampaign(session, req, res);
    if (campaign === undefined) return;
    await deps.store.revokeInvite(campaign.id);
    res.status(204).end();
  };

  const setReadingPace: SessionHandler = async (session, req, res) => {
    const campaign = await ownedCampaign(session, req, res);
    if (campaign === undefined) return;
    const body = readingPaceBodySchema.safeParse(req.body);
    if (!body.success) {
      fail(res, 400, "invalid_request", "Send the pace: slow, normal or fast.");
      return;
    }
    await deps.store.setReadingPace(campaign.id, body.data.pace);
    res.status(204).end();
  };

  const join: SessionHandler = async (session, req, res) => {
    const body = joinBodySchema.safeParse(req.body);
    if (!body.success) {
      fail(res, 400, "invalid_request", "Send the invite token.");
      return;
    }
    const { token } = body.data;
    // A token is `<campaignId>.<secret>`; only the hash of the whole token is stored.
    const campaignId = token.includes(".") ? token.slice(0, token.indexOf(".")) : "";
    const result = idPattern.test(campaignId)
      ? await deps.store.joinWithInvite(
          campaignId,
          hashSecret(token),
          session.uid,
          deps.clock().toISOString(),
        )
      : "invalid";
    if (result === "joined") {
      res.json({ campaignId });
    } else if (result === "full") {
      fail(res, 409, "campaign_full", `This campaign already has ${String(MAX_PLAYERS)} players.`);
    } else {
      fail(
        res,
        404,
        "invalid_invite",
        "This invite is not valid or has expired. Ask the owner for a new one.",
      );
    }
  };

  const chooseCharacter: SessionHandler = async (session, req, res) => {
    const campaignId = campaignIdOf(req);
    if (campaignId === undefined) {
      fail(res, 404, "not_found", "Campaign not found.");
      return;
    }
    const body = chooseCharacterBodySchema.safeParse(req.body);
    if (!body.success) {
      fail(res, 400, "invalid_request", "Send the characterId of the character to pick.");
      return;
    }
    switch (await deps.store.chooseCharacter(campaignId, session.uid, body.data.characterId)) {
      case "ok":
        res.status(204).end();
        break;
      case "not_a_member":
        fail(res, 403, "forbidden", "You have not joined this campaign.");
        break;
      case "unknown_character":
        fail(res, 404, "not_found", "Character not found.");
        break;
      case "taken":
        fail(res, 409, "character_taken", "Another player already picked this character.");
        break;
    }
  };

  const router = Router();
  router.use((_req, res, next) => {
    res.set("cache-control", "no-store");
    next();
  });
  if (deps.rateLimits) {
    router.use(
      rateLimit({
        windowMs: RATE_WINDOW_MS,
        limit: RATE_MAX_REQUESTS,
        standardHeaders: true,
        legacyHeaders: false,
        message: { error: "rate_limited", message: "Too many requests: try again later." },
      }),
    );
  }
  router.use(requireWebOrigin, express.json({ limit: MAX_BODY }));
  router.post("/campaigns/:campaignId/invite", asSession("owner", createInvite));
  router.delete("/campaigns/:campaignId/invite", asSession("owner", revokeInvite));
  router.put("/campaigns/:campaignId/reading-pace", asSession("owner", setReadingPace));
  router.post("/join", asSession("player", join));
  router.post("/campaigns/:campaignId/character", asSession("player", chooseCharacter));
  router.use((_req, res) => {
    fail(res, 404, "not_found", "Unknown API route.");
  });
  // Express recognises an error handler by its four parameters.
  router.use((error: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) {
      next(error);
      return;
    }
    const status = clientErrorStatus(error);
    if (status !== undefined) {
      fail(res, status, "invalid_request", "The request body is not valid.");
      return;
    }
    console.error(`API request failed: ${describeError(error)}`);
    fail(res, 500, "server_error", "The server failed to handle the request.");
  });
  return router;
}
