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
  recap: z.string(),
  openThreads: z.array(z.string()),
  currentScene: z.string(),
  /** Number of `recaps/{n}` documents written so far; the next recap is `recapCount + 1`. */
  recapCount: z.int().min(0),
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
