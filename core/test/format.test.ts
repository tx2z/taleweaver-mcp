import { describe, expect, it } from "vitest";
import {
  attackText,
  d20Test,
  formatBreakdown,
  hitPointsText,
  rollDice,
  signed,
  type D20TestInput,
  type DerivedAttack,
} from "../src/index.js";
import { fixedRng } from "./fixed-rng.js";

function d20Line(input: Partial<D20TestInput>, rolls: number[]): string {
  const result = d20Test(
    { kind: "ability_check", modifiers: [], mode: "none", ...input },
    fixedRng(rolls),
  );
  if (!result.ok) {
    throw new Error(result.error.message);
  }
  return formatBreakdown(result.value);
}

function diceLine(input: { expression: string; critical?: boolean }, rolls: number[]): string {
  const result = rollDice(input, fixedRng(rolls));
  if (!result.ok) {
    throw new Error(result.error.message);
  }
  return formatBreakdown(result.value);
}

const mods = [
  { label: "DEX", value: 3 },
  { label: "proficiency", value: 2 },
  { label: "elven cloak", value: 1 },
];

describe("formatBreakdown", () => {
  it("formats a d20 check against a DC", () => {
    expect(d20Line({ modifiers: mods, dc: 13 }, [12])).toBe(
      "d20 (12) + DEX 3 + proficiency 2 + elven cloak 1 = 18 vs DC 13: success",
    );
    expect(d20Line({ modifiers: mods, dc: 20 }, [12])).toBe(
      "d20 (12) + DEX 3 + proficiency 2 + elven cloak 1 = 18 vs DC 20: failure",
    );
  });

  it("formats without a DC and with negative modifiers", () => {
    expect(d20Line({ modifiers: [{ label: "STR", value: -1 }] }, [9])).toBe("d20 (9) - STR 1 = 8");
    expect(d20Line({}, [9])).toBe("d20 (9) = 9");
  });

  it("formats advantage and disadvantage", () => {
    expect(d20Line({ mode: "advantage", modifiers: [{ label: "DEX", value: 3 }] }, [7, 12])).toBe(
      "d20 adv (7, 12 → 12) + DEX 3 = 15",
    );
    expect(d20Line({ mode: "disadvantage", dc: 10 }, [7, 12])).toBe(
      "d20 dis (7, 12 → 7) = 7 vs DC 10: failure",
    );
  });

  it("formats a physical die reported with advantage", () => {
    expect(d20Line({ mode: "advantage", dieValues: [14, 9] }, [])).toBe(
      "d20 adv (14, 9 → 14) = 14",
    );
  });

  it("formats attacks with AC, hit and miss wording and criticals", () => {
    const attack: Partial<D20TestInput> = {
      kind: "attack_roll",
      modifiers: [{ label: "STR", value: 5 }],
    };
    expect(d20Line({ ...attack, dc: 15 }, [10])).toBe("d20 (10) + STR 5 = 15 vs AC 15: hit");
    expect(d20Line({ ...attack, dc: 15 }, [9])).toBe("d20 (9) + STR 5 = 14 vs AC 15: miss");
    expect(d20Line({ ...attack, dc: 30 }, [20])).toBe(
      "d20 (20) + STR 5 = 25 vs AC 30: hit (natural 20, critical hit)",
    );
    expect(d20Line({ ...attack, dc: 2 }, [1])).toBe(
      "d20 (1) + STR 5 = 6 vs AC 2: miss (natural 1)",
    );
    expect(d20Line(attack, [20])).toBe("d20 (20) + STR 5 = 25 (natural 20, critical hit)");
  });

  it("formats a critical from a wider critical range with the natural roll", () => {
    expect(d20Line({ kind: "attack_roll", criticalRange: 19, dc: 25 }, [19])).toBe(
      "d20 (19) = 19 vs AC 25: hit (natural 19, critical hit)",
    );
  });

  it("shows rerolled natural 1s", () => {
    expect(
      d20Line({ rerollNaturalOne: true, modifiers: [{ label: "DEX", value: 2 }] }, [1, 13]),
    ).toBe("d20 (13; natural 1 rerolled) + DEX 2 = 15");
    expect(d20Line({ mode: "advantage", rerollNaturalOne: true }, [1, 4, 1, 9])).toBe(
      "d20 adv (4, 9 → 9; 2 natural 1s rerolled) = 9",
    );
  });

  it("formats dice rolls with dropped dice in brackets", () => {
    expect(diceLine({ expression: "4d6kh3+2" }, [6, 5, 3, 1])).toBe(
      "4d6kh3 (6, 5, 3, [1]) + 2 = 16",
    );
    expect(diceLine({ expression: "4d6kl3" }, [6, 5, 3, 1])).toBe("4d6kl3 ([6], 5, 3, 1) = 9");
  });

  it("formats multiple terms, signs and criticals", () => {
    expect(diceLine({ expression: "1d8+1d6-2" }, [5, 2])).toBe("1d8 (5) + 1d6 (2) - 2 = 5");
    expect(diceLine({ expression: "-1d4+5" }, [3])).toBe("-1d4 (3) + 5 = 2");
    expect(diceLine({ expression: "-2+1d4" }, [3])).toBe("-2 + 1d4 (3) = 1");
    expect(diceLine({ expression: "1d8+3", critical: true }, [4, 6])).toBe(
      "2d8 (4, 6) + 3 = 13 (critical: dice doubled)",
    );
  });
});

