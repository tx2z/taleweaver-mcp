import { isAnswerCorrect } from "../answer.js";
import type { PackLibrary } from "./library.js";
import type { CheckRequirement, PuzzleDoc } from "./schema.js";

/** Body section shown to the players once the puzzle is solved; never returned by lookup. */
export const RESOLUTION_HEADING = "Resolution";

export type PuzzleAnswerResult = { correct: false } | { correct: true; resolution: string };

export type NextHint =
  | { kind: "hint"; number: number; total: number; text: string; requires?: CheckRequirement }
  | { kind: "none" };

export function getPuzzle(pack: PackLibrary, id: string): PuzzleDoc | undefined {
  const doc = pack.byId.get(id);
  return doc?.meta.type === "puzzle" ? { ...doc, meta: doc.meta } : undefined;
}

/** The text read to the players once the puzzle is solved; empty when the puzzle has no `## Resolution` section. */
export function puzzleResolution(puzzle: PuzzleDoc): string {
  return puzzle.sections.find((section) => section.heading === RESOLUTION_HEADING)?.text ?? "";
}

export function checkPuzzleAnswer(puzzle: PuzzleDoc, answer: string): PuzzleAnswerResult {
  if (!isAnswerCorrect(answer, puzzle.meta.answers)) return { correct: false };
  return { correct: true, resolution: puzzleResolution(puzzle) };
}

/** The hint after the `hintsRevealed` already given; the caller enforces `requires` before showing it. */
export function nextHint(puzzle: PuzzleDoc, hintsRevealed: number): NextHint {
  const hint = puzzle.meta.hints[hintsRevealed];
  if (!hint) return { kind: "none" };
  const base = {
    kind: "hint",
    number: hintsRevealed + 1,
    total: puzzle.meta.hints.length,
    text: hint.text,
  } as const;
  return hint.requires ? { ...base, requires: hint.requires } : base;
}
