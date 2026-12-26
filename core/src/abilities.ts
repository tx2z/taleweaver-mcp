import { z } from "zod";

export const abilityIdSchema = z.enum(["str", "dex", "con", "int", "wis", "cha"]);
export type AbilityId = z.infer<typeof abilityIdSchema>;

export const abilityTitles: Record<AbilityId, string> = {
  str: "Strength",
  dex: "Dexterity",
  con: "Constitution",
  int: "Intelligence",
  wis: "Wisdom",
  cha: "Charisma",
};

/** An object with one value of the given schema per ability; `describe` gives each ability's value a description. */
export const perAbility = <T extends z.ZodType>(value: T, describe?: (title: string) => string) => {
  const of = (id: AbilityId): T =>
    describe === undefined ? value : value.describe(describe(abilityTitles[id]));
  return z.object({
    str: of("str"),
    dex: of("dex"),
    con: of("con"),
    int: of("int"),
    wis: of("wis"),
    cha: of("cha"),
  });
};

/** An object with one value per ability, built from the ability id. */
export function mapAbilities<T>(build: (id: AbilityId) => T): Record<AbilityId, T> {
  return {
    str: build("str"),
    dex: build("dex"),
    con: build("con"),
    int: build("int"),
    wis: build("wis"),
    cha: build("cha"),
  };
}

/** Ability modifier for a score (SRD 5.2.1 Ability Scores table). The caller validates the score. */
export function abilityModifier(score: number): number {
  return Math.floor((score - 10) / 2);
}

/** Proficiency Bonus for a character level from 1 to 20 (+2 at level 1, +1 every four levels). */
export function proficiencyBonus(level: number): number {
  return Math.ceil(level / 4) + 1;
}
