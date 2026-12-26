import { d20Test, type D20Breakdown } from "../d20.js";
import { rollDice } from "../dice.js";
import { formatBreakdown } from "../format.js";
import { ok, type Result } from "../result.js";
import {
  reject,
  withCondition,
  withUses,
  type ChangeContext,
  type ChangeResult,
} from "./change-support.js";
import type { ChangeOf } from "./change-schema.js";
import { speciesById } from "./lookup.js";
import { deathSaveTarget, emptyDeathSaves, type CharacterSheet, type DeathSaves } from "./sheet.js";

/** A death saving throw succeeds on a total of at least 10. */
const deathSaveDc = 10;

const deadDeathSaves: DeathSaves = { ...emptyDeathSaves, failures: deathSaveTarget };

/** Feature id of the species trait that drops a character to 1 Hit Point instead of 0 (Orc Relentless Endurance). */
function relentlessEnduranceId(speciesId: string): string | undefined {
  return speciesById
    .get(speciesId)
    ?.traits.find((trait) =>
      trait.effects?.some((effect) => effect.type === "drop-to-one-hit-point"),
    )?.id;
}

/** The character regains Hit Points from 0: no longer Unconscious, death saves reset. */
function revive(sheet: CharacterSheet, hp: number): CharacterSheet {
  return {
    ...sheet,
    hp: { ...sheet.hp, current: hp },
    deathSaves: emptyDeathSaves,
    conditions: sheet.conditions.filter((condition) => condition !== "unconscious"),
  };
}

/** The Hit Points of a damage or heal change: its fixed amount, or its dice rolled (never below 0) with the breakdown to show. */
function pointsOf(
  ctx: ChangeContext,
  change: {
    amount?: number | undefined;
    dice?: string | undefined;
    dieValues?: number[] | undefined;
  },
  critical?: boolean,
): Result<{ points: number; roll?: string }, "change_rejected"> {
  if (change.dice === undefined) {
    return ok({ points: change.amount ?? 0 });
  }
  const rolled = rollDice(
    { expression: change.dice, critical, dieValues: change.dieValues },
    ctx.rng,
    "dieValues",
  );
  return rolled.ok
    ? ok({ points: Math.max(0, rolled.value.total), roll: formatBreakdown(rolled.value) })
    : reject(rolled.error.message);
}

export function applyDamage(ctx: ChangeContext, change: ChangeOf<"damage">): ChangeResult {
  const { sheet, derived } = ctx;
  const dealt = pointsOf(ctx, change, change.critical);
  if (!dealt.ok) {
    return dealt;
  }
  const max = derived.hitPoints.max;
  const resisted =
    change.damageType !== undefined && derived.resistances.includes(change.damageType);
  const amount = resisted ? Math.floor(dealt.value.points / 2) : dealt.value.points;
  const absorbed = Math.min(sheet.hp.temp, amount);
  const remaining = amount - absorbed;
  const temp = sheet.hp.temp - absorbed;
  const label = `${dealt.value.roll ?? String(dealt.value.points)}${change.damageType === undefined ? "" : ` ${change.damageType}`} damage${resisted ? ` halved to ${String(amount)} by resistance` : ""}`;
  const tempNote = absorbed > 0 ? `, ${String(absorbed)} absorbed by temporary HP` : "";
  const done = (
    hp: number,
    deathSaves: DeathSaves,
    text: string,
    extra: Partial<CharacterSheet> = {},
  ): ChangeResult =>
    ok({
      sheet: { ...sheet, ...extra, hp: { current: hp, temp }, deathSaves },
      text: `${label}${tempNote}: ${text}`,
    });

  const { current } = sheet.hp;
  if (current === 0 && remaining > 0) {
    if (remaining >= max) {
      return done(0, deadDeathSaves, `${sheet.name} dies`);
    }
    const failures = Math.min(
      deathSaveTarget,
      sheet.deathSaves.failures + (change.critical === true ? 2 : 1),
    );
    const next = { successes: sheet.deathSaves.successes, failures, stable: false };
    return failures >= deathSaveTarget
      ? done(0, next, `${sheet.name} dies (3 death save failures)`)
      : done(
          0,
          next,
          `death save failure ${String(failures)}/3${sheet.deathSaves.stable ? ", no longer stable" : ""}`,
        );
  }
  if (remaining === 0) {
    return done(
      current,
      sheet.deathSaves,
      `no Hit Points lost (HP ${String(current)}/${String(max)})`,
    );
  }
  if (remaining < current) {
    return done(
      current - remaining,
      sheet.deathSaves,
      `HP ${String(current - remaining)}/${String(max)}`,
    );
  }
  if (remaining - current >= max) {
    return done(0, deadDeathSaves, `massive damage, ${sheet.name} dies instantly`);
  }
  const endurance = relentlessEnduranceId(sheet.species.id);
  const enduranceUse = derived.featureUses.find((use) => use.id === endurance);
  if (enduranceUse !== undefined && enduranceUse.remaining > 0) {
    return done(
      1,
      sheet.deathSaves,
      `would drop to 0 HP but ${enduranceUse.name} leaves ${sheet.name} at 1 HP`,
      {
        featureUses: withUses(sheet.featureUses, { [enduranceUse.id]: enduranceUse.used + 1 }),
      },
    );
  }
  return done(
    0,
    emptyDeathSaves,
    `${sheet.name} drops to 0 HP and is Unconscious, making death saves`,
    {
      conditions: withCondition(sheet.conditions, "unconscious"),
    },
  );
}

