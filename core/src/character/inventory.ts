import { ok, type Result } from "../result.js";
import type { ChangeOf } from "./change-schema.js";
import { reject, type ChangeContext, type ChangeResult } from "./change-support.js";
import { magicItemById, srdItemName } from "./lookup.js";
import { itemUseId, type CharacterSheet, type InventoryEntry } from "./sheet.js";

function findEntry(ctx: ChangeContext, id: string): Result<InventoryEntry, "change_rejected"> {
  const entry = ctx.sheet.inventory.find((candidate) => candidate.id === id);
  return entry === undefined
    ? reject(
        `${ctx.sheet.name} has no inventory item '${id}'. Items: ${ctx.sheet.inventory.map((item) => item.id).join(", ") || "none"}.`,
      )
    : ok(entry);
}

function replaceEntry(
  ctx: ChangeContext,
  entry: InventoryEntry,
  patch: Partial<InventoryEntry>,
): InventoryEntry[] {
  return ctx.sheet.inventory.map((candidate) =>
    candidate === entry ? { ...entry, ...patch } : candidate,
  );
}

/** The stored uses without the charges or free casts of the inventory item. */
function withoutItemUses(
  featureUses: CharacterSheet["featureUses"],
  inventoryId: string,
): CharacterSheet["featureUses"] {
  return Object.fromEntries(
    Object.entries(featureUses).filter(([key]) => key !== itemUseId(inventoryId)),
  );
}

export function applyItemAdd(ctx: ChangeContext, change: ChangeOf<"item_add">): ChangeResult {
  const { sheet } = ctx;
  const existing = sheet.inventory.find((entry) => entry.id === change.id);
  if (existing !== undefined) {
    const quantity = existing.quantity + change.quantity;
    return ok({
      sheet: { ...sheet, inventory: replaceEntry(ctx, existing, { quantity }) },
      text: `added ${String(change.quantity)} ${existing.name} (now ${String(quantity)})`,
    });
  }
  const name = change.name ?? srdItemName(change.srd ?? change.id);
  if (name === undefined) {
    return reject(
      `'${change.id}' isn't an SRD item id, so send a name for it (and srd with the SRD item id if it should use that item's rules).`,
    );
  }
  const entry: InventoryEntry = {
    id: change.id,
    name,
    ...(change.srd === undefined ? {} : { srd: change.srd }),
    quantity: change.quantity,
    equipped: false,
    attuned: false,
  };
  return ok({
    sheet: { ...sheet, inventory: [...sheet.inventory, entry] },
    text: `added ${String(change.quantity)} ${name}`,
  });
}

export function applyItemRemove(ctx: ChangeContext, change: ChangeOf<"item_remove">): ChangeResult {
  const found = findEntry(ctx, change.id);
  if (!found.ok) {
    return found;
  }
  const entry = found.value;
  if (change.quantity > entry.quantity) {
    return reject(
      `${ctx.sheet.name} has only ${String(entry.quantity)} ${entry.name}, can't remove ${String(change.quantity)}.`,
    );
  }
  const gone = change.quantity === entry.quantity;
  return ok({
    sheet: {
      ...ctx.sheet,
      inventory: gone
        ? ctx.sheet.inventory.filter((candidate) => candidate !== entry)
        : replaceEntry(ctx, entry, { quantity: entry.quantity - change.quantity }),
      ...(gone ? { featureUses: withoutItemUses(ctx.sheet.featureUses, entry.id) } : {}),
    },
    text: `removed ${String(change.quantity)} ${entry.name}${gone ? "" : ` (${String(entry.quantity - change.quantity)} left)`}`,
  });
}

/** Equipping several suits of armor or shields is rejected when the resulting sheet is derived. */
export function applyEquip(
  ctx: ChangeContext,
  change: { id: string; equipped: boolean },
): ChangeResult {
  const found = findEntry(ctx, change.id);
  if (!found.ok) {
    return found;
  }
  return ok({
    sheet: {
      ...ctx.sheet,
      inventory: replaceEntry(ctx, found.value, { equipped: change.equipped }),
    },
    text: `${change.equipped ? "equipped" : "unequipped"} ${found.value.name}`,
  });
}

export function applyAttune(
  ctx: ChangeContext,
  change: { id: string; attuned: boolean },
): ChangeResult {
  const found = findEntry(ctx, change.id);
  if (!found.ok) {
    return found;
  }
  const entry = found.value;
  const magic = magicItemById.get(entry.srd ?? entry.id);
  if (change.attuned && magic?.requiresAttunement !== true) {
    return reject(`${entry.name} doesn't require attunement.`);
  }
  if (
    change.attuned &&
    magic?.attunementRestriction === "spellcaster" &&
    ctx.derived.spellcasting === undefined
  ) {
    return reject(
      `${entry.name} requires attunement by a spellcaster, and ${ctx.sheet.name} isn't one.`,
    );
  }
  return ok({
    sheet: {
      ...ctx.sheet,
      inventory: replaceEntry(ctx, entry, { attuned: change.attuned }),
      ...(!change.attuned && magic?.requiresAttunement === true
        ? { featureUses: withoutItemUses(ctx.sheet.featureUses, entry.id) }
        : {}),
    },
    text: `${change.attuned ? "attuned to" : "ended attunement with"} ${entry.name}`,
  });
}
