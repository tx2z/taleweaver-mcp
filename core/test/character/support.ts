import {
  applyChanges,
  createCharacter,
  deriveSheet,
  inventoryEntrySchema,
  levelXpThresholds,
  type AppliedChanges,
  type CharacterSheet,
  type CreateCharacterInput,
  type DerivedSheet,
  type InventoryEntry,
  type Result,
} from "../../src/index.js";
import { fixedRng } from "../fixed-rng.js";

/** The value of an ok result; fails the test with the error otherwise. */
export function unwrap<T>(result: Result<T>): T {
  if (!result.ok) {
    throw new Error(`${result.error.code}: ${result.error.message}`);
  }
  return result.value;
}

/** The error of a failed result as `code: message`; fails the test when the result is ok. */
export function failure(result: Result<unknown>): string {
  if (result.ok) {
    throw new Error("expected an error");
  }
  return `${result.error.code}: ${result.error.message}`;
}

const standard = (
  str: number,
  dex: number,
  con: number,
  int: number,
  wis: number,
  cha: number,
) => ({
  method: "standard-array" as const,
  scores: { str, dex, con, int, wis, cha },
});

/** Level 1 Dwarf Soldier Fighter with the Defense style. */
export const fighterCreation: CreateCharacterInput = {
  name: "Brunhild",
  playerName: "Ana",
  abilityScores: standard(15, 12, 14, 8, 13, 10),
  species: { id: "dwarf" },
  background: { id: "soldier", tool: "dice-set", abilityIncrease: { str: 2, con: 1 } },
  class: "fighter",
  skills: ["perception", "survival"],
  featureChoices: { "fighting-style": ["defense"] },
  weaponMasteries: ["greatsword", "flail", "javelin"],
};

/** Level 1 Wood Elf Criminal Rogue. */
export const rogueCreation: CreateCharacterInput = {
  name: "Lyra",
  playerName: "Leo",
  abilityScores: standard(8, 15, 13, 12, 14, 10),
  species: { id: "elf", lineage: "wood-elf", spellcastingAbility: "wis", skill: "insight" },
  background: { id: "criminal", abilityIncrease: { dex: 1, con: 1, int: 1 } },
  class: "rogue",
  skills: ["acrobatics", "perception", "investigation", "deception"],
  featureChoices: { expertise: ["stealth", "perception"] },
  weaponMasteries: ["dagger", "shortsword"],
};

/** Level 1 Forest Gnome Sage Wizard. */
export const wizardCreation: CreateCharacterInput = {
  name: "Pip",
  playerName: "Mia",
  abilityScores: {
    method: "point-buy",
    scores: { str: 8, dex: 14, con: 13, int: 15, wis: 10, cha: 8 },
  },
  species: { id: "gnome", lineage: "forest-gnome", spellcastingAbility: "int" },
  background: {
    id: "sage",
    abilityIncrease: { int: 2, con: 1 },
    feat: { spellcastingAbility: "int", cantrips: ["mage-hand", "message"], spells: ["sleep"] },
  },
  class: "wizard",
  skills: ["investigation", "insight"],
  spells: {
    cantrips: ["fire-bolt", "ray-of-frost", "light"],
    prepared: ["magic-missile", "shield", "mage-armor", "sleep"],
    spellbook: ["magic-missile", "shield", "mage-armor", "sleep", "thunderwave", "detect-magic"],
  },
};

/** Level 1 Human Acolyte Cleric with the Protector order and the Skilled feat. */
export const clericCreation: CreateCharacterInput = {
  name: "Sister Odd",
  playerName: "Tom",
  abilityScores: standard(13, 8, 14, 10, 15, 12),
  species: {
    id: "human",
    size: "medium",
    skill: "perception",
    feat: { feat: "skilled", skills: ["athletics", "history", "stealth"] },
  },
  background: {
    id: "acolyte",
    abilityIncrease: { wis: 2, cha: 1 },
    feat: { spellcastingAbility: "wis", cantrips: ["light", "mending"], spells: ["bless"] },
  },
  class: "cleric",
  skills: ["medicine", "persuasion"],
  featureChoices: { "divine-order": ["protector"] },
  spells: {
    cantrips: ["sacred-flame", "guidance", "thaumaturgy"],
    prepared: ["healing-word", "guiding-bolt", "shield-of-faith", "command"],
  },
};

export function created(input: CreateCharacterInput): CharacterSheet {
  return unwrap(createCharacter(input));
}

/** Applies the changes with the given scripted dice; fails the test when they are rejected. */
export function run(
  sheet: CharacterSheet,
  changes: unknown[],
  dice: number[] = [],
): AppliedChanges {
  return unwrap(applyChanges(sheet, changes, fixedRng(dice)));
}

/** The rejection of the changes as `code: message`. */
export function rejection(sheet: CharacterSheet, changes: unknown, dice: number[] = []): string {
  return failure(applyChanges(sheet, changes, fixedRng(dice)));
}

export function derived(sheet: CharacterSheet): DerivedSheet {
  return unwrap(deriveSheet(sheet));
}

/** The error of deriving the sheet as `code: message`. */
export function deriveFailure(sheet: CharacterSheet): string {
  return failure(deriveSheet(sheet));
}

/** An inventory entry for the sheet's `inventory` list. */
export function item(id: string, flags: Partial<InventoryEntry> = {}): InventoryEntry {
  return inventoryEntrySchema.parse({ id, name: id, ...flags });
}

export function withHp(sheet: CharacterSheet, hp: Partial<CharacterSheet["hp"]>): CharacterSheet {
  return { ...sheet, hp: { ...sheet.hp, ...hp } };
}

/** Raises the sheet one level per entry: the XP of the next level, then a `level_up` with the given choices. */
export function levelUp(
  sheet: CharacterSheet,
  ...steps: Record<string, unknown>[]
): CharacterSheet {
  return steps.reduce<CharacterSheet>((current, choices) => {
    const next = levelXpThresholds.find((threshold) => threshold.level === current.level + 1);
    if (next === undefined) {
      throw new Error("no next level");
    }
    return run(current, [
      { type: "xp", amount: next.xp - current.xp },
      { type: "level_up", ...choices },
    ]).sheet;
  }, sheet);
}

export const fighter = created(fighterCreation);
export const rogue = created(rogueCreation);
export const wizard = created(wizardCreation);
export const cleric = created(clericCreation);

export const fighter3 = levelUp(fighter, {}, { subclass: "champion" });
export const rogue3 = levelUp(rogue, {}, { subclass: "thief" });

const wizardLevel2Spells = {
  prepared: [...wizard.spells.prepared, "thunderwave"],
  spellbook: [...wizard.spells.spellbook, "alarm", "grease"],
};
export const wizardLevel2Choices = {
  featureChoices: { scholar: ["arcana"] },
  spells: wizardLevel2Spells,
};
export const wizard3 = levelUp(wizard, wizardLevel2Choices, {
  subclass: "evoker",
  featureChoices: { "evocation-savant": ["scorching-ray", "shatter"] },
  spells: {
    prepared: [...wizardLevel2Spells.prepared, "scorching-ray"],
    spellbook: [...wizardLevel2Spells.spellbook, "misty-step", "mirror-image"],
  },
});

export const cleric3 = levelUp(
  cleric,
  { spells: { prepared: [...cleric.spells.prepared, "bane"] } },
  {
    subclass: "life-domain",
    spells: { prepared: [...cleric.spells.prepared, "bane", "hold-person"] },
  },
);
