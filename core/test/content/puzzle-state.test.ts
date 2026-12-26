import { describe, expect, it } from "vitest";
import {
  MAX_ATTEMPTS_PER_MINUTE,
  applyPuzzleAttempt,
  getPuzzle,
  initialPuzzleState,
  loadPack,
  loadRules,
  puzzleStateSchema,
  revealHint,
  type PuzzleDoc,
  type PuzzleState,
} from "../../src/content/index.js";
import { packFile, puzzleFile, rule } from "./fixtures.js";

const rules = loadRules([rule("basics", "d20-tests")]);
const pack = rules.ok ? loadPack("t", [packFile(), puzzleFile()], rules.value) : undefined;
const found = pack?.ok === true ? getPuzzle(pack.value, "echo") : undefined;
if (found === undefined) {
  throw new Error("echo puzzle missing");
}
const puzzle: PuzzleDoc = found;

const at = (second: number): string =>
  new Date(Date.UTC(2026, 11, 13, 10, 0, second)).toISOString();

function attempt(state: PuzzleState, answer: string, second: number) {
  const result = applyPuzzleAttempt(state, puzzle, answer, at(second));
  if (!result.ok) {
    throw new Error(result.error.message);
  }
  return result.value;
}

describe("puzzleStateSchema", () => {
  it("fills the attempt times for states stored without them", () => {
    expect(puzzleStateSchema.parse({ solved: false, hintsRevealed: 0, attempts: 0 })).toEqual(
      initialPuzzleState,
    );
  });
});

describe("applyPuzzleAttempt", () => {
  it("counts a wrong answer and keeps the puzzle unsolved", () => {
    const { state, attempt: outcome } = attempt(initialPuzzleState, "shadow", 0);
    expect(outcome).toEqual({ kind: "incorrect" });
    expect(state).toEqual({
      solved: false,
      hintsRevealed: 0,
      attempts: 1,
      recentAttempts: [at(0)],
    });
  });

  it("solves on a correct answer and returns the resolution", () => {
    const { state, attempt: outcome } = attempt(initialPuzzleState, "An echo!", 0);
    expect(outcome).toEqual({ kind: "correct", resolution: "The echo fades." });
    expect(state.solved).toBe(true);
  });

  it("never resets a solved puzzle: any answer reports the resolution and changes nothing", () => {
    const solved = attempt(initialPuzzleState, "echo", 0).state;
    const again = attempt(solved, "shadow", 1);
    expect(again.attempt).toEqual({ kind: "already_solved", resolution: "The echo fades." });
    expect(again.state).toBe(solved);
  });

  it("allows three answers per rolling minute and refuses the fourth without counting it", () => {
    let state = initialPuzzleState;
    for (let index = 0; index < MAX_ATTEMPTS_PER_MINUTE; index += 1) {
      state = attempt(state, "no", index * 10).state;
    }
    const refused = applyPuzzleAttempt(state, puzzle, "echo", at(30));
    expect(refused).toMatchObject({ ok: false, error: { code: "too_many_attempts" } });
    expect(!refused.ok && refused.error.message).toContain("accepted in 30 seconds");
    expect(state.attempts).toBe(3);
  });

  it("accepts answers again once the oldest attempt leaves the minute", () => {
    let state = initialPuzzleState;
    for (const second of [0, 10, 20]) {
      state = attempt(state, "no", second).state;
    }
    const later = attempt(state, "no", 60);
    expect(later.state.attempts).toBe(4);
    expect(later.state.recentAttempts).toEqual([at(10), at(20), at(60)]);
  });
});

describe("revealHint", () => {
  it("reveals a hint without a requirement and counts it", () => {
    const { state, hint } = revealHint(initialPuzzleState, puzzle);
    expect(hint).toEqual({
      kind: "revealed",
      number: 1,
      total: 2,
      text: "Think of caves.",
      newlyRevealed: true,
    });
    expect(state.hintsRevealed).toBe(1);
  });

  it("asks for the check, withholds on a failure and reveals on a success", () => {
    const first = revealHint(initialPuzzleState, puzzle).state;
    const needs = revealHint(first, puzzle);
    expect(needs.hint).toEqual({
      kind: "needs_check",
      number: 2,
      total: 2,
      requires: { kind: "skill", name: "investigation", dc: 12 },
    });
    expect(needs.state).toBe(first);
    const withheld = revealHint(first, puzzle, { checkSucceeded: false });
    expect(withheld).toEqual({ state: first, hint: { kind: "withheld", number: 2, total: 2 } });
    const revealed = revealHint(first, puzzle, { checkSucceeded: true });
    expect(revealed.hint).toMatchObject({
      kind: "revealed",
      number: 2,
      text: "It repeats.",
      newlyRevealed: true,
    });
    expect(revealed.state.hintsRevealed).toBe(2);
  });

  it("returns a hint revealed in the meantime instead of failing or counting it twice", () => {
    const advanced: PuzzleState = { ...initialPuzzleState, hintsRevealed: 2 };
    const result = revealHint(advanced, puzzle, { checkSucceeded: true, expectedNumber: 2 });
    expect(result.hint).toMatchObject({
      kind: "revealed",
      number: 2,
      text: "It repeats.",
      newlyRevealed: false,
    });
    expect(result.state).toBe(advanced);
    const plain = revealHint({ ...initialPuzzleState, hintsRevealed: 1 }, puzzle, {
      expectedNumber: 1,
    });
    expect(plain.hint).toMatchObject({ kind: "revealed", number: 1, newlyRevealed: false });
  });

  it("reports a solved puzzle and the end of the ladder", () => {
    expect(revealHint({ ...initialPuzzleState, solved: true }, puzzle).hint).toEqual({
      kind: "solved",
    });
    expect(revealHint({ ...initialPuzzleState, hintsRevealed: 2 }, puzzle).hint).toEqual({
      kind: "none",
    });
  });
});
