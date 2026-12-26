import type { DerivedAttack } from "./character/derived.js";
import type { D20Breakdown } from "./d20.js";
import type { DiceBreakdown, DiceTermResult } from "./dice.js";

export type Breakdown = DiceBreakdown | D20Breakdown;

function formatDiceTerm(term: DiceTermResult, isFirst: boolean): string {
  const sign = term.kind === "dice" ? term.sign : term.value < 0 ? -1 : 1;
  const magnitude = term.kind === "dice" ? undefined : Math.abs(term.value);
  const joiner = isFirst ? (sign < 0 ? "-" : "") : sign < 0 ? " - " : " + ";
  if (term.kind === "constant") {
    return `${joiner}${String(magnitude)}`;
  }
  const keep =
    term.keep === undefined
      ? ""
      : `${term.keep.mode === "highest" ? "kh" : "kl"}${String(term.keep.count)}`;
  const rolls = term.rolls
    .map((roll) => (roll.kept ? String(roll.value) : `[${String(roll.value)}]`))
    .join(", ");
  return `${joiner}${String(term.count)}d${String(term.sides)}${keep} (${rolls})`;
}

/** Flags a natural 20 or 1 when the expression holds exactly one added d20 term that keeps a single die. */
function naturalD20Note(breakdown: DiceBreakdown): string {
  const d20Terms = breakdown.terms.filter((term) => term.kind === "dice" && term.sides === 20);
  const term = d20Terms.length === 1 ? d20Terms[0] : undefined;
  if (term?.kind !== "dice" || term.sign < 0) return "";
  const kept = term.rolls.filter((roll) => roll.kept);
  const natural = kept.length === 1 ? kept[0]?.value : undefined;
  if (natural === 20) return " (natural 20: a critical hit if this is an attack roll)";
  return natural === 1 ? " (natural 1: a miss if this is an attack roll)" : "";
}

function formatDice(breakdown: DiceBreakdown): string {
  const terms = breakdown.terms.map((term, index) => formatDiceTerm(term, index === 0)).join("");
  const suffix = breakdown.critical ? " (critical: dice doubled)" : "";
  return `${terms} = ${String(breakdown.total)}${suffix}${naturalD20Note(breakdown)}`;
}

function formatD20(breakdown: D20Breakdown): string {
  const modeLabel = { none: "", advantage: " adv", disadvantage: " dis" }[breakdown.mode];
  const dice =
    breakdown.rolls.length > 1
      ? `${breakdown.rolls.join(", ")} → ${String(breakdown.die)}`
      : String(breakdown.die);
  const rerolled = breakdown.rerolledOnes;
  const rolls =
    rerolled === undefined
      ? dice
      : `${dice}; ${rerolled > 1 ? `${String(rerolled)} natural 1s` : "natural 1"} rerolled`;
  const modifiers = breakdown.modifiers
    .map(
      (modifier) =>
        ` ${modifier.value < 0 ? "-" : "+"} ${modifier.label} ${String(Math.abs(modifier.value))}`,
    )
    .join("");
  const isAttack = breakdown.kind === "attack_roll";

  let line = `d20${modeLabel} (${rolls})${modifiers} = ${String(breakdown.total)}`;
  if (breakdown.dc !== undefined) {
    line += ` vs ${isAttack ? "AC" : "DC"} ${String(breakdown.dc)}`;
  }
  if (breakdown.outcome !== undefined) {
    const word = isAttack ? (breakdown.outcome === "success" ? "hit" : "miss") : breakdown.outcome;
    line += `: ${word}`;
  }
  if (breakdown.critical !== undefined) {
    line +=
      breakdown.critical === "hit"
        ? ` (natural ${String(breakdown.die)}, critical hit)`
        : " (natural 1)";
  }
  return line;
}

/** One short English line that can be read aloud, e.g. `d20 (12) + DEX 3 = 15 vs DC 13: success`. */
export function formatBreakdown(breakdown: Breakdown): string {
  return breakdown.kind === "dice" ? formatDice(breakdown) : formatD20(breakdown);
}

/** A number with an explicit sign, e.g. `+3` or `-1`. */
export const signed = (value: number): string => (value >= 0 ? `+${String(value)}` : String(value));

/** Hit points as `HP 5/13`, with `(+3 temp)` when there are temporary Hit Points. */
export function hitPointsText({
  current,
  max,
  temp,
}: {
  current: number;
  max: number;
  temp: number;
}): string {
  return `HP ${String(current)}/${String(max)}${temp > 0 ? ` (+${String(temp)} temp)` : ""}`;
}

/** An attack as `Greatsword +5 to hit, 2d6+3 slashing`; `label` replaces the weapon name. */
export function attackText(attack: DerivedAttack, label: string = attack.name): string {
  const { dice, modifier, type } = attack.damage;
  return `${label} ${signed(attack.modifier)} to hit, ${dice}${modifier === 0 ? "" : signed(modifier)} ${type}`;
}
