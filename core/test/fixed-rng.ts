import type { Rng } from "../src/rng.js";

/** Scripted RNG for tests: returns the given values in order and fails loudly on misuse. */
export function fixedRng(values: readonly number[]): Rng {
  let next = 0;
  return {
    int(min, max) {
      const value = values[next];
      next += 1;
      if (value === undefined) {
        throw new Error(`fixedRng exhausted after ${String(values.length)} values`);
      }
      if (value < min || value > max) {
        throw new Error(
          `fixedRng value ${String(value)} is outside ${String(min)}..${String(max)}`,
        );
      }
      return value;
    },
  };
}
