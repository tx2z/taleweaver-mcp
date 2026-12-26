import type { DerivedSheet } from "./derived.js";
import { isDead } from "./change-support.js";

/** The party's level, which picks the rules that apply: the highest character level, or 1 for an empty party. */
export function partyLevel(party: readonly { level: number }[]): number {
  return Math.max(1, ...party.map((member) => member.level));
}

/** True when the character is at 0 Hit Points and must make death saving throws: not stable and not dead. */
export function isDying(derived: DerivedSheet): boolean {
  return derived.hitPoints.current === 0 && !derived.deathSaves.stable && !isDead(derived);
}