export function applyHeal(ctx: ChangeContext, change: ChangeOf<"heal">): ChangeResult {
  const { sheet, derived } = ctx;
  const restored = pointsOf(ctx, change);
  if (!restored.ok) {
    return restored;
  }
  const max = derived.hitPoints.max;
  const hp = Math.min(max, sheet.hp.current + restored.value.points);
  const revived = sheet.hp.current === 0 && hp > 0;
  return ok({
    sheet: revived ? revive(sheet, hp) : { ...sheet, hp: { ...sheet.hp, current: hp } },
    text: `${restored.value.roll === undefined ? "" : `${restored.value.roll}: `}healed ${String(hp - sheet.hp.current)} (HP ${String(hp)}/${String(max)})${revived ? ", no longer Unconscious, death saves reset" : ""}`,
  });
}

export function applyTempHp({ sheet }: ChangeContext, change: ChangeOf<"temp_hp">): ChangeResult {
  const kept = Math.max(sheet.hp.temp, change.amount);
  const text =
    kept === sheet.hp.temp && change.amount !== kept
      ? `kept the ${String(kept)} temporary HP already held (temporary HP don't stack)`
      : `${String(kept)} temporary HP`;
  return ok({ sheet: { ...sheet, hp: { ...sheet.hp, temp: kept } }, text });
}

/**
 * A death saving throw is a d20 Test without an ability: the saving throw bonuses and the Exhaustion penalty apply,
 * a natural 1 counts as two failures and a natural 20 regains 1 Hit Point.
 */
export function applyDeathSave(
  { sheet, derived, rng }: ChangeContext,
  change: ChangeOf<"death_save">,
): ChangeResult {
  if (sheet.hp.current > 0) {
    return reject(
      `${sheet.name} has ${String(sheet.hp.current)} HP; death saves are only made at 0 HP.`,
    );
  }
  if (sheet.deathSaves.stable) {
    return reject(`${sheet.name} is stable and doesn't make death saves until damaged.`);
  }
  if (change.dieValues !== undefined && change.result !== undefined) {
    return reject("Send either dieValues or result for a death save, not both.");
  }
  let roll: D20Breakdown | undefined;
  if (change.result === undefined) {
    const rolled = d20Test(
      {
        kind: "saving_throw",
        modifiers: derived.deathSaves.parts,
        mode: "none",
        dc: deathSaveDc,
        dieValues: change.dieValues,
        rerollNaturalOne: derived.rerollNaturalOne,
      },
      rng,
      "dieValues",
    );
    if (!rolled.ok) {
      return reject(rolled.error.message);
    }
    roll = rolled.value;
  }
  const prefix =
    roll === undefined
      ? `death save: ${String(change.result)}`
      : `death save ${formatBreakdown(roll)}`;
  if (roll?.die === 20) {
    return ok({
      sheet: revive(sheet, 1),
      text: `${prefix}; natural 20, regains 1 HP and is no longer Unconscious`,
    });
  }
  const natural1 = roll?.die === 1;
  const succeeded =
    !natural1 && (roll === undefined ? change.result === "success" : roll.outcome === "success");
  const successes = sheet.deathSaves.successes + (succeeded ? 1 : 0);
  const failures = Math.min(
    deathSaveTarget,
    sheet.deathSaves.failures + (succeeded ? 0 : natural1 ? 2 : 1),
  );
  const natural1Note = natural1 ? " (natural 1, two failures)" : "";
  if (failures >= deathSaveTarget) {
    return ok({
      sheet: { ...sheet, deathSaves: deadDeathSaves },
      text: `${prefix}${natural1Note}; ${sheet.name} dies (3 failures)`,
    });
  }
  if (successes >= deathSaveTarget) {
    return ok({
      sheet: { ...sheet, deathSaves: { ...emptyDeathSaves, stable: true } },
      text: `${prefix}; ${sheet.name} is stable`,
    });
  }
  return ok({
    sheet: { ...sheet, deathSaves: { successes, failures, stable: false } },
    text: `${prefix}${natural1Note}; ${String(successes)} successes, ${String(failures)} failures`,
  });
}

export function applyStabilize({ sheet }: ChangeContext): ChangeResult {
  if (sheet.hp.current > 0) {
    return reject(
      `${sheet.name} has ${String(sheet.hp.current)} HP; only a character at 0 HP can be stabilized.`,
    );
  }
  if (sheet.deathSaves.stable) {
    return reject(`${sheet.name} is already stable.`);
  }
  return ok({
    sheet: { ...sheet, deathSaves: { ...emptyDeathSaves, stable: true } },
    text: "is stable at 0 HP, still Unconscious until healed or 1d4 hours pass",
  });
}
