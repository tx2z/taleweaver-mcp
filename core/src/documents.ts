import { z } from "zod";
import { changeTypes } from "./character/change-schema.js";
import { changeSummarySchema } from "./character/changes.js";
import { characterSheetSchema, type CharacterSheet } from "./character/sheet.js";
import { d20BreakdownSchema } from "./d20.js";
import { diceBreakdownSchema } from "./dice.js";
import { languageCodeSchema } from "./content/schema.js";
import { idSchema } from "./srd/index.js";

const timestamp = z.iso.datetime();

export const readingPaceSchema = z.enum(["slow", "normal", "fast"]);
export type ReadingPace = z.infer<typeof readingPaceSchema>;

export const campaignSchema = z.object({
  ownerUid: z.string().min(1),
  packId: idSchema,
  name: z.string().min(1),
  language: languageCodeSchema,
  createdAt: timestamp,
  currentScene: z.string(),
  /** Number of `recaps/{n}` documents written so far; the next recap is `recapCount + 1`. */
  recapCount: z.int().min(0),
  /** Whether the DM explains each rule the first time it appears; campaigns stored without the field read as `true`. */
  tutorial: z.boolean().default(true),
  /** How long the shared screens hold back live changes; campaigns stored without the field read as `normal`. */
  readingPace: readingPaceSchema.default("normal"),
});
export type Campaign = z.infer<typeof campaignSchema>;
export type CampaignRecord = Campaign & { id: string };

/** The stored character: the core sheet (derived values are never stored) plus creation time. */
export const characterDocSchema = characterSheetSchema.extend({ createdAt: timestamp });
export type CharacterDoc = z.infer<typeof characterDocSchema>;

/** A character with its document id and creation time; the sheet is what the rules work on. */
export interface CharacterRecord {
  id: string;
  createdAt: string;
  sheet: CharacterSheet;
}

export function toCharacterRecord(id: string, doc: CharacterDoc): CharacterRecord {
  const { createdAt, ...sheet } = doc;
  return { id, createdAt, sheet };
}

const characterRef = { characterId: z.string().min(1), characterName: z.string().min(1) };

/** Damage dealt to a creature token, with its Hit Points afterwards. */
const mapHitSchema = z.object({
  label: z.string(),
  amount: z.int().min(0),
  current: z.int().min(0),
  max: z.int().min(1),
  breakdown: diceBreakdownSchema.optional(),
});
export type MapHit = z.infer<typeof mapHitSchema>;

/** Limits of the `ask` event: the DM sends 2 or 3 options and the table screen adds "something else". */
export const ASK_QUESTION_MAX = 200;
export const ASK_OPTION_MAX = 80;
export const ASK_OPTIONS_MIN = 2;
export const ASK_OPTIONS_MAX = 3;

export const eventSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("campaign"),
    createdAt: timestamp,
    payload: z.object({ packId: idSchema, name: z.string(), language: languageCodeSchema }),
  }),
  z.object({
    type: z.literal("roll"),
    createdAt: timestamp,
    payload: z.object({
      reason: z.string().optional(),
      breakdown: diceBreakdownSchema,
      /** Set when the player's own die values were used. */
      physical: z.literal(true).optional(),
    }),
  }),
  z.object({
    type: z.literal("check"),
    createdAt: timestamp,
    payload: z.object({
      ...characterRef,
      label: z.string(),
      reason: z.string().optional(),
      /** Absent when the character automatically fails and no die is rolled. */
      breakdown: d20BreakdownSchema.optional(),
      autoFail: z.string().optional(),
      /** Set when the player's own die values were used. */
      physical: z.literal(true).optional(),
    }),
  }),
  z.object({
    type: z.literal("character_change"),
    createdAt: timestamp,
    payload: z.object({
      ...characterRef,
      changes: z.array(changeSummarySchema.extend({ type: z.enum([...changeTypes, "create"]) })),
    }),
  }),
  z.object({
    type: z.literal("puzzle"),
    createdAt: timestamp,
    payload: z.object({
      puzzleId: idSchema,
      action: z.enum(["attempt_correct", "attempt_incorrect", "hint_revealed", "hint_withheld"]),
      hintNumber: z.int().min(1).optional(),
    }),
  }),
  z.object({
    type: z.literal("ask"),
    createdAt: timestamp,
    payload: z.object({
      ...characterRef,
      question: z.string().min(1).max(ASK_QUESTION_MAX),
      options: z
        .array(z.string().min(1).max(ASK_OPTION_MAX))
        .min(ASK_OPTIONS_MIN)
        .max(ASK_OPTIONS_MAX),
    }),
  }),
  z.object({
    type: z.literal("recap"),
    createdAt: timestamp,
    payload: z.object({ n: z.int().min(1) }),
  }),
  z.object({
    type: z.literal("map"),
    createdAt: timestamp,
    payload: z.object({
      text: z.string(),
      /** The map in play when the call ended; the revealed zone names belong to it. */
      mapId: idSchema.optional(),
      /** Whether the call loaded that map, so its revealed zones are the whole map's start. */
      loaded: z.boolean().optional(),
      /** Names of the zones this call revealed. */
      revealed: z.array(z.string()).optional(),
      hits: z.array(mapHitSchema).optional(),
    }),
  }),
]);
export type EventData = z.infer<typeof eventSchema>;
export type EventRecord = EventData & { id: string };

export const recapSchema = z.object({
  n: z.int().min(1),
  summary: z.string(),
  openThreads: z.array(z.string()),
  currentScene: z.string(),
  createdAt: timestamp,
});
export type RecapDoc = z.infer<typeof recapSchema>;

/** `campaigns/{id}/invites/{sha256(token)}`: the campaign's current invite; the token itself is never stored. */
export const inviteSchema = z.object({ createdAt: timestamp, expiresAt: timestamp });
export type InviteDoc = z.infer<typeof inviteSchema>;

/** `campaigns/{id}/players/{uid}`: an anonymous player who joined with an invite and the character they picked. */
export const playerSchema = z.object({
  characterId: z.string().min(1).optional(),
  joinedAt: timestamp,
});
export type PlayerDoc = z.infer<typeof playerSchema>;

/** A token on the map: a party character, or a creature whose `sprite` is the pack creature id it looks like. */
export const mapTokenSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(["character", "creature"]),
  characterId: z.string().min(1).optional(),
  label: z.string().min(1),
  sprite: idSchema.optional(),
  /** Creature tokens only: the side, Hit Points and Armor Class shown on the table. */
  side: z.enum(["foe", "ally", "neutral"]).optional(),
  hp: z.object({ current: z.int().min(0), max: z.int().min(1) }).optional(),
  ac: z.int().optional(),
  x: z.int().min(0),
  y: z.int().min(0),
});
export type MapToken = z.infer<typeof mapTokenSchema>;

/** `campaigns/{id}/map/current`: the map in play, its tokens and the zones revealed to the players. */
export const mapDocSchema = z.object({
  packId: idSchema,
  mapId: idSchema,
  tokens: z.array(mapTokenSchema),
  revealedZones: z.array(z.string().min(1)),
  /** Present while a combat runs: `order` holds token ids and `turn` indexes into it. */
  combat: z
    .object({ round: z.int().min(1), order: z.array(z.string().min(1)), turn: z.int().min(0) })
    .optional(),
  updatedAt: timestamp,
});
export type MapDoc = z.infer<typeof mapDocSchema>;

/** The map state the rules work on; the server stamps `updatedAt` when it stores it. */
export type MapState = Omit<MapDoc, "updatedAt">;
