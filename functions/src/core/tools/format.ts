import { z } from "zod";

/**
 * Wraps text written by users (campaign name, recap, scene, character names) so the AI treats it as game data.
 * The delimiter tags inside the text are dropped so it cannot close its own block.
 */
export function gameData(text: string): string {
  return `<game-data>${text.replaceAll(/<\/?game-data>/gi, "")}</game-data>`;
}

/** Parts of the character sheet `get_character` can return; leaving them out returns all of them. */
export const sheetSections = [
  "summary",
  "abilities",
  "attacks",
  "spells",
  "features",
  "inventory",
  "conditions",
] as const;
export const sheetSectionSchema = z.enum(sheetSections);
export type SheetSection = z.infer<typeof sheetSectionSchema>;

/** Display name of a language code, e.g. `English (en)`. */
export function languageLabel(code: string): string {
  const name = new Intl.DisplayNames(["en"], { type: "language" }).of(code);
  return name === undefined || name === code ? code : `${name} (${code})`;
}
