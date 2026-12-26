import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  applyPuzzleAttempt,
  checkRequestSchema,
  getPuzzle,
  idPattern,
  listByType,
  revealHint,
  type HintReveal,
  type PackLibrary,
  type PuzzleDoc,
} from "@taleweaver/core";
import { z } from "zod";
import { ToolError } from "../../core/errors.js";
import {
  campaignIdField,
  characterField,
  registerTool,
  requireCampaign,
  requirePack,
  resolveCharacter,
  type ToolContext,
} from "./context.js";
import type { PuzzleDecision } from "../store/store.js";
import { performCheck } from "./dice.js";
import { languageLabel } from "../../core/tools/format.js";

const puzzleIdField = z
  .string()
  .regex(
    idPattern,
    "puzzle_id must be 1 to 64 letters, digits, '-' or '_': use the id from the pack.",
  )
  .describe("Puzzle id from the pack (see lookup on the adventure or scene).");

function requirePuzzle(pack: PackLibrary, puzzleId: string): PuzzleDoc {
  const puzzle = getPuzzle(pack, puzzleId);
  if (puzzle === undefined) {
    const ids = listByType(pack, "puzzle").map((doc) => doc.id);
    throw new ToolError(
      `Unknown puzzle "${puzzleId}". Puzzles in this pack: ${ids.join(", ") || "none"}.`,
    );
  }
  return puzzle;
}

const noMoreHints =
  "There are no more hints. Keep the story moving without giving the solution: use the puzzle details from lookup (puzzle id) for ways forward.";

