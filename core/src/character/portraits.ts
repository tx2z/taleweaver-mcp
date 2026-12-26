import { z } from "zod";
import type { Rng } from "../rng.js";

/**
 * The looks a player can pick for a character, by number: the portrait with number `n` is tile `n - 1` of the
 * `roguelike-characters` sheet (Kenney, CC0), a 16 px tile per portrait. The entry says what the portrait shows.
 */
export const PORTRAITS: readonly string[] = [
  "Human fighter with sword and shield",
  "Human woman fighter with long hair",
  "Knight with plumed helmet",
  "Dark knight with axe",
  "Viking dwarf with orange beard",
  "Elder dwarf with white beard",
  "Dwarf woman with braids and hammer",
  "Orc warrior with horned helmet",
  "Orc shaman with staff",
  "Orc woman with black hair and axe",
  "Old wizard with purple hat",
  "Witch with black hair and hat",
  "Sage with white beard and blue robe",
  "Young blonde mage",
  "Green wizard with green hat",
  "Rogue with dark hood and dagger",
  "Rogue woman with black braid",
  "Thief with bandana",
  "Pirate with black beard",
  "Masked rogue with blonde hair",
  "Grey-haired cleric with mace and shield",
  "Blonde cleric woman with mace",
  "Paladin with helmet and sword",
  "Bald monk with staff",
  "Ranger in green cloak with bow",
  "Ranger woman with braids and bow",
  "Blonde elf woman with bow",
  "Black-haired elf with bow",
  "White-haired elf woman",
  "Hunter with brown beard",
  "Barbarian with orange beard",
  "White yeti",
  "Horned minotaur",
  "Bard with blue cap",
  "Wandering knight",
  "Villager with braids",
  "Princess with high hairstyle",
  "Dark-skinned gladiator with sword",
  "Alchemist with orange hair",
  "Captain in golden armor",
];

export const PORTRAIT_COUNT = PORTRAITS.length;

/** Layout of the portrait sheet: 16 px tiles, row by row. */
export const PORTRAIT_SHEET = { columns: 8, rows: 5 } as const;

/** A portrait number, 1 to `PORTRAIT_COUNT`. */
export const portraitSchema = z.int().min(1).max(PORTRAIT_COUNT);

/** The tile of the `roguelike-characters` sheet that shows portrait number `portrait`. */
export const portraitIndex = (portrait: number): number => portrait - 1;

const ALL_PORTRAITS: readonly number[] = PORTRAITS.map((_, index) => index + 1);

/** The portrait numbers that are not in `taken`, ascending. */
export const freePortraits = (taken: readonly number[]): number[] =>
  ALL_PORTRAITS.filter((number) => !taken.includes(number));

/** A random portrait number that is not in `taken`; any number when all of them are taken. */
export function randomPortrait(taken: readonly number[], rng: Rng): number {
  const free = freePortraits(taken);
  const pool = free.length > 0 ? free : ALL_PORTRAITS;
  return pool[rng.int(0, pool.length - 1)] ?? 1;
}
