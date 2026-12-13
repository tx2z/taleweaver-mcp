import { createCharacter, type CharacterSheet } from "@taleweaver/core"

/** Level 1 Dwarf Fighter with 5 of 13 Hit Points, 3 temporary Hit Points and the poisoned condition. */
export function woundedFighter(): CharacterSheet {
  const created = createCharacter({
    name: "Brunhild",
    playerName: "Ana",
    abilityScores: { method: "standard-array", scores: { str: 15, dex: 12, con: 14, int: 8, wis: 13, cha: 10 } },
    species: { id: "dwarf" },
    background: { id: "soldier", tool: "dice-set", abilityIncrease: { str: 2, con: 1 } },
    class: "fighter",
    skills: ["perception", "survival"],
    featureChoices: { "fighting-style": ["defense"] },
    weaponMasteries: ["greatsword", "flail", "javelin"],
  })
  if (!created.ok) throw new Error(created.error.message)
  return { ...created.value, hp: { current: 5, temp: 3 }, conditions: ["poisoned"] }
}
