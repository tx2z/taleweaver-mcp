import { describe, expect, it } from "vitest";
import { parseDiceExpression, rollDice } from "../src/index.js";
import { fixedRng } from "./fixed-rng.js";

function errorOf(expression: string): { code: string; message: string } {
  const result = parseDiceExpression(expression);
  if (result.ok) {
    throw new Error(`expected "${expression}" to fail`);
  }
  return result.error;
}

describe("parseDiceExpression", () => {
  it("parses dice, keep modifiers and constants", () => {
    expect(parseDiceExpression("1d8+1d6+3")).toEqual({
      ok: true,
      value: [
        { kind: "dice", sign: 1, count: 1, sides: 8 },
        { kind: "dice", sign: 1, count: 1, sides: 6 },
        { kind: "constant", value: 3 },
      ],
    });
    expect(parseDiceExpression("4d6kh3")).toEqual({
      ok: true,
      value: [{ kind: "dice", sign: 1, count: 4, sides: 6, keep: { mode: "highest", count: 3 } }],
    });
    expect(parseDiceExpression("2d20kl1-1")).toEqual({
      ok: true,
      value: [
        { kind: "dice", sign: 1, count: 2, sides: 20, keep: { mode: "lowest", count: 1 } },
        { kind: "constant", value: -1 },
      ],
    });
  });

  it("defaults the count to 1, ignores case and whitespace, and accepts signed dice", () => {
    expect(parseDiceExpression(" D20 ")).toEqual({
      ok: true,
      value: [{ kind: "dice", sign: 1, count: 1, sides: 20 }],
    });
    expect(parseDiceExpression("-1d4 + 5")).toEqual({
      ok: true,
      value: [
        { kind: "dice", sign: -1, count: 1, sides: 4 },
        { kind: "constant", value: 5 },
      ],
    });
  });

  it("accepts the limits", () => {
    expect(parseDiceExpression("100d1000").ok).toBe(true);
    expect(parseDiceExpression("1d2").ok).toBe(true);
  });

  it("rejects empty and unreadable expressions", () => {
    expect(errorOf("").code).toBe("invalid_expression");
    expect(errorOf("   ").message).toContain("empty");
    expect(errorOf("hello").code).toBe("invalid_expression");
    expect(errorOf("2d6+").message).toContain('Cannot read "+"');
    expect(errorOf("2 d6").code).toBe("invalid_expression");
    expect(errorOf("d").code).toBe("invalid_expression");
    expect(errorOf("1d6kh").code).toBe("invalid_expression");
    expect(errorOf("1d6 * 2").code).toBe("invalid_expression");
  });

  it("rejects terms without a joining sign", () => {
    expect(errorOf("2d6 3").message).toContain("joined with + or -");
    expect(errorOf("1d4 1d6").code).toBe("invalid_expression");
  });

  it("rejects out-of-range terms with an actionable message", () => {
    expect(errorOf("0d6")).toMatchObject({ code: "invalid_term" });
    expect(errorOf("101d6").message).toContain("at most 100");
    expect(errorOf("1d1").message).toContain("at least 2 sides");
    expect(errorOf("1d1001").message).toContain("at most 1000 sides");
    expect(errorOf("1d6+10001").message).toContain("between -10000 and 10000");
    expect(errorOf("3d6kh0").message).toContain("keep count must be at least 1");
    expect(errorOf("3d6kh4").message).toContain("keep count cannot exceed");
  });
});

