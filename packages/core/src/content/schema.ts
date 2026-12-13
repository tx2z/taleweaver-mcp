import { z } from "zod"
import { idSchema } from "../srd/index.js"

const checkRequirementSchema = z.strictObject({
  kind: z.enum(["skill", "ability", "save"]),
  name: z.string().min(1),
  dc: z.int().min(1),
})
export type CheckRequirement = z.infer<typeof checkRequirementSchema>

const hintSchema = z.strictObject({ text: z.string().min(1), requires: checkRequirementSchema.optional() })

/** Language code such as `es`, `en` or `pt-BR`. */
export const languageCodeSchema = z
  .string()
  .regex(/^[a-z]{2}(?:-[A-Z]{2})?$/, "language must look like es, en or pt-BR.")

const common = {
  id: idSchema,
  name: z.string().min(1),
  tags: z.array(z.string()),
  related: z.array(idSchema),
}
const withSrd = { ...common, srd: idSchema.optional() }

/** Frontmatter of every content file, discriminated by `type`. */
export const metaSchema = z.discriminatedUnion("type", [
  z.strictObject({ ...common, type: z.literal("pack"), language: languageCodeSchema }),
  z.strictObject({ ...common, type: z.literal("location") }),
  z.strictObject({ ...withSrd, type: z.literal("npc") }),
  z.strictObject({ ...withSrd, type: z.literal("creature") }),
  z.strictObject({ ...withSrd, type: z.literal("item") }),
  z.strictObject({ ...common, type: z.literal("adventure") }),
  z.strictObject({
    ...common,
    type: z.literal("puzzle"),
    answers: z.array(z.string().min(1)).min(1),
    hints: z.array(hintSchema),
  }),
  z.strictObject({ ...common, type: z.literal("legacy") }),
  z.strictObject({ ...common, type: z.literal("rule"), level: z.int().min(1).max(20) }),
])
export type Meta = z.infer<typeof metaSchema>
export type MetaType = Meta["type"]

export interface Section {
  /** Text after `## `; empty for the text that precedes the first `## ` heading. */
  heading: string
  text: string
}

export interface ContentDoc<M extends Meta = Meta> {
  /** Path relative to the pack or rules root, e.g. `items/healing-potion.md`. */
  path: string
  /** First path segment, or an empty string for files at the root. */
  dir: string
  meta: M
  /** Whole text after the frontmatter. */
  body: string
  sections: Section[]
}

export type PuzzleDoc = ContentDoc<Extract<Meta, { type: "puzzle" }>>
