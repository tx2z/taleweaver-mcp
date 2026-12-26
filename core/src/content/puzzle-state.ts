import { z } from "zod";
import { err, ok, type Result } from "../result.js";
import { checkPuzzleAnswer, nextHint, puzzleResolution } from "./puzzle.js";
import type { CheckRequirement, PuzzleDoc } from "./schema.js";

/** Most answers a puzzle accepts per rolling minute. */
export const MAX_ATTEMPTS_PER_MINUTE = 3;
const ATTEMPT_WINDOW_MS = 60_000;

/** What the campaign remembers about one puzzle. */
export const puzzleStateSchema = z.object({
  solved: z.boolean(),
  hintsRevealed: z.int().min(0),
  attempts: z.int().min(0),
  /** Times of the latest attempts (at most the rate limit), used to enforce it. */
  recentAttempts: z.array(z.iso.datetime()).max(MAX_ATTEMPTS_PER_MINUTE).default([]),
});
export type PuzzleState = z.infer<typeof puzzleStateSchema>;

export const initialPuzzleState: PuzzleState = {
  solved: false,
  hintsRevealed: 0,
  attempts: 0,
  recentAttempts: [],
};

export type PuzzleAttempt =
  | { kind: "already_solved"; resolution: string }
  | { kind: "correct"; resolution: string }
  | { kind: "incorrect" };

/**
 * Checks an answer. A solved puzzle stays solved and reports its resolution without changing; otherwise at most
 * `MAX_ATTEMPTS_PER_MINUTE` answers per rolling minute are accepted and each one is counted. `now` is an ISO time.
 */
export function applyPuzzleAttempt(
  state: PuzzleState,
  puzzle: PuzzleDoc,
  answer: string,
  now: string,
): Result<{ state: PuzzleState; attempt: PuzzleAttempt }, "too_many_attempts"> {
  if (state.solved) {
    return ok({ state, attempt: { kind: "already_solved", resolution: puzzleResolution(puzzle) } });
  }
  const nowMs = Date.parse(now);
  const recent = state.recentAttempts.filter(
    (time) => nowMs - Date.parse(time) < ATTEMPT_WINDOW_MS,
  );
  if (recent.length >= MAX_ATTEMPTS_PER_MINUTE) {
    const wait = Math.ceil(
      (Math.min(...recent.map((time) => Date.parse(time))) + ATTEMPT_WINDOW_MS - nowMs) / 1000,
    );
    return err(
      "too_many_attempts",
      `Too many attempts; let the players think or use puzzle_hint. A puzzle accepts ${String(MAX_ATTEMPTS_PER_MINUTE)} answers per minute: the next answer is accepted in ${String(wait)} seconds.`,
    );
  }
  const checked = checkPuzzleAnswer(puzzle, answer);
  return ok({
    state: {
      solved: checked.correct,
      hintsRevealed: state.hintsRevealed,
      attempts: state.attempts + 1,
      recentAttempts: [...recent, now],
    },
    attempt: checked.correct
      ? { kind: "correct", resolution: checked.resolution }
      : { kind: "incorrect" },
  });
}

export type HintReveal =
  | { kind: "solved" }
  | { kind: "none" }
  | { kind: "needs_check"; number: number; total: number; requires: CheckRequirement }
  | { kind: "withheld"; number: number; total: number }
  | { kind: "revealed"; number: number; total: number; text: string; newlyRevealed: boolean };

/**
 * Decides the next hint. A hint that requires a check is `needs_check` until `checkSucceeded` is given: `false`
 * withholds it and `true` reveals it. With `expectedNumber` (the hint the check was made for), a hint that was
 * revealed in the meantime comes back as `revealed` without being counted twice.
 */
export function revealHint(
  state: PuzzleState,
  puzzle: PuzzleDoc,
  options: { checkSucceeded?: boolean; expectedNumber?: number } = {},
): { state: PuzzleState; hint: HintReveal } {
  const { checkSucceeded, expectedNumber } = options;
  if (state.solved) {
    return { state, hint: { kind: "solved" } };
  }
  const alreadyRevealed = expectedNumber !== undefined && state.hintsRevealed >= expectedNumber;
  const hint = nextHint(puzzle, alreadyRevealed ? expectedNumber - 1 : state.hintsRevealed);
  if (hint.kind === "none") {
    return { state, hint };
  }
  const { number, total } = hint;
  if (!alreadyRevealed && hint.requires !== undefined) {
    if (checkSucceeded === undefined) {
      return { state, hint: { kind: "needs_check", number, total, requires: hint.requires } };
    }
    if (!checkSucceeded) {
      return { state, hint: { kind: "withheld", number, total } };
    }
  }
  const revealed = { kind: "revealed", number, total, text: hint.text } as const;
  return alreadyRevealed
    ? { state, hint: { ...revealed, newlyRevealed: false } }
    : { state: { ...state, hintsRevealed: number }, hint: { ...revealed, newlyRevealed: true } };
}