describe("rollDice", () => {
  it("rolls and sums several terms", () => {
    const result = rollDice({ expression: "1d8+1d6+3" }, fixedRng([5, 2]));
    expect(result).toEqual({
      ok: true,
      value: {
        kind: "dice",
        expression: "1d8+1d6+3",
        critical: false,
        total: 10,
        terms: [
          {
            kind: "dice",
            sign: 1,
            count: 1,
            sides: 8,
            rolls: [{ value: 5, kept: true }],
            subtotal: 5,
          },
          {
            kind: "dice",
            sign: 1,
            count: 1,
            sides: 6,
            rolls: [{ value: 2, kept: true }],
            subtotal: 2,
          },
          { kind: "constant", value: 3 },
        ],
      },
    });
  });

  it("keeps the highest dice", () => {
    const result = rollDice({ expression: "4d6kh3" }, fixedRng([6, 1, 5, 3]));
    expect(result.ok && result.value.total).toBe(14);
    expect(result.ok && result.value.terms[0]).toMatchObject({
      rolls: [
        { value: 6, kept: true },
        { value: 1, kept: false },
        { value: 5, kept: true },
        { value: 3, kept: true },
      ],
    });
  });

  it("keeps the lowest dice and breaks ties by position", () => {
    const result = rollDice({ expression: "3d6kl2" }, fixedRng([4, 2, 2]));
    expect(result.ok && result.value.total).toBe(4);
    expect(result.ok && result.value.terms[0]).toMatchObject({
      rolls: [
        { value: 4, kept: false },
        { value: 2, kept: true },
        { value: 2, kept: true },
      ],
    });
  });

  it("subtracts negative terms", () => {
    const result = rollDice({ expression: "2d20kl1-1" }, fixedRng([14, 9]));
    expect(result.ok && result.value.total).toBe(8);
    const negative = rollDice({ expression: "10-1d4" }, fixedRng([3]));
    expect(negative.ok && negative.value.total).toBe(7);
  });

  it("doubles dice but not constants on a critical", () => {
    const result = rollDice({ expression: "1d8+3", critical: true }, fixedRng([4, 6]));
    expect(result.ok && result.value.total).toBe(13);
    expect(result.ok && result.value.critical).toBe(true);
    expect(result.ok && result.value.terms[0]).toMatchObject({ count: 2 });
  });

  it("rejects a critical combined with a keep term", () => {
    const result = rollDice({ expression: "2d6kh1", critical: true }, fixedRng([1, 6, 2, 5]));
    expect(result).toMatchObject({ ok: false, error: { code: "invalid_input" } });
  });

  it("keeps exactly the requested count when dice tie at the keep boundary", () => {
    const lowest = rollDice({ expression: "3d6kl1" }, fixedRng([2, 2, 4]));
    expect(lowest.ok && lowest.value.total).toBe(2);
    const highest = rollDice({ expression: "3d6kh2" }, fixedRng([5, 5, 1]));
    expect(highest.ok && highest.value.total).toBe(10);
    const dropped = rollDice({ expression: "3d6kh1" }, fixedRng([5, 5, 1]));
    expect(dropped.ok && dropped.value.total).toBe(5);
  });

  it("returns parse errors", () => {
    const result = rollDice({ expression: "banana" }, fixedRng([]));
    expect(result).toMatchObject({ ok: false, error: { code: "invalid_expression" } });
  });

  it("rejects malformed input", () => {
    for (const input of [undefined, {}, { expression: 5 }, { expression: "d6", critical: "yes" }]) {
      expect(rollDice(input, fixedRng([]))).toMatchObject({
        ok: false,
        error: { code: "invalid_input" },
      });
    }
    const tooLong = rollDice({ expression: "1+".repeat(101) }, fixedRng([]));
    expect(tooLong).toMatchObject({ ok: false, error: { code: "invalid_input" } });
  });
});

describe("rollDice with physical dice", () => {
  const roll = (input: unknown) => rollDice(input, fixedRng([]));
  const message = (input: unknown): string => {
    const result = roll(input);
    if (result.ok) {
      throw new Error("expected an error");
    }
    return result.error.message;
  };

  it("uses the dice in expression order without the RNG", () => {
    const result = roll({ expression: "1d8+2d6+3", dieValues: [5, 2, 6] });
    expect(result).toMatchObject({ ok: true, value: { total: 5 + 2 + 6 + 3 } });
    expect(result.ok && result.value.terms[1]).toMatchObject({
      rolls: [{ value: 2 }, { value: 6 }],
    });
  });

  it("keeps every die of a keep term and marks the dropped ones", () => {
    const result = roll({ expression: "4d6kh3", dieValues: [6, 1, 5, 4] });
    expect(result.ok && result.value.total).toBe(15);
    expect(result.ok && result.value.terms[0]).toMatchObject({
      rolls: [
        { value: 6, kept: true },
        { value: 1, kept: false },
        { value: 5, kept: true },
        { value: 4, kept: true },
      ],
    });
  });

  it("needs twice the dice for a critical hit", () => {
    expect(roll({ expression: "1d8+3", critical: true, dieValues: [4, 6] })).toMatchObject({
      ok: true,
      value: { total: 13, critical: true },
    });
    expect(message({ expression: "1d8+3", critical: true, dieValues: [4] })).toContain(
      "exactly 2 dice in die_values (2d8",
    );
  });

  it("says how many dice of which size are expected", () => {
    expect(message({ expression: "2d6+1d8", dieValues: [1, 2] })).toBe(
      "This roll needs exactly 3 dice in die_values (2d6 + 1d8, in that order), got 2.",
    );
    expect(message({ expression: "2d6+1d8", dieValues: [1, 2, 9] })).toContain(
      "Die 3 is a d8 but shows 9",
    );
    expect(message({ expression: "2d6", dieValues: [1, 7] })).toContain(
      "Die 2 is a d6 but shows 7",
    );
  });

  it("rejects dice for an expression without dice", () => {
    expect(message({ expression: "5", dieValues: [3] })).toContain("no dice");
    expect(roll({ expression: "5", dieValues: [] })).toMatchObject({
      ok: true,
      value: { total: 5 },
    });
  });
});
