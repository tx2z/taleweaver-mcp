import { z } from "zod";
import type { Rng } from "../rng.js";
import { err, ok, zodIssuesMessage, type Result } from "../result.js";
import { changeDetail } from "./change-detail.js";
import { changeSchema, changeTypes, type ChangeOf, type ParsedChange } from "./change-schema.js";
import {
  reject,
  rejectIfDead,
  withCondition,
  type ChangeContext,
  type ChangeResult,
  type SheetCondition,
} from "./change-support.js";
import { deriveSheet } from "./derive.js";
import {
  applyDamage,
  applyDeathSave,
  applyHeal,
  applyStabilize,
  applyTempHp,
} from "./hit-points.js";
import { applyAttune, applyEquip, applyItemAdd, applyItemRemove } from "./inventory.js";
import { applyLevelUp } from "./level-up.js";
import { applyLongRest, applyShortRest } from "./rests.js";
import {
  applyArcaneRecovery,
  applyCoins,
  applyRestoreFeature,
  applySetSpells,
  applySpendSlot,
  applyUseFeature,
  applyXp,
} from "./resources.js";
import { characterSheetSchema, type CharacterSheet } from "./sheet.js";

export const changeSummarySchema = z.object({
  type: z.enum(changeTypes),
  /** Short description of what happened, readable aloud and stored in the campaign event log. */
  text: z.string(),
  /** Present when the change makes the next level available. */
  levelUpAvailable: z.literal(true).optional(),
  /** Signed Hit Points, XP or gold the change moved (negative for damage), or the new Exhaustion level, character level or spell slot level. */
  amount: z.int().optional(),
  /** What changed: a condition, item or feature id, or the outcome of a death save. */
  ref: z.string().optional(),
  /** The item's name as stored on the sheet, for item changes. */
  name: z.string().optional(),
});
export type ChangeSummary = z.infer<typeof changeSummarySchema>;

export interface AppliedChanges {
  sheet: CharacterSheet;
  applied: ChangeSummary[];
}

function conditionChange(
  ctx: ChangeContext,
  id: SheetCondition | "exhaustion",
  add: boolean,
): ChangeResult {
  if (id === "exhaustion") {
    return reject(
      "Exhaustion is a level, not a toggle: send { type: 'exhaustion', delta } instead.",
    );
  }
  const has = ctx.sheet.conditions.includes(id);
  const conditions = add
    ? withCondition(ctx.sheet.conditions, id)
    : ctx.sheet.conditions.filter((c) => c !== id);
  const text =
    add === has
      ? `${ctx.sheet.name} ${add ? "already has" : "doesn't have"} ${id}`
      : `${add ? "gained" : "lost"} ${id}`;
  return ok({ sheet: { ...ctx.sheet, conditions }, text });
}

function exhaustionChange(ctx: ChangeContext, change: ChangeOf<"exhaustion">): ChangeResult {
  const level = Math.min(6, Math.max(0, ctx.sheet.exhaustion + change.delta));
  const text =
    level >= 6
      ? `Exhaustion 6: ${ctx.sheet.name} dies`
      : `Exhaustion ${String(ctx.sheet.exhaustion)} -> ${String(level)}`;
  return ok({ sheet: { ...ctx.sheet, exhaustion: level }, text });
}

