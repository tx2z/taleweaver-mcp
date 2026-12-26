import { ok } from "../result.js";
import type { ChangeOf } from "./change-schema.js";
import { reject, withUses, type ChangeContext, type ChangeResult } from "./change-support.js";
import { emptyDeathSaves } from "./sheet.js";

function restBlocked(
  { sheet }: ChangeContext,
  rest: string,
): ReturnType<typeof reject> | undefined {
  return sheet.hp.current === 0
    ? reject(
        `${sheet.name} has 0 HP; a ${rest} needs at least 1 HP to start. Heal the character first.`,
      )
    : undefined;
}

/** Spends Hit Dice (rolled with the RNG or taken from physical dice) and recovers short rest features. */
export function applyShortRest(ctx: ChangeContext, change: ChangeOf<"short_rest">): ChangeResult {
  const blocked = restBlocked(ctx, "Short Rest");
  if (blocked !== undefined) {
    return blocked;
  }
  const { sheet, derived, rng } = ctx;
  const { die, remaining } = derived.hitDice;
  if (change.hitDice > remaining) {
    return reject(
      `${sheet.name} has ${String(remaining)} Hit Dice left, can't spend ${String(change.hitDice)}.`,
    );
  }
  const { dieValues } = change;
  if (dieValues !== undefined) {
    if (dieValues.length !== change.hitDice) {
      return reject(
        `dieValues has ${String(dieValues.length)} values for ${String(change.hitDice)} Hit Dice.`,
      );
    }
    if (dieValues.some((value) => value < 1 || value > die)) {
      return reject(
        `Every Hit Die is a d${String(die)}: dieValues must be between 1 and ${String(die)}.`,
      );
    }
  }
  const rolls = dieValues ?? Array.from({ length: change.hitDice }, () => rng.int(1, die));
  const conModifier = derived.abilities.con.modifier;
  const healing = rolls.reduce((sum, roll) => sum + Math.max(1, roll + conModifier), 0);
  const hp = Math.min(derived.hitPoints.max, sheet.hp.current + healing);

  const featureUses: Record<string, number> = {};
  const recovered: string[] = [];
  for (const use of derived.featureUses) {
    if (use.used === 0 || use.recovery === "long-rest" || use.recovery === "dawn") {
      continue;
    }
    const left = use.recovery === "short-rest-one-long-rest-all" ? use.used - 1 : 0;
    featureUses[use.id] = left;
    recovered.push(use.name);
  }

  const spent =
    change.hitDice === 0
      ? "no Hit Dice spent"
      : `spent ${String(change.hitDice)} d${String(die)} Hit Dice (${rolls.join(", ")}, CON ${conModifier < 0 ? "" : "+"}${String(conModifier)} each) and regained ${String(hp - sheet.hp.current)} HP (HP ${String(hp)}/${String(derived.hitPoints.max)})`;
  return ok({
    sheet: {
      ...sheet,
      hp: { ...sheet.hp, current: hp },
      hitDiceSpent: sheet.hitDiceSpent + change.hitDice,
      featureUses: withUses(sheet.featureUses, featureUses),
    },
    text: `short rest: ${spent}${recovered.length > 0 ? `; recovered ${recovered.join(", ")}` : ""}`,
  });
}

/** Long Rest (SRD 5.2.1): full HP, all Hit Dice, slots and long rest features, one Exhaustion level less, no Temporary HP. */
export function applyLongRest(ctx: ChangeContext): ChangeResult {
  const blocked = restBlocked(ctx, "Long Rest");
  if (blocked !== undefined) {
    return blocked;
  }
  const { sheet, derived } = ctx;
  const dawnUses = Object.fromEntries(
    derived.featureUses
      .filter((use) => use.recovery === "dawn" && use.used > 0)
      .map((use) => [use.id, use.used]),
  );
  const exhaustion = Math.max(0, sheet.exhaustion - 1);
  return ok({
    sheet: {
      ...sheet,
      hp: { current: derived.hitPoints.max, temp: 0 },
      deathSaves: emptyDeathSaves,
      hitDiceSpent: 0,
      spellSlotsUsed: [],
      featureUses: dawnUses,
      exhaustion,
    },
    text: `long rest: HP ${String(derived.hitPoints.max)}/${String(derived.hitPoints.max)}, all Hit Dice, spell slots and features restored${sheet.exhaustion > 0 ? `, Exhaustion ${String(sheet.exhaustion)} -> ${String(exhaustion)}` : ""}`,
  });
}
