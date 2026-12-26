import { describe, expect, it } from "vitest";
import { d20Test, resolveRollMode, type D20Breakdown, type D20TestInput } from "../src/index.js";
import { fixedRng } from "./fixed-rng.js";

const modifiers = [
  { label: "DEX", value: 3 },
  { label: "proficiency", value: 2 },
];

function run(input: Partial<D20TestInput>, rolls: number[]): D20Breakdown {
  const result = d20Test(
    { kind: "ability_check", modifiers, mode: "none", ...input },
    fixedRng(rolls),
  );
  if (!result.ok) {
    throw new Error(result.error.message);
  }
  return result.value;
}

describe("d20Test", () => {
  it("rolls one die and adds modifiers", () => {
    const breakdown = run({ dc: 13 }, [12]);
    expect(breakdown).toMatchObject({
      rolls: [12],
      die: 12,
      total: 17,
      dc: 13,
      outcome: "success",
    });
    expect(breakdown.critical).toBeUndefined();
  });

  it("has no outcome without a DC", () => {
    expect(run({}, [12]).outcome).toBeUndefined();
  });

  it("meets the DC counts as success and one below fails", () => {
    expect(run({ dc: 17 }, [12]).outcome).toBe("success");
    expect(run({ dc: 18 }, [12]).outcome).toBe("failure");
  });

  it("takes the higher of two dice with advantage and the lower with disadvantage", () => {
    expect(run({ mode: "advantage" }, [7, 12])).toMatchObject({
      rolls: [7, 12],
      die: 12,
      total: 17,
    });
    expect(run({ mode: "disadvantage" }, [7, 12])).toMatchObject({
      rolls: [7, 12],
      die: 7,
      total: 12,
    });
    expect(run({ mode: "advantage" }, [12, 7])).toMatchObject({
      rolls: [12, 7],
      die: 12,
      total: 17,
    });
    expect(run({ mode: "disadvantage" }, [12, 7])).toMatchObject({
      rolls: [12, 7],
      die: 7,
      total: 12,
    });
    expect(run({ mode: "advantage" }, [20, 1])).toMatchObject({ die: 20 });
    expect(run({ mode: "disadvantage" }, [20, 1])).toMatchObject({ die: 1 });
  });

  it("handles negative modifiers", () => {
    expect(run({ modifiers: [{ label: "STR", value: -2 }] }, [10]).total).toBe(8);
  });

  it("does not use the RNG when a physical die is given", () => {
    const result = d20Test(
      { kind: "saving_throw", modifiers, mode: "advantage", dieValues: [15, 9], dc: 20 },
      fixedRng([]),
    );
    expect(result).toMatchObject({
      ok: true,
      value: { rolls: [15, 9], die: 15, total: 20, outcome: "success" },
    });
  });

  it("never applies natural 20 or 1 to checks and saves", () => {
    expect(run({ kind: "ability_check", dc: 30 }, [20])).toMatchObject({ outcome: "failure" });
    expect(run({ kind: "saving_throw", dc: 5 }, [1]).outcome).toBe("success");
    expect(run({ kind: "saving_throw", dc: 5 }, [20]).critical).toBeUndefined();
  });

  it("auto-hits on a natural 20 and auto-misses on a natural 1 for attacks", () => {
    expect(run({ kind: "attack_roll", modifiers: [], dc: 30 }, [20])).toMatchObject({
      outcome: "success",
      critical: "hit",
    });
    expect(run({ kind: "attack_roll", dc: 2 }, [1])).toMatchObject({
      outcome: "failure",
      critical: "miss",
    });
  });

  it("reports attack criticals without a DC and compares normally otherwise", () => {
    const natural20 = run({ kind: "attack_roll" }, [20]);
    expect(natural20.critical).toBe("hit");
    expect(natural20.outcome).toBeUndefined();
    expect(run({ kind: "attack_roll", dc: 15 }, [10])).toMatchObject({ outcome: "success" });
    expect(run({ kind: "attack_roll", dc: 16 }, [10])).toMatchObject({ outcome: "failure" });
  });

  it("uses the kept die for attack criticals with advantage", () => {
    expect(run({ kind: "attack_roll", mode: "advantage" }, [1, 20]).critical).toBe("hit");
    expect(run({ kind: "attack_roll", mode: "disadvantage" }, [1, 20]).critical).toBe("miss");
  });

  it("scores a critical hit from the critical range on attack rolls only", () => {
    expect(run({ kind: "attack_roll", criticalRange: 19, dc: 30 }, [19])).toMatchObject({
      critical: "hit",
      outcome: "success",
    });
    expect(run({ kind: "attack_roll", criticalRange: 19 }, [18]).critical).toBeUndefined();
    expect(run({ kind: "attack_roll" }, [19]).critical).toBeUndefined();
    expect(run({ kind: "ability_check", criticalRange: 19 }, [19]).critical).toBeUndefined();
    expect(run({ kind: "attack_roll", criticalRange: 2 }, [1]).critical).toBe("miss");
    expect(
      d20Test({ kind: "attack_roll", modifiers: [], mode: "none", criticalRange: 1 }, fixedRng([]))
        .ok,
    ).toBe(false);
  });

  it("rolls a natural 1 again with rerollNaturalOne and uses the new roll", () => {
    const rerolled = run({ rerollNaturalOne: true }, [1, 14]);
    expect(rerolled).toMatchObject({ rolls: [14], die: 14, total: 19, rerolledOnes: 1 });
    expect(run({ rerollNaturalOne: true }, [1, 1])).toMatchObject({ die: 1, rerolledOnes: 1 });
    expect(run({ rerollNaturalOne: true }, [9]).rerolledOnes).toBeUndefined();
    expect(run({}, [1]).rerolledOnes).toBeUndefined();
    expect(run({ kind: "attack_roll", rerollNaturalOne: true }, [1, 20]).critical).toBe("hit");
  });

  it("rerolls each natural 1 with advantage", () => {
    expect(run({ mode: "advantage", rerollNaturalOne: true }, [1, 5, 1, 8])).toMatchObject({
      rolls: [5, 8],
      die: 8,
      rerolledOnes: 2,
    });
    expect(run({ mode: "disadvantage", rerollNaturalOne: true }, [1, 12, 10])).toMatchObject({
      rolls: [12, 10],
      die: 10,
      rerolledOnes: 1,
    });
  });

  it("asks the caller to roll again when a physical die shows a natural 1", () => {
    const input = {
      kind: "saving_throw",
      modifiers,
      mode: "none",
      dieValues: [1],
      rerollNaturalOne: true,
    };
    const result = d20Test(input, fixedRng([]));
    expect(!result.ok && result.error.code).toBe("reroll_required");
    expect(!result.ok && result.error.message).toContain("send the new value in die_values");
    expect(d20Test({ ...input, rerollNaturalOne: false }, fixedRng([])).ok).toBe(true);
    expect(d20Test({ ...input, dieValues: [2] }, fixedRng([])).ok).toBe(true);
  });

  it("names the die to reroll when one of two physical dice shows a natural 1", () => {
    const input = { kind: "saving_throw", modifiers, mode: "disadvantage", rerollNaturalOne: true };
    const first = d20Test({ ...input, dieValues: [1, 14] }, fixedRng([]));
    expect(!first.ok && first.error.code).toBe("reroll_required");
    expect(!first.ok && first.error.message).toContain("The first d20 shows a natural 1");
    const second = d20Test({ ...input, mode: "advantage", dieValues: [12, 1] }, fixedRng([]));
    expect(!second.ok && second.error.message).toContain("The second d20");
    const both = d20Test({ ...input, dieValues: [1, 1] }, fixedRng([]));
    expect(!both.ok && both.error.message).toContain("first and second");
    expect(d20Test({ ...input, dieValues: [3, 14] }, fixedRng([])).ok).toBe(true);
  });

  it("names the parameter that carries the dice in the reroll message", () => {
    const input = {
      kind: "saving_throw",
      modifiers,
      mode: "none",
      dieValues: [1],
      rerollNaturalOne: true,
    };
    const result = d20Test(input, fixedRng([]), "dieValues");
    expect(!result.ok && result.error.message).toContain("in dieValues");
  });

  it("needs exactly one physical die, or two with advantage or disadvantage", () => {
    const base = { kind: "ability_check", modifiers };
    const one = d20Test({ ...base, mode: "none", dieValues: [4, 5] }, fixedRng([]));
    expect(!one.ok && one.error.message).toContain("roll one d20");
    const two = d20Test({ ...base, mode: "disadvantage", dieValues: [4] }, fixedRng([]));
    expect(!two.ok && two.error.message).toBe(
      "This roll has Disadvantage: ask the player to roll two d20 and send both in die_values.",
    );
    const empty = d20Test({ ...base, mode: "advantage", dieValues: [] }, fixedRng([]));
    expect(!empty.ok && empty.error.message).toContain("roll two d20");
    expect(run({ mode: "disadvantage", dieValues: [18, 6] }, [])).toMatchObject({
      rolls: [18, 6],
      die: 6,
    });
  });

  it("rejects invalid input with an actionable message", () => {
    const bad: unknown[] = [
      undefined,
      { kind: "skill", modifiers: [], mode: "none" },
      { kind: "ability_check", modifiers: [{ label: "", value: 1 }], mode: "none" },
      { kind: "ability_check", modifiers: [], mode: "both" },
      { kind: "ability_check", modifiers: [], mode: "none", dieValues: [21] },
      { kind: "ability_check", modifiers: [], mode: "none", dieValues: [0] },
      { kind: "ability_check", modifiers: [], mode: "advantage", dieValues: [1, 2, 3] },
      { kind: "ability_check", modifiers: [], mode: "none", dc: 1.5 },
    ];
    for (const input of bad) {
      const result = d20Test(input, fixedRng([]));
      expect(result).toMatchObject({ ok: false, error: { code: "invalid_input" } });
    }
    const dieError = d20Test(
      { kind: "ability_check", modifiers: [], mode: "none", dieValues: [21] },
      fixedRng([]),
    );
    expect(!dieError.ok && dieError.error.message).toContain("each d20 must show 1 to 20");
  });
});

describe("resolveRollMode", () => {
  it("cancels advantage and disadvantage", () => {
    expect(resolveRollMode(true, true)).toBe("none");
    expect(resolveRollMode(false, false)).toBe("none");
    expect(resolveRollMode(true, false)).toBe("advantage");
    expect(resolveRollMode(false, true)).toBe("disadvantage");
  });
});
