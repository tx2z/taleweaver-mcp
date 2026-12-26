import { describe, expect, it } from "vitest";
import { isDying, partyLevel } from "../../src/index.js";
import { cleric, cleric3, derived, fighter, run } from "./support.js";

describe("partyLevel", () => {
  it("is the highest level and 1 for an empty party", () => {
    expect(partyLevel([])).toBe(1);
    expect(partyLevel([{ level: 1 }, { level: 3 }, { level: 2 }])).toBe(3);
    expect(partyLevel([cleric, cleric3])).toBe(3);
  });
});

describe("isDying", () => {
  it("is true only at 0 HP, not stable and not dead", () => {
    expect(isDying(derived(fighter))).toBe(false);
    const down = run(fighter, [{ type: "damage", amount: 14 }]).sheet;
    expect(isDying(derived(down))).toBe(true);
    expect(isDying(derived(run(down, [{ type: "stabilize" }]).sheet))).toBe(false);
    const dead = run(fighter, [{ type: "damage", amount: 100 }]).sheet;
    expect(dead.hp.current).toBe(0);
    expect(isDying(derived(dead))).toBe(false);
  });
});
