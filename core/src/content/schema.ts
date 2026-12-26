import { z } from "zod";
import { idSchema } from "../srd/index.js";

const checkRequirementSchema = z.strictObject({
  kind: z.enum(["skill", "ability", "save"]),
  name: z.string().min(1),
  dc: z.int().min(1),
});
export type CheckRequirement = z.infer<typeof checkRequirementSchema>;

const hintSchema = z.strictObject({
  text: z.string().min(1),
  requires: checkRequirementSchema.optional(),
});

/** Language code such as `es`, `en` or `pt-BR`. */
export const languageCodeSchema = z
  .string()
  .regex(/^[a-z]{2}(?:-[A-Z]{2})?$/, "language must look like es, en or pt-BR.");

/** 8bitcn themes the web ships; `default` is the base look. The only list of theme ids. */
export const packThemes = ["default", "ancient-runes"] as const;
export const packThemeSchema = z.enum(packThemes);
export type PackTheme = z.infer<typeof packThemeSchema>;

/** Name of an image inside the pack folder, e.g. `cover.svg`. */
export const packCoverSchema = z
  .string()
  .regex(/^[\w-]+\.(?:png|svg|webp)$/, "cover must be a png, svg or webp file name.");

const common = {
  id: idSchema,
  name: z.string().min(1),
  /** Display names by language code (`es`, `pt-BR`); `name` is the fallback. */
  names: z.record(languageCodeSchema, z.string().min(1)).optional(),
  tags: z.array(z.string()),
  related: z.array(idSchema),
};
const withSrd = { ...common, srd: idSchema.optional() };

/** Frontmatter of every content file, discriminated by `type`. */
export const metaSchema = z.discriminatedUnion("type", [
  z.strictObject({
    ...common,
    type: z.literal("pack"),
    language: languageCodeSchema,
    theme: packThemeSchema.optional(),
    cover: packCoverSchema.optional(),
  }),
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
]);
export type Meta = z.infer<typeof metaSchema>;
export type MetaType = Meta["type"];

export interface Section {
  /** Text after `## `; empty for the text that precedes the first `## ` heading. */
  heading: string;
  text: string;
}

export interface ContentDoc<M extends Meta = Meta> {
  /** Path relative to the pack or rules root, e.g. `items/healing-potion.md`. */
  path: string;
  /** First path segment, or an empty string for files at the root. */
  dir: string;
  meta: M;
  /** Whole text after the frontmatter. */
  body: string;
  sections: Section[];
}

export type PuzzleDoc = ContentDoc<Extract<Meta, { type: "puzzle" }>>;
