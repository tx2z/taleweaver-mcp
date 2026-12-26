import type { CreateCharacterInput } from "@taleweaver/core";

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
export const fighter: CreateCharacterInput = {
  name: "Brunhild",
  portrait: 1,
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
export const rogue: CreateCharacterInput = {
  name: "Lyra",
  portrait: 17,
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
export const wizard: CreateCharacterInput = {
  name: "Pip",
  portrait: 11,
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
export const cleric: CreateCharacterInput = {
  name: "Sister Odd",
  portrait: 21,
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

/** A Halfling Fighter: Halfling Luck rerolls natural 1s. */
export const halfling: CreateCharacterInput = {
  ...fighter,
  name: "Fen",
  playerName: "Sam",
  species: { id: "halfling" },
};
