import type { D20Breakdown } from "./d20.js"
import type { DiceBreakdown, DiceTermResult } from "./dice.js"

export type Breakdown = DiceBreakdown | D20Breakdown

function formatDiceTerm(term: DiceTermResult, isFirst: boolean): string {
  const sign = term.kind === "dice" ? term.sign : term.value < 0 ? -1 : 1
  const magnitude = term.kind === "dice" ? undefined : Math.abs(term.value)
  const joiner = isFirst ? (sign < 0 ? "-" : "") : sign < 0 ? " - " : " + "
  if (term.kind === "constant") {
    return `${joiner}${String(magnitude)}`
  }
  const keep = term.keep === undefined ? "" : `${term.keep.mode === "highest" ? "kh" : "kl"}${String(term.keep.count)}`
  const rolls = term.rolls.map((roll) => (roll.kept ? String(roll.value) : `[${String(roll.value)}]`)).join(", ")
  return `${joiner}${String(term.count)}d${String(term.sides)}${keep} (${rolls})`
}

function formatDice(breakdown: DiceBreakdown): string {
  const terms = breakdown.terms.map((term, index) => formatDiceTerm(term, index === 0)).join("")
  const suffix = breakdown.critical ? " (critical: dice doubled)" : ""
  return `${terms} = ${String(breakdown.total)}${suffix}`
}

function formatD20(breakdown: D20Breakdown): string {
  const modeLabel = { none: "", advantage: " adv", disadvantage: " dis" }[breakdown.mode]
  const dice =
    breakdown.rolls.length > 1 ? `${breakdown.rolls.join(", ")} → ${String(breakdown.die)}` : String(breakdown.die)
  const rerolled = breakdown.rerolledOnes
  const rolls =
    rerolled === undefined ? dice : `${dice}; ${rerolled > 1 ? `${String(rerolled)} natural 1s` : "natural 1"} rerolled`
  const modifiers = breakdown.modifiers
    .map((modifier) => ` ${modifier.value < 0 ? "-" : "+"} ${modifier.label} ${String(Math.abs(modifier.value))}`)
    .join("")
  const isAttack = breakdown.kind === "attack_roll"

  let line = `d20${modeLabel} (${rolls})${modifiers} = ${String(breakdown.total)}`
  if (breakdown.dc !== undefined) {
    line += ` vs ${isAttack ? "AC" : "DC"} ${String(breakdown.dc)}`
  }
  if (breakdown.outcome !== undefined) {
    const word = isAttack ? (breakdown.outcome === "success" ? "hit" : "miss") : breakdown.outcome
    line += `: ${word}`
  }
  if (breakdown.critical !== undefined) {
    line += breakdown.critical === "hit" ? ` (natural ${String(breakdown.die)}, critical hit)` : " (natural 1)"
  }
  return line
}

/** One short English line that can be read aloud, e.g. `d20 (12) + DEX 3 = 15 vs DC 13: success`. */
export function formatBreakdown(breakdown: Breakdown): string {
  return breakdown.kind === "dice" ? formatDice(breakdown) : formatD20(breakdown)
}
