import { formatBreakdown } from "../format.js";
import { rollDice } from "../dice.js";
import { ok, type Result } from "../result.js";
import { levelXpThresholds } from "../srd/index.js";
import type { ChangeOf } from "./change-schema.js";
import { reject, withUses, type ChangeContext, type ChangeResult } from "./change-support.js";
import { incapacitatingConditions } from "./condition-rules.js";
import { deriveSheet } from "./derive.js";
import { applyHeal } from "./hit-points.js";
import type { DerivedFeatureUse } from "./derived.js";
import { classById } from "./lookup.js";
import { validateSpellPicks } from "./picks.js";
import { coinsSchema, mergeSpells, type CharacterSheet } from "./sheet.js";

const coinTypes = coinsSchema.keyof().options;

export function applyCoins({ sheet }: ChangeContext, change: ChangeOf<"coins">): ChangeResult {
  const coins = { ...sheet.coins };
  const parts: string[] = [];
  for (const type of coinTypes) {
    const delta = change[type] ?? 0;
    if (delta === 0) {
      continue;
    }
    if (coins[type] + delta < 0) {
      return reject(
        `Not enough ${type}: ${sheet.name} has ${String(coins[type])} ${type} and the change is ${String(delta)}. Coins aren't converted automatically: spend the denominations the character has, or convert first with an explicit coins change (for example { gp: -1, sp: 10 }).`,
      );
    }
    coins[type] += delta;
    parts.push(`${delta > 0 ? "+" : ""}${String(delta)} ${type}`);
  }
  if (parts.length === 0) {
    return reject("A coins change needs at least one non-zero amount of cp, sp, ep, gp or pp.");
  }
  const balance = coinTypes
    .filter((type) => coins[type] > 0)
    .map((type) => `${String(coins[type])} ${type}`);
  return ok({
    sheet: { ...sheet, coins },
    text: `coins ${parts.join(", ")} (now ${balance.join(", ") || "none"})`,
  });
}

/** What the XP total means for the next level: the XP still needed, or that the level is available. */
function nextLevelNote(xp: number, next: { level: number; xp: number } | undefined): string {
  if (next === undefined) return "";
  return xp >= next.xp
    ? `; level ${String(next.level)} is available: send a level_up change`
    : `; level ${String(next.level)} needs ${String(next.xp)} XP (${String(next.xp - xp)} more)`;
}

export function applyXp({ sheet }: ChangeContext, change: ChangeOf<"xp">): ChangeResult {
  const xp = sheet.xp + change.amount;
  const next = levelXpThresholds.find((threshold) => threshold.level === sheet.level + 1);
  const available = next !== undefined && xp >= next.xp;
  return ok({
    sheet: { ...sheet, xp },
    text: `+${String(change.amount)} XP (total ${String(xp)})${nextLevelNote(xp, next)}${available && sheet.hp.current === 0 ? " (after healing)" : ""}`,
    ...(available ? { levelUpAvailable: true as const } : {}),
  });
}

function findUse(
  { sheet, derived }: ChangeContext,
  key: string,
): Result<DerivedFeatureUse, "change_rejected"> {
  const use = derived.featureUses.find((candidate) => candidate.id === key);
  return use === undefined
    ? reject(
        `${sheet.name} has no feature with limited uses '${key}'. Valid keys: ${derived.featureUses.map((candidate) => candidate.id).join(", ") || "none"}.`,
      )
    : ok(use);
}

/** Why the character can't take a Bonus Action, or undefined when it can. */
function cantAct({ sheet }: ChangeContext): string | undefined {
  if (sheet.hp.current === 0) return "is at 0 HP";
  const condition = sheet.conditions.find((candidate) =>
    incapacitatingConditions.includes(candidate),
  );
  return condition === undefined ? undefined : `is ${condition}`;
}

/**
 * Spends uses of a limited feature. A feature that restores Hit Points (Second Wind) rolls its healing with the
 * injected RNG and applies it with the use.
 */
export function applyUseFeature(ctx: ChangeContext, change: ChangeOf<"use_feature">): ChangeResult {
  const found = findUse(ctx, change.key);
  if (!found.ok) {
    return found;
  }
  const use = found.value;
  if (use.remaining < change.count) {
    return reject(
      `${use.name} has ${String(use.remaining)} of ${String(use.max)} uses left, can't use it ${String(change.count)} time(s).`,
    );
  }
  const spent = withUses(ctx.sheet.featureUses, { [use.id]: use.used + change.count });
  const text = `used ${use.name} (${String(use.remaining - change.count)}/${String(use.max)} left)`;
  const healing = ctx.derived.features.find((feature) => feature.id === use.id)?.healing;
  if (healing === undefined || !change.heal) {
    return ok({ sheet: { ...ctx.sheet, featureUses: spent }, text });
  }
  if (change.count !== 1) {
    return reject(`${use.name} heals on each use: send one use_feature change per use.`);
  }
  const blocker = cantAct(ctx);
  if (blocker !== undefined) {
    return reject(
      `${use.name} heals as a Bonus Action but ${ctx.sheet.name} ${blocker} and can't take a Bonus Action.`,
    );
  }
  const rolled = rollDice(
    {
      expression: healing.bonus > 0 ? `${healing.dice}+${String(healing.bonus)}` : healing.dice,
      dieValues: change.dieValues,
    },
    ctx.rng,
    "dieValues",
  );
  if (!rolled.ok) {
    return reject(rolled.error.message);
  }
  const healed = applyHeal(ctx, { type: "heal", amount: rolled.value.total });
  if (!healed.ok) {
    return healed;
  }
  return ok({
    sheet: { ...healed.value.sheet, featureUses: spent },
    text: `${text}, healing ${formatBreakdown(rolled.value)}: ${healed.value.text}`,
  });
}

