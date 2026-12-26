import type { ParsedChange } from "./change-schema.js";
import { srdItemName } from "./lookup.js";
import { deathSaveTarget, type CharacterSheet } from "./sheet.js";

/**
 * The structured fields of a change summary: `amount` is a signed HP, XP or gold value, or the new Exhaustion level,
 * character level or spell slot level; `ref` names what changed (a condition, SRD item or feature id, or a death save outcome);
 * `name` is the item's name as stored on the sheet.
 */
export interface ChangeDetail {
  amount?: number;
  ref?: string;
  name?: string;
}

const hitPoints = (sheet: CharacterSheet): number => sheet.hp.current + sheet.hp.temp;

/** The SRD id of an item that still has its SRD name, so it can be named in any language; `undefined` for a renamed or non-SRD item. */
function srdRef(sheet: CharacterSheet, id: string): string | undefined {
  const entry = sheet.inventory.find((candidate) => candidate.id === id);
  const srdId = entry?.srd ?? entry?.id;
  return srdId !== undefined && srdItemName(srdId) === entry?.name ? srdId : undefined;
}

const itemRef = (sheet: CharacterSheet, id: string): ChangeDetail => {
  const ref = srdRef(sheet, id);
  const entry = sheet.inventory.find((candidate) => candidate.id === id);
  return {
    ...(ref === undefined ? {} : { ref }),
    ...(entry === undefined ? {} : { name: entry.name }),
  };
};

/** How a death save went: `revived` (natural 20), `dead`, `stable`, `failure` or `success`. */
function deathSaveOutcome(before: CharacterSheet, after: CharacterSheet): string {
  if (after.hp.current > before.hp.current) return "revived";
  if (after.deathSaves.failures >= deathSaveTarget) return "dead";
  if (after.deathSaves.stable) return "stable";
  return after.deathSaves.failures > before.deathSaves.failures ? "failure" : "success";
}

/**
 * The `amount` and `ref` of one applied change, read from the sheet before and after it. A change without a
 * structured form, or one that changed nothing, gets an empty detail.
 */
export function changeDetail(
  change: ParsedChange,
  before: CharacterSheet,
  after: CharacterSheet,
): ChangeDetail {
  switch (change.type) {
    case "damage":
    case "heal":
    case "temp_hp":
      return { amount: hitPoints(after) - hitPoints(before) };
    case "xp":
      return { amount: change.amount };
    case "coins":
      return change.gp === undefined || change.gp === 0 ? {} : { amount: change.gp };
    case "condition_add":
      return before.conditions.some((condition) => condition === change.id)
        ? {}
        : { ref: change.id };
    case "condition_remove":
      return before.conditions.some((condition) => condition === change.id)
        ? { ref: change.id }
        : {};
    case "exhaustion":
      return { amount: after.exhaustion };
    case "item_add":
      return itemRef(after, change.id);
    case "item_remove":
    case "equip":
    case "unequip":
    case "attune":
    case "unattune":
      return itemRef(before, change.id);
    case "use_feature":
    case "restore_feature":
      return { ref: change.key };
    case "level_up":
      return { amount: after.level };
    case "death_save":
      return { ref: deathSaveOutcome(before, after) };
    case "spend_slot":
      return { amount: change.level };
    case "stabilize":
    case "arcane_recovery":
    case "set_spells":
    case "set_portrait":
    case "short_rest":
    case "long_rest":
      return {};
  }
}
