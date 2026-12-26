import { describe, expect, it } from "vitest";
import { abilityIdSchema, abilityModifier, proficiencyBonus } from "../src/index.js";

describe("abilities", () => {
  it("computes modifiers", () => {
    expect([1, 8, 9, 10, 11, 12, 15, 20, 30].map(abilityModifier)).toEqual([
      -5, -1, -1, 0, 0, 1, 2, 5, 10,
    ]);
  });

  it("computes proficiency bonus by level", () => {
    const levels = [1, 4, 5, 8, 9, 12, 13, 16, 17, 20];
    expect(levels.map(proficiencyBonus)).toEqual([2, 2, 3, 3, 4, 4, 5, 5, 6, 6]);
  });

  it("validates ability ids", () => {
    expect(abilityIdSchema.safeParse("dex").success).toBe(true);
    expect(abilityIdSchema.safeParse("luck").success).toBe(false);
  });
});