describe("formatBreakdown: natural d20 in free rolls", () => {
  it("flags a natural 20 and a natural 1 of a single d20 term", () => {
    expect(diceLine({ expression: "1d20+5" }, [20])).toBe(
      "1d20 (20) + 5 = 25 (natural 20: a critical hit if this is an attack roll)",
    );
    expect(diceLine({ expression: "d20-1" }, [1])).toContain(
      "(natural 1: a miss if this is an attack roll)",
    );
  });

  it("uses the kept die of kh/kl terms", () => {
    expect(diceLine({ expression: "2d20kh1+3" }, [20, 4])).toContain("natural 20");
    expect(diceLine({ expression: "2d20kl1" }, [20, 1])).toContain("natural 1");
    expect(diceLine({ expression: "2d20kh1" }, [3, 5])).not.toContain("natural");
  });

  it("flags a natural d20 in a critical or subtracted roll only when one die is kept", () => {
    expect(diceLine({ expression: "1d20+2", critical: true }, [20, 20])).not.toContain("natural");
    expect(diceLine({ expression: "-1d20" }, [20])).not.toContain("natural");
    expect(diceLine({ expression: "1d20+1d6" }, [20, 3])).toContain("natural 20");
  });

  it("does not flag other rolls", () => {
    expect(diceLine({ expression: "1d20+5" }, [12])).not.toContain("natural");
    expect(diceLine({ expression: "1d20+1d20" }, [20, 3])).not.toContain("natural");
    expect(diceLine({ expression: "2d20" }, [20, 20])).not.toContain("natural");
    expect(diceLine({ expression: "1d8" }, [8])).not.toContain("natural");
  });
});

describe("sheet text helpers", () => {
  it("signs numbers", () => {
    expect([signed(3), signed(0), signed(-1)]).toEqual(["+3", "+0", "-1"]);
  });

  it("writes hit points with temporary ones only when present", () => {
    expect(hitPointsText({ current: 5, max: 13, temp: 0 })).toBe("HP 5/13");
    expect(hitPointsText({ current: 5, max: 13, temp: 3 })).toBe("HP 5/13 (+3 temp)");
  });

  it("writes an attack, optionally under another label", () => {
    const attack = {
      name: "Greatsword",
      modifier: 5,
      damage: { dice: "2d6", modifier: 3, type: "slashing" },
    };
    const flat = { ...attack, modifier: 2, damage: { dice: "1d4", modifier: 0, type: "piercing" } };
    expect(attackText(attack as DerivedAttack)).toBe("Greatsword +5 to hit, 2d6+3 slashing");
    expect(attackText(flat as DerivedAttack, "Dagger (id dagger)")).toBe(
      "Dagger (id dagger) +2 to hit, 1d4 piercing",
    );
  });
});
