import { ammunitionGear } from "../srd/index.js";
import { armorById, gearById, magicItemById, weaponById } from "./lookup.js";
import type { CharacterSheet, InventoryEntry } from "./sheet.js";

const notableGearIds: ReadonlySet<string> = new Set([
  "arcane-focus",
  "holy-symbol",
  "spellbook",
  ...Object.values(ammunitionGear).flat(),
]);

/**
 * Items worth naming in a summary: equipped armor, weapons, ammunition, magic items, spellcasting focuses, spellbooks,
 * tools and pack or quest items; other mundane gear is left out.
 */
export function notableItems(sheet: Pick<CharacterSheet, "inventory">): InventoryEntry[] {
  return sheet.inventory.filter((entry) => {
    const srdId = entry.srd ?? entry.id;
    if (weaponById.has(srdId) || magicItemById.has(srdId)) return true;
    if (armorById.has(srdId)) return entry.equipped;
    const gear = gearById.get(srdId);
    return gear === undefined || gear.category === "tool" || notableGearIds.has(srdId);
  });
}

/** True for an item that is not in the SRD equipment: a pack or quest item the story gave the character. */
export function isStoryItem(entry: InventoryEntry): boolean {
  const srdId = entry.srd ?? entry.id;
  return (
    !weaponById.has(srdId) &&
    !armorById.has(srdId) &&
    !gearById.has(srdId) &&
    !magicItemById.has(srdId)
  );
}