export function applyRestoreFeature(
  ctx: ChangeContext,
  change: ChangeOf<"restore_feature">,
): ChangeResult {
  const found = findUse(ctx, change.key);
  if (!found.ok) {
    return found;
  }
  const use = found.value;
  const used = change.count === undefined ? 0 : Math.max(0, use.used - change.count);
  return ok({
    sheet: { ...ctx.sheet, featureUses: withUses(ctx.sheet.featureUses, { [use.id]: used }) },
    text: `restored ${use.name} (${String(use.max - used)}/${String(use.max)} available)`,
  });
}

export function applySpendSlot(
  { sheet, derived }: ChangeContext,
  change: ChangeOf<"spend_slot">,
): ChangeResult {
  const slot = derived.spellcasting?.slots.find((candidate) => candidate.level === change.level);
  if (slot === undefined) {
    const levels = derived.spellcasting?.slots.map((candidate) => String(candidate.level)) ?? [];
    return reject(
      `${sheet.name} has no level ${String(change.level)} spell slots${levels.length > 0 ? `; slot levels: ${levels.join(", ")}` : " (not a spellcaster)"}.`,
    );
  }
  if (slot.remaining === 0) {
    return reject(
      `${sheet.name} has no level ${String(change.level)} spell slots left (0 of ${String(slot.max)}).`,
    );
  }
  const spellSlotsUsed = Array.from(
    { length: Math.max(sheet.spellSlotsUsed.length, change.level) },
    (_, index) => (sheet.spellSlotsUsed[index] ?? 0) + (index + 1 === change.level ? 1 : 0),
  );
  return ok({
    sheet: { ...sheet, spellSlotsUsed },
    text: `spent a level ${String(change.level)} spell slot (${String(slot.remaining - 1)}/${String(slot.max)} left)`,
  });
}

/**
 * Spends the use of the class feature that recovers spell slots and gives back slots whose combined level is at most
 * half the class level, rounded up.
 */
export function applyArcaneRecovery(
  ctx: ChangeContext,
  change: ChangeOf<"arcane_recovery">,
): ChangeResult {
  const { sheet, derived } = ctx;
  const feature = classById
    .get(sheet.class)
    ?.features.find((candidate) =>
      candidate.effects?.some((effect) => effect.type === "slot-recovery"),
    );
  const recovery = feature?.effects?.find((effect) => effect.type === "slot-recovery");
  const use = derived.featureUses.find((candidate) => candidate.id === feature?.id);
  if (feature === undefined || recovery === undefined || use === undefined) {
    return reject(`${sheet.name} has no Arcane Recovery; only Wizards do.`);
  }
  if (use.remaining === 0) {
    return reject(`${feature.name} was already used since the last Long Rest.`);
  }
  const budget = Math.ceil(sheet.level / 2);
  const total = change.slots.reduce((sum, level) => sum + level, 0);
  if (change.slots.some((level) => level > recovery.maxSlotLevel) || total > budget) {
    return reject(
      `${feature.name} restores slots with a combined level of at most ${String(budget)} (none of level ${String(recovery.maxSlotLevel + 1)} or higher); got ${change.slots.join(" + ")}.`,
    );
  }
  const counts = new Map<number, number>();
  for (const level of change.slots) {
    counts.set(level, (counts.get(level) ?? 0) + 1);
  }
  const restored = [...sheet.spellSlotsUsed];
  for (const [level, count] of counts) {
    const used = sheet.spellSlotsUsed[level - 1] ?? 0;
    if (used < count) {
      return reject(
        `Only ${String(used)} level ${String(level)} slot(s) are spent; can't recover ${String(count)}.`,
      );
    }
    restored[level - 1] = used - count;
  }
  return ok({
    sheet: {
      ...sheet,
      spellSlotsUsed: restored,
      featureUses: withUses(sheet.featureUses, { [use.id]: use.used + 1 }),
    },
    text: `${feature.name} restored spell slots of level ${change.slots.join(", ")}`,
  });
}

export function applySetSpells(
  { sheet }: ChangeContext,
  change: ChangeOf<"set_spells">,
): ChangeResult {
  const next: CharacterSheet = { ...sheet, spells: mergeSpells(sheet.spells, change) };
  const derived = deriveSheet(next);
  if (!derived.ok) {
    return reject(derived.error.message);
  }
  const cls = classById.get(sheet.class);
  if (cls === undefined) {
    return reject(`Unknown class '${sheet.class}'.`);
  }
  const problems = validateSpellPicks(next, derived.value, cls, {
    mode: "change",
    before: sheet.spells,
  });
  if (problems.length > 0) {
    return reject(problems.join(" "));
  }
  const changed = (["cantrips", "prepared", "spellbook"] as const).filter(
    (key) => change[key] !== undefined,
  );
  return ok({
    sheet: next,
    text: `updated spells (${changed.join(", ")})`,
    derived: derived.value,
  });
}
