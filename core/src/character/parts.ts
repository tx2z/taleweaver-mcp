import type { AbilityId } from "../abilities.js";
import type { ModifierPart } from "./derived.js";

export function sumParts(parts: readonly ModifierPart[]): number {
  return parts.reduce((sum, part) => sum + part.value, 0);
}

export function abilityPart(
  id: AbilityId,
  modifiers: Readonly<Record<AbilityId, number>>,
): ModifierPart {
  return { label: id.toUpperCase(), value: modifiers[id] };
}

export function proficiencyPart(proficiency: number): ModifierPart {
  return { label: "proficiency", value: proficiency };
}

/** Appends the Exhaustion penalty (2 per level) that reduces every d20 Test. */
export function withExhaustion(parts: readonly ModifierPart[], exhaustion: number): ModifierPart[] {
  return exhaustion > 0 ? [...parts, { label: "exhaustion", value: -2 * exhaustion }] : [...parts];
}

/** The parts of a d20 Test with the Exhaustion penalty, and their total. */
export function breakdown(
  parts: readonly ModifierPart[],
  exhaustion: number,
): { modifier: number; parts: ModifierPart[] } {
  const all = withExhaustion(parts, exhaustion);
  return { modifier: sumParts(all), parts: all };
}
