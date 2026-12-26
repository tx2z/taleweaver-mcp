import type { AbilityId } from "../abilities.js";
import type { ConditionId, SkillId } from "../srd/index.js";
import type { RollEffect, TestKind } from "./derived.js";

/** What a d20 test is, for matching it against the sources of Advantage and Disadvantage. */
export interface RollContext {
  kind: TestKind;
  ability: AbilityId;
  skill?: SkillId;
  /** Condition the saving throw is made against. */
  against?: ConditionId;
}

/** Sources that apply to the test, split by the mode they grant. */
export function matchingRollEffects(
  effects: readonly RollEffect[],
  context: RollContext,
): { advantage: string[]; disadvantage: string[] } {
  const applies = (effect: RollEffect): boolean =>
    effect.tests.includes(context.kind) &&
    (effect.abilities === undefined || effect.abilities.includes(context.ability)) &&
    (effect.skill === undefined || effect.skill === context.skill) &&
    (effect.against === undefined || effect.against === context.against);
  const matching = effects.filter(applies);
  const sources = (mode: RollEffect["mode"]): string[] =>
    matching.filter((effect) => effect.mode === mode).map((effect) => effect.source);
  return { advantage: sources("advantage"), disadvantage: sources("disadvantage") };
}