function applyOne(ctx: ChangeContext, change: ParsedChange): ChangeResult {
  switch (change.type) {
    case "damage":
      return applyDamage(ctx, change);
    case "heal":
      return applyHeal(ctx, change);
    case "temp_hp":
      return applyTempHp(ctx, change);
    case "death_save":
      return applyDeathSave(ctx, change);
    case "stabilize":
      return applyStabilize(ctx);
    case "condition_add":
      return conditionChange(ctx, change.id, true);
    case "condition_remove":
      return conditionChange(ctx, change.id, false);
    case "exhaustion":
      return exhaustionChange(ctx, change);
    case "item_add":
      return applyItemAdd(ctx, change);
    case "item_remove":
      return applyItemRemove(ctx, change);
    case "equip":
      return applyEquip(ctx, { id: change.id, equipped: true });
    case "unequip":
      return applyEquip(ctx, { id: change.id, equipped: false });
    case "attune":
      return applyAttune(ctx, { id: change.id, attuned: true });
    case "unattune":
      return applyAttune(ctx, { id: change.id, attuned: false });
    case "coins":
      return applyCoins(ctx, change);
    case "xp":
      return applyXp(ctx, change);
    case "use_feature":
      return applyUseFeature(ctx, change);
    case "restore_feature":
      return applyRestoreFeature(ctx, change);
    case "spend_slot":
      return applySpendSlot(ctx, change);
    case "arcane_recovery":
      return applyArcaneRecovery(ctx, change);
    case "set_portrait":
      return ok({
        sheet: { ...ctx.sheet, portrait: change.portrait },
        text: `look changed to portrait ${String(change.portrait)}`,
      });
    case "set_spells":
      return applySetSpells(ctx, change);
    case "short_rest":
      return applyShortRest(ctx, change);
    case "long_rest":
      return applyLongRest(ctx);
    case "level_up":
      return applyLevelUp(ctx, change);
  }
}

function parseChanges(changes: unknown): Result<ParsedChange[], "invalid_input"> {
  if (!Array.isArray(changes) || changes.length === 0) {
    return err(
      "invalid_input",
      `changes must be a non-empty array of { type, ... }. Types: ${changeTypes.join(", ")}.`,
    );
  }
  const parsed: ParsedChange[] = [];
  const problems: string[] = [];
  changes.forEach((item: unknown, index) => {
    const result = changeSchema.safeParse(item);
    if (result.success) {
      parsed.push(result.data);
      return;
    }
    const type = z.object({ type: z.string() }).safeParse(item);
    problems.push(
      `Change ${String(index + 1)}: ${
        type.success && !changeTypes.some((known) => known === type.data.type)
          ? `unknown type '${type.data.type}'. Types: ${changeTypes.join(", ")}`
          : zodIssuesMessage(result.error)
      }.`,
    );
  });
  return problems.length > 0
    ? err("invalid_input", `${problems.join(" ")} Nothing was applied.`)
    : ok(parsed);
}

/**
 * Applies the changes in order to the sheet. They are atomic: when one fails, nothing is applied and the error says
 * which change failed and why. A dead character accepts no change. The sheet is derived once per change, so every
 * intermediate sheet is valid.
 */
export function applyChanges(
  sheet: CharacterSheet,
  changes: unknown,
  rng: Rng,
): Result<AppliedChanges, "invalid_input" | "change_rejected"> {
  const parsed = parseChanges(changes);
  if (!parsed.ok) {
    return parsed;
  }
  const stored = characterSheetSchema.safeParse(sheet);
  if (!stored.success) {
    return err(
      "invalid_input",
      `The stored character sheet is invalid: ${zodIssuesMessage(stored.error)}.`,
    );
  }
  const first = deriveSheet(stored.data);
  if (!first.ok) {
    return err("invalid_input", `The stored character sheet is invalid: ${first.error.message}`);
  }
  let current = stored.data;
  let derived = first.value;
  const applied: ChangeSummary[] = [];
  for (const [index, change] of parsed.value.entries()) {
    const failed = (message: string) =>
      err(
        "change_rejected",
        `Change ${String(index + 1)} (${change.type}) failed: ${message} Nothing was applied.`,
      );
    const alive = rejectIfDead(current);
    if (!alive.ok) {
      return failed(alive.error.message);
    }
    const result = applyOne({ sheet: current, derived, rng }, change);
    if (!result.ok) {
      return failed(result.error.message);
    }
    const next =
      result.value.derived === undefined
        ? deriveSheet(result.value.sheet)
        : ok(result.value.derived);
    if (!next.ok) {
      return failed(`the result is not a valid character: ${next.error.message}`);
    }
    const detail = changeDetail(change, current, result.value.sheet);
    current = result.value.sheet;
    derived = next.value;
    applied.push({
      type: change.type,
      text: `${current.name}: ${result.value.text}`,
      ...detail,
      ...(result.value.levelUpAvailable === undefined ? {} : { levelUpAvailable: true as const }),
    });
  }
  return ok({ sheet: current, applied });
}
