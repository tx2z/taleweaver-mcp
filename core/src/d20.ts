import { z } from "zod";
import type { Rng } from "./rng.js";
import { err, ok, zodIssuesMessage, type Result } from "./result.js";

export const d20KindSchema = z.enum(["ability_check", "saving_throw", "attack_roll"]);
export const rollModeSchema = z
  .enum(["advantage", "disadvantage", "none"])
  .describe(
    "Advantage: roll two d20 and keep the higher. Disadvantage: keep the lower. none: one d20.",
  );
export type RollMode = z.infer<typeof rollModeSchema>;

/** Physical d20 results: one die, or two with Advantage or Disadvantage. */
export const dieValuesSchema = z
  .array(z.int().min(1, "each d20 must show 1 to 20").max(20, "each d20 must show 1 to 20"))
  .max(2, "a d20 test uses at most two d20")
  .describe(
    "Physical d20 results reported by the player; the server rolls nothing. Exactly one die, or exactly two when the roll has Advantage or Disadvantage (send both; the server picks the one that counts).",
  );

export const modifierSchema = z.object({
  label: z.string().min(1, "modifier label must not be empty"),
  value: z.int(),
});

export const d20TestInputSchema = z.object({
  kind: d20KindSchema,
  modifiers: z.array(modifierSchema),
  mode: rollModeSchema,
  /** Difficulty Class; for an attack roll, the target's Armor Class. */
  dc: z.int().optional(),
  dieValues: dieValuesSchema.optional(),
  /** Lowest natural d20 that is a Critical Hit on an attack roll; 20 when omitted (Champion: 19). */
  criticalRange: z
    .int()
    .min(2, "criticalRange must be between 2 and 20")
    .max(20, "criticalRange must be between 2 and 20")
    .optional(),
  /** A natural 1 on any d20 is rolled again and the new roll must be used (Halfling Luck). */
  rerollNaturalOne: z.boolean().optional(),
});
export type D20TestInput = z.input<typeof d20TestInputSchema>;

export const d20BreakdownSchema = z.object({
  kind: d20KindSchema,
  mode: rollModeSchema,
  /** Every d20 rolled or reported. */
  rolls: z.array(z.int()),
  /** The d20 that counts. */
  die: z.int(),
  modifiers: z.array(modifierSchema),
  total: z.int(),
  dc: z.int().optional(),
  outcome: z.enum(["success", "failure"]).optional(),
  /** Natural 20 or lower critical range (hit) or natural 1 (miss); attack rolls only. */
  critical: z.enum(["hit", "miss"]).optional(),
  /** How many natural 1s were rolled again; the discarded 1s are not part of `rolls`. */
  rerolledOnes: z.int().min(1).optional(),
});
export type D20Breakdown = z.infer<typeof d20BreakdownSchema>;

/** Advantage and Disadvantage cancel each other out when both apply (SRD 5.2.1). */
export function resolveRollMode(hasAdvantage: boolean, hasDisadvantage: boolean): RollMode {
  if (hasAdvantage === hasDisadvantage) {
    return "none";
  }
  return hasAdvantage ? "advantage" : "disadvantage";
}

const diceNeeded = (mode: RollMode): number => (mode === "none" ? 1 : 2);

/**
 * The problem with reporting `count` physical d20 for a roll in `mode`, or `undefined` when the count is right.
 * `cause` names what produced the mode, e.g. `Poisoned`; `field` is the parameter the dice are sent in.
 */
export function d20DiceProblem(
  mode: RollMode,
  count: number,
  cause?: string,
  field = "die_values",
): string | undefined {
  if (count === diceNeeded(mode)) {
    return undefined;
  }
  const because = cause === undefined ? "" : ` (${cause})`;
  return mode === "none"
    ? `This roll has no Advantage or Disadvantage${because}: ask the player to roll one d20 and send it in ${field}.`
    : `This roll has ${mode === "advantage" ? "Advantage" : "Disadvantage"}${because}: ask the player to roll two d20 and send both in ${field}.`;
}

function rerollMessage(ones: readonly number[], total: number, field: string): string {
  const rule =
    "a natural 1 and this character must roll it again (Halfling Luck) and use the new roll.";
  if (total === 1) {
    return `The d20 shows ${rule} Ask the player to roll that d20 again and send the new value in ${field}.`;
  }
  const which = ones.map((index) => (index === 0 ? "first" : "second")).join(" and ");
  return `The ${which} d20 shows ${rule} Ask the player to reroll only the d20 that shows 1 and send both d20 again in ${field}, with the new value in place of the 1.`;
}

/**
 * Validates the input and resolves an ability check, saving throw or attack roll. `field` names the parameter that
 * carries physical dice in error messages.
 */
export function d20Test(
  input: unknown,
  rng: Rng,
  field = "die_values",
): Result<D20Breakdown, "invalid_input" | "reroll_required"> {
  const parsed = d20TestInputSchema.safeParse(input);
  if (!parsed.success) {
    return err(
      "invalid_input",
      `Invalid d20 test: ${zodIssuesMessage(parsed.error)}. Send { kind, modifiers: [{ label, value }], mode, dc?, dieValues? }.`,
    );
  }
  const { kind, modifiers, mode, dc, dieValues, criticalRange, rerollNaturalOne } = parsed.data;
  if (dieValues !== undefined) {
    const problem = d20DiceProblem(mode, dieValues.length, undefined, field);
    if (problem !== undefined) {
      return err("invalid_input", problem);
    }
    const ones = dieValues.flatMap((value, index) => (value === 1 ? [index] : []));
    if (rerollNaturalOne === true && ones.length > 0) {
      return err("reroll_required", rerollMessage(ones, dieValues.length, field));
    }
  }

  let rerolledOnes = 0;
  const rollD20 = (): number => {
    const first = rng.int(1, 20);
    if (rerollNaturalOne !== true || first !== 1) {
      return first;
    }
    rerolledOnes += 1;
    return rng.int(1, 20);
  };
  const rolls = dieValues ?? Array.from({ length: diceNeeded(mode) }, rollD20);
  const die = mode === "disadvantage" ? Math.min(...rolls) : Math.max(...rolls);
  const total = die + modifiers.reduce((sum, modifier) => sum + modifier.value, 0);

  const isAttack = kind === "attack_roll";
  const critical =
    isAttack && die >= (criticalRange ?? 20) ? "hit" : isAttack && die === 1 ? "miss" : undefined;
  const outcome =
    dc === undefined
      ? undefined
      : critical === undefined
        ? total >= dc
          ? "success"
          : "failure"
        : critical === "hit"
          ? "success"
          : "failure";

  return ok({
    kind,
    mode,
    rolls,
    die,
    modifiers,
    total,
    dc,
    outcome,
    critical,
    ...(rerolledOnes > 0 ? { rerolledOnes } : {}),
  });
}
