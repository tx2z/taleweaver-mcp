import { createCharacter, type CharacterSheet, type MapDoc } from "@taleweaver/core";

/** Level 1 Dwarf Fighter with 5 of 13 Hit Points, 3 temporary Hit Points and the poisoned condition. */
export function woundedFighter(): CharacterSheet {
  const created = createCharacter({
    name: "Brunhild",
    playerName: "Ana",
    abilityScores: {
      method: "standard-array",
      scores: { str: 15, dex: 12, con: 14, int: 8, wis: 13, cha: 10 },
    },
    species: { id: "dwarf" },
    background: { id: "soldier", tool: "dice-set", abilityIncrease: { str: 2, con: 1 } },
    class: "fighter",
    skills: ["perception", "survival"],
    featureChoices: { "fighting-style": ["defense"] },
    weaponMasteries: ["greatsword", "flail", "javelin"],
  });
  if (!created.ok) throw new Error(created.error.message);
  return { ...created.value, hp: { current: 5, temp: 3 }, conditions: ["poisoned"] };
}

/** The Crystal Caves with Brunhild in the revealed Cave Mouth and a spider in the Spider Nest, which is not revealed. */
export const caveMap: MapDoc = {
  packId: "aethermoor",
  mapId: "crystal-caves",
  tokens: [
    { id: "t1", kind: "character", characterId: "k1", label: "Brunhild", x: 3, y: 14 },
    { id: "t2", kind: "creature", label: "Spider 1", sprite: "crystal-spiders", x: 4, y: 2 },
  ],
  revealedZones: ["Cave Mouth"],
  updatedAt: "2026-12-01T10:00:00.000Z",
};
