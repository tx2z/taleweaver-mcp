import { z } from "zod";
import { readingPaceSchema } from "./documents.js";

/** Request and response bodies of the `/api` routes, shared by the functions that serve them and the web that calls them. */

/** Ids the server hands out (campaigns, characters, puzzles): nothing that could address another document. */
export const idPattern = /^[A-Za-z0-9_-]{1,64}$/;

export const joinBodySchema = z.object({ token: z.string().min(1).max(200) });

export const chooseCharacterBodySchema = z.object({ characterId: z.string().regex(idPattern) });

export const readingPaceBodySchema = z.strictObject({ pace: readingPaceSchema });

/** The answer to creating an invite: its id (the live invite's document id) and the token, shown only this once. */
export const inviteCreatedSchema = z.object({
  id: z.string().min(1),
  token: z.string().min(1),
  expiresAt: z.iso.datetime(),
});
export type InviteCreated = z.infer<typeof inviteCreatedSchema>;

export const joinedSchema = z.object({ campaignId: z.string().min(1) });
