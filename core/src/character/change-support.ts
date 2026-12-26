import type { Rng } from "../rng.js";
import { err, ok, type Result } from "../result.js";
import type { DerivedSheet } from "./derived.js";
import { deathSaveTarget, type CharacterSheet } from "./sheet.js";

/** What a change handler works from: the sheet as it is now, its derived values and the injected RNG. */
export interface ChangeContext {
  sheet: CharacterSheet;
  derived: DerivedSheet;
  rng: Rng;
}

export interface Applied {
  sheet: CharacterSheet;
  /** Short description that can be read aloud. */
  text: string;
  /** Set when the change makes the next level available. */
  levelUpAvailable?: true;
  /** Derived values of `sheet`, when the handler already computed them. */
  derived?: DerivedSheet;
}

export type ChangeResult = Result<Applied, "change_rejected">;

export function reject(message: string): {
  ok: false;
  error: { code: "change_rejected"; message: string };
} {
  return err("change_rejected", message);
}

/** A character dies from 3 death save failures, massive damage or Exhaustion 6. */
export function isDead(sheet: { deathSaves: { failures: number }; exhaustion: number }): boolean {
  return sheet.deathSaves.failures >= deathSaveTarget || sheet.exhaustion >= 6;
}

/** Fails when the character is dead; no change can be applied until a revival. */
export function rejectIfDead(sheet: CharacterSheet): Result<undefined, "change_rejected"> {
  return isDead(sheet)
    ? reject(
        `${sheet.name} is dead; no change can be applied. Reviving a character isn't supported yet.`,
      )
    : ok(undefined);
}

/** A condition stored on the sheet; Exhaustion has its own level. */
export type SheetCondition = CharacterSheet["conditions"][number];

export function withCondition(
  conditions: CharacterSheet["conditions"],
  id: SheetCondition,
): CharacterSheet["conditions"] {
  return conditions.includes(id) ? conditions : [...conditions, id];
}

/** Stored uses without the entries that are back to zero. */
export function withUses(
  uses: Readonly<Record<string, number>>,
  changes: Readonly<Record<string, number>>,
): Record<string, number> {
  return Object.fromEntries(Object.entries({ ...uses, ...changes }).filter(([, used]) => used > 0));
}
