import { z } from "zod"
import { changeTypes } from "./character/change-schema.js"
import { changeSummarySchema } from "./character/changes.js"
import { characterSheetSchema, type CharacterSheet } from "./character/sheet.js"
import { d20BreakdownSchema } from "./d20.js"
import { diceBreakdownSchema } from "./dice.js"
import { languageCodeSchema } from "./content/schema.js"
import { idSchema } from "./srd/index.js"

const timestamp = z.iso.datetime()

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
})
export type Campaign = z.infer<typeof campaignSchema>
export type CampaignRecord = Campaign & { id: string }

/** The stored character: the core sheet (derived values are never stored) plus creation time. */
export const characterDocSchema = characterSheetSchema.extend({ createdAt: timestamp })
export type CharacterDoc = z.infer<typeof characterDocSchema>

/** A character with its document id and creation time; the sheet is what the rules work on. */
export interface CharacterRecord {
  id: string
  createdAt: string
  sheet: CharacterSheet
}

export function toCharacterRecord(id: string, doc: CharacterDoc): CharacterRecord {
  const { createdAt, ...sheet } = doc
  return { id, createdAt, sheet }
}

const characterRef = { characterId: z.string().min(1), characterName: z.string().min(1) }

export const eventSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("campaign"),
    createdAt: timestamp,
    payload: z.object({ packId: idSchema, name: z.string(), language: languageCodeSchema }),
  }),
  z.object({
    type: z.literal("roll"),
    createdAt: timestamp,
    payload: z.object({ reason: z.string().optional(), breakdown: diceBreakdownSchema }),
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
  z.object({ type: z.literal("recap"), createdAt: timestamp, payload: z.object({ n: z.int().min(1) }) }),
  z.object({ type: z.literal("map"), createdAt: timestamp, payload: z.object({ text: z.string() }) }),
])
export type EventData = z.infer<typeof eventSchema>
export type EventRecord = EventData & { id: string }

export const recapSchema = z.object({
  n: z.int().min(1),
  summary: z.string(),
  openThreads: z.array(z.string()),
  currentScene: z.string(),
  createdAt: timestamp,
})
export type RecapDoc = z.infer<typeof recapSchema>

/** `campaigns/{id}/invites/{sha256(token)}`: the campaign's current invite; the token itself is never stored. */
export const inviteSchema = z.object({ createdAt: timestamp, expiresAt: timestamp })
export type InviteDoc = z.infer<typeof inviteSchema>

/** `campaigns/{id}/players/{uid}`: an anonymous player who joined with an invite and the character they picked. */
export const playerSchema = z.object({
  characterId: z.string().min(1).optional(),
  joinedAt: timestamp,
})
export type PlayerDoc = z.infer<typeof playerSchema>

/** A token on the map: a party character, or a creature whose `sprite` is the pack creature id it looks like. */
export const mapTokenSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(["character", "creature"]),
  characterId: z.string().min(1).optional(),
  label: z.string().min(1),
  sprite: idSchema.optional(),
  x: z.int().min(0),
  y: z.int().min(0),
})
export type MapToken = z.infer<typeof mapTokenSchema>

/** `campaigns/{id}/map/current`: the map in play, its tokens and the zones revealed to the players. */
export const mapDocSchema = z.object({
  packId: idSchema,
  mapId: idSchema,
  tokens: z.array(mapTokenSchema),
  revealedZones: z.array(z.string().min(1)),
  updatedAt: timestamp,
})
export type MapDoc = z.infer<typeof mapDocSchema>

/** The map state the rules work on; the server stamps `updatedAt` when it stores it. */
export type MapState = Omit<MapDoc, "updatedAt">
