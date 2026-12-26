import { err, type DomainError } from "../result.js";
import {
  armor,
  backgrounds,
  classes,
  conditions,
  equipmentGear,
  feats,
  magicItems,
  species,
  spellLevelKeySchema,
  spellLists,
  spells,
  weapons,
  type SpellListId,
} from "../srd/index.js";

function byId<T extends { id: string }>(items: readonly T[]): ReadonlyMap<string, T> {
  return new Map(items.map((item) => [item.id, item]));
}

export const conditionById = byId(conditions);
export const spellListById = byId(spellLists);
export const classById = byId(classes);
export const speciesById = byId(species);
export const backgroundById = byId(backgrounds);
export const featById = byId(feats);
export const spellById = byId(spells);
export const weaponById = byId(weapons);
export const armorById = byId(armor);
export const gearById = byId(equipmentGear);
export const magicItemById = byId(magicItems);

/** Ids of the spells of one spell level on a class list. */
export function listSpells(list: SpellListId, level: number): readonly string[] {
  const key = spellLevelKeySchema.safeParse(String(level));
  return key.success ? (spellListById.get(list)?.spells[key.data] ?? []) : [];
}

const maxListed = 30;

/** Fails with the list of valid ids (truncated when long) so the caller can correct the id. */
export function unknownId(
  what: string,
  id: string,
  valid: Iterable<string>,
): { ok: false; error: DomainError<"unknown_id"> } {
  const ids = [...valid];
  const listed = ids.slice(0, maxListed).join(", ");
  return err(
    "unknown_id",
    `Unknown ${what} '${id}'. Valid ids: ${listed}${ids.length > maxListed ? ", ..." : ""}.`,
  );
}

/** Display name of an SRD weapon, armor, gear or magic item, or undefined when the id is not an SRD item. */
export function srdItemName(id: string): string | undefined {
  return (weaponById.get(id) ?? armorById.get(id) ?? gearById.get(id) ?? magicItemById.get(id))
    ?.name;
}