export function registerPuzzleTools(server: McpServer, ctx: ToolContext): void {
  registerTool(server, {
    name: "puzzle_attempt",
    title: "Check a puzzle answer",
    description:
      "Check the players' answer to a puzzle. Numeric answers as digits (42, not forty-two). First translate their answer into the pack's language (shown by start_session and list_packs, not necessarily the campaign language). Returns correct or incorrect and, when correct, the resolution text to read out. Never reveals the solution. At most 3 answers per minute.",
    input: {
      campaign_id: campaignIdField,
      puzzle_id: puzzleIdField,
      answer: z
        .string()
        .trim()
        .min(1)
        .max(200, "answer must be at most 200 characters: send just the players' answer.")
        .describe("The players' answer, in the pack's language."),
    },
    run: async (args, uid) => {
      const campaign = await requireCampaign(ctx, uid, args.campaign_id);
      const pack = requirePack(ctx, campaign);
      const puzzle = requirePuzzle(pack, args.puzzle_id);
      const { state, attempt } = await ctx.store.updatePuzzleState(
        campaign.id,
        args.puzzle_id,
        (current) => {
          const result = applyPuzzleAttempt(current, puzzle, args.answer, ctx.now());
          if (!result.ok) {
            throw new ToolError(result.error.message);
          }
          const { attempt: decided } = result.value;
          return {
            value: result.value,
            ...(decided.kind === "already_solved"
              ? {}
              : {
                  write: {
                    next: result.value.state,
                    event: {
                      type: "puzzle",
                      createdAt: ctx.now(),
                      payload: {
                        puzzleId: args.puzzle_id,
                        action:
                          decided.kind === "correct" ? "attempt_correct" : "attempt_incorrect",
                      },
                    },
                  },
                }),
          };
        },
      );
      switch (attempt.kind) {
        case "already_solved":
          return `This puzzle is already solved. Resolution:\n${attempt.resolution}\nNext: continue the story.`;
        case "correct":
          return `Correct! Read this to the players:\n${attempt.resolution}\nNext: narrate the consequences and continue the story.`;
        case "incorrect":
          return `Not correct (attempt ${String(state.attempts)}). ${campaign.language === pack.language ? "" : `Answers are compared in ${languageLabel(pack.language)} after translating: check your translation. `}The players may try again. If they are stuck, call puzzle_hint. Never reveal or hint at the answer beyond what the tools return.`;
      }
    },
  });

  registerTool(server, {
    name: "puzzle_hint",
    title: "Reveal a puzzle hint",
    description:
      "Reveal the next hint of a puzzle when the players are stuck. If the hint requires a check, the reply says which: ask which character searches, stop for the roll (physical dice values or a yes to the app roll), then call again with character (and die_values for physical dice); the server rolls the check and reveals the hint only on success. Never make that check with check yourself.",
    input: {
      campaign_id: campaignIdField,
      puzzle_id: puzzleIdField,
      character: characterField
        .optional()
        .describe(
          "Character who makes the required check; needed only when the hint requires one.",
        ),
      die_values: checkRequestSchema.shape.dieValues,
      advantage: checkRequestSchema.shape.advantage,
    },
    run: async (args, uid) => {
      const campaign = await requireCampaign(ctx, uid, args.campaign_id);
      const puzzle = requirePuzzle(requirePack(ctx, campaign), args.puzzle_id);
      const preview = revealHint(
        await ctx.store.getPuzzleState(campaign.id, args.puzzle_id),
        puzzle,
      ).hint;
      if (preview.kind === "solved") {
        return "This puzzle is already solved; no hint is needed. Continue the story.";
      }
      if (preview.kind === "none") {
        return noMoreHints;
      }

      let checkText = "";
      let checkSucceeded: true | undefined;
      if (preview.kind === "needs_check") {
        const { kind, name, dc } = preview.requires;
        if (args.character === undefined) {
          return `The next hint (${String(preview.number)} of ${String(preview.total)}) requires a ${kind} check: ${name} DC ${String(dc)}. Ask which character searches and stop: wait for the player to give the dice values (physical dice) or say yes to the app roll, then call puzzle_hint again with that character (and die_values for physical dice). Do not call check yourself.`;
        }
        const member = resolveCharacter(
          await ctx.store.listCharacters(campaign.id),
          args.character,
        );
        const outcome = await performCheck(
          ctx,
          campaign.id,
          member,
          { kind, name, dc, advantage: args.advantage, dieValues: args.die_values },
          `hint for puzzle ${args.puzzle_id}`,
        );
        checkText = `${outcome.text}\n`;
        if (outcome.succeeded !== true) {
          await ctx.store.addEvent(campaign.id, {
            type: "puzzle",
            createdAt: ctx.now(),
            payload: {
              puzzleId: args.puzzle_id,
              action: "hint_withheld",
              hintNumber: preview.number,
            },
          });
          return `${checkText}The check failed, so the hint stays hidden. Narrate the failed search; the players may try again with a new approach when you decide.`;
        }
        checkSucceeded = true;
      }

      const hint = await ctx.store.updatePuzzleState(
        campaign.id,
        args.puzzle_id,
        (current): PuzzleDecision<HintReveal> => {
          const decided = revealHint(current, puzzle, {
            ...(checkSucceeded === undefined ? {} : { checkSucceeded }),
            expectedNumber: preview.number,
          });
          return {
            value: decided.hint,
            ...(decided.hint.kind === "revealed" && decided.hint.newlyRevealed
              ? {
                  write: {
                    next: decided.state,
                    event: {
                      type: "puzzle",
                      createdAt: ctx.now(),
                      payload: {
                        puzzleId: args.puzzle_id,
                        action: "hint_revealed",
                        hintNumber: decided.hint.number,
                      },
                    },
                  },
                }
              : {}),
          };
        },
      );
      switch (hint.kind) {
        case "revealed":
          return `${checkText}Hint ${String(hint.number)} of ${String(hint.total)}. Pass it on in your own words, in the campaign language, adding nothing more:\n${hint.text}`;
        case "solved":
          return "This puzzle was solved meanwhile; no hint is needed. Continue the story.";
        case "none":
          return noMoreHints;
        case "needs_check":
        case "withheld":
          throw new Error(`Unexpected hint state "${hint.kind}" after a successful check.`);
      }
    },
  });
}
