import { z } from "zod";
import type { Rng } from "./rng.js";
import { err, ok, zodIssuesMessage, type Result } from "./result.js";

const MAX_EXPRESSION_LENGTH = 200;
const MAX_DICE_PER_TERM = 100;
const MIN_SIDES = 2;
const MAX_SIDES = 1000;
const MAX_CONSTANT = 10_000;

const signSchema = z.union([z.literal(1), z.literal(-1)]);

const keepSchema = z.object({
  mode: z.enum(["highest", "lowest"]),
  count: z.int().min(1, "keep count must be at least 1"),
});

const diceTermSchema = z
  .object({
    kind: z.literal("dice"),
    sign: signSchema,
    count: z
      .int()
      .min(1, "dice count must be at least 1")
      .max(MAX_DICE_PER_TERM, `dice count per term must be at most ${String(MAX_DICE_PER_TERM)}`),
    sides: z
      .int()
      .min(MIN_SIDES, `dice must have at least ${String(MIN_SIDES)} sides`)
      .max(MAX_SIDES, `dice must have at most ${String(MAX_SIDES)} sides`),
    keep: keepSchema.optional(),
  })
  .refine((term) => term.keep === undefined || term.keep.count <= term.count, {
    error: "keep count cannot exceed the number of dice rolled",
  });

const constantTermSchema = z.object({
  kind: z.literal("constant"),
  value: z
    .int()
    .min(-MAX_CONSTANT)
    .max(
      MAX_CONSTANT,
      `constants must be between -${String(MAX_CONSTANT)} and ${String(MAX_CONSTANT)}`,
    ),
});

const termSchema = z.union([diceTermSchema, constantTermSchema]);
export type DiceTerm = z.infer<typeof termSchema>;

const rolledDieSchema = z.object({ value: z.int(), kept: z.boolean() });

const termResultSchema = z.union([
  z.object({
    kind: z.literal("dice"),
    sign: signSchema,
    count: z.int(),
    sides: z.int(),
    keep: keepSchema.optional(),
    rolls: z.array(rolledDieSchema),
    subtotal: z.int(),
  }),
  constantTermSchema,
]);
export type DiceTermResult = z.infer<typeof termResultSchema>;

export const diceBreakdownSchema = z.object({
  kind: z.literal("dice"),
  expression: z.string(),
  critical: z.boolean(),
  terms: z.array(termResultSchema),
  total: z.int(),
});
export type DiceBreakdown = z.infer<typeof diceBreakdownSchema>;

export const rollInputSchema = z.object({
  expression: z
    .string()
    .max(
      MAX_EXPRESSION_LENGTH,
      `expression must be at most ${String(MAX_EXPRESSION_LENGTH)} characters`,
    )
    .describe(
      'Dice to roll: terms like "2d6", "d20", "4d6kh3" (keep the 3 highest) or "2d20kl1" (keep the lowest) and constants, joined with + or -, e.g. "1d8+1d6+3".',
    ),
  critical: z
    .boolean()
    .optional()
    .describe(
      "True for the damage of a Critical Hit: doubles the dice rolled (constants are not doubled). Not allowed with kh/kl terms.",
    ),
  dieValues: z
    .array(z.int().min(1))
    .max(MAX_DICE_PER_TERM * 4)
    .optional()
    .describe(
      "Physical dice results from the players: every die of the expression in order (all dice rolled, even those a kh/kl term drops; twice the dice when critical). The server rolls nothing. Omit only after the player agreed to an app roll (monster rolls are the DM's).",
    ),
});

export type DiceError = "invalid_expression" | "invalid_term" | "invalid_input";

const SYNTAX_HINT =
  'Use terms like "2d6", "d20", "4d6kh3", "2d20kl1" or "+3" joined with + or -, e.g. "1d8+1d6+3".';

// sign, then either NdM with optional khN/klN, or a plain integer
const TERM_PATTERN = /\s*([+-]?)\s*(?:(\d*)d(\d+)(?:k([hl])(\d+))?|(\d+))/y;

/** Parses a dice expression such as `1d8+1d6+3` or `4d6kh3` into validated terms. */
export function parseDiceExpression(expression: string): Result<DiceTerm[], DiceError> {
  const source = expression.toLowerCase().trim();
  if (source.length === 0) {
    return err("invalid_expression", `The dice expression is empty. ${SYNTAX_HINT}`);
  }

  const terms: DiceTerm[] = [];
  let position = 0;
  while (position < source.length) {
    TERM_PATTERN.lastIndex = position;
    const match = TERM_PATTERN.exec(source);
    if (match === null) {
      return err(
        "invalid_expression",
        `Cannot read "${source.slice(position)}" in "${source}". ${SYNTAX_HINT}`,
      );
    }
    const [text = "", signText = "", countText, sidesText, keepMode, keepCount, constantText] =
      match;
    if (position > 0 && signText === "") {
      return err(
        "invalid_expression",
        `Terms must be joined with + or -, but "${text}" has no sign. ${SYNTAX_HINT}`,
      );
    }
    position = TERM_PATTERN.lastIndex;
    const sign = signText === "-" ? -1 : 1;

    const candidate =
      sidesText === undefined
        ? { kind: "constant", value: sign * Number(constantText) }
        : {
            kind: "dice",
            sign,
            count: countText === undefined || countText === "" ? 1 : Number(countText),
            sides: Number(sidesText),
            ...(keepMode === undefined
              ? {}
              : {
                  keep: { mode: keepMode === "h" ? "highest" : "lowest", count: Number(keepCount) },
                }),
          };
    const parsed = termSchema.safeParse(candidate);
    if (!parsed.success) {
      return err("invalid_term", `Invalid term "${text}": ${zodIssuesMessage(parsed.error)}.`);
    }
    terms.push(parsed.data);
  }
  return ok(terms);
}

/** Dice a term rolls: none for a constant, doubled for a Critical Hit. */
const diceInTerm = (term: DiceTerm, critical: boolean): number =>
  term.kind === "constant" ? 0 : critical ? term.count * 2 : term.count;

function describeTerm(term: DiceTerm, critical: boolean): string {
  return term.kind === "constant"
    ? ""
    : `${String(diceInTerm(term, critical))}d${String(term.sides)}`;
}

function rollValues(term: DiceTerm, critical: boolean, rng: Rng): number[] {
  return term.kind === "constant"
    ? []
    : Array.from({ length: diceInTerm(term, critical) }, () => rng.int(1, term.sides));
}

/** The result of a term given the value of each of its dice. */
function resolveTerm(term: DiceTerm, values: readonly number[]): DiceTermResult {
  if (term.kind === "constant") {
    return term;
  }
  const count = values.length;
  const { keep } = term;

  const keptIndexes = new Set<number>();
  if (keep === undefined) {
    values.forEach((_, index) => keptIndexes.add(index));
  } else {
    const order = values.map((_, index) => index);
    order.sort((a, b) =>
      keep.mode === "highest"
        ? (values[b] ?? 0) - (values[a] ?? 0)
        : (values[a] ?? 0) - (values[b] ?? 0),
    );
    order.slice(0, keep.count).forEach((index) => keptIndexes.add(index));
  }

  const rolls = values.map((value, index) => ({ value, kept: keptIndexes.has(index) }));
  const subtotal = term.sign * rolls.reduce((sum, roll) => (roll.kept ? sum + roll.value : sum), 0);
  return {
    kind: "dice",
    sign: term.sign,
    count,
    sides: term.sides,
    ...(keep === undefined ? {} : { keep }),
    rolls,
    subtotal,
  };
}

/** Checks the physical dice against the terms of the expression; returns the values of each term. */
function splitDieValues(
  terms: readonly DiceTerm[],
  critical: boolean,
  dieValues: readonly number[],
  field: string,
): Result<number[][], "invalid_input"> {
  const expected = terms.map((term) => diceInTerm(term, critical));
  const total = expected.reduce((sum, count) => sum + count, 0);
  const wanted = terms
    .filter((term) => term.kind === "dice")
    .map((term) => describeTerm(term, critical))
    .join(" + ");
  if (dieValues.length !== total) {
    return err(
      "invalid_input",
      total === 0
        ? `This expression has no dice, so there is nothing to put in ${field}.`
        : `This roll needs exactly ${String(total)} dice in ${field} (${wanted}, in that order), got ${String(dieValues.length)}.`,
    );
  }
  let offset = 0;
  const perTerm: number[][] = [];
  for (const [index, term] of terms.entries()) {
    const values = dieValues.slice(offset, offset + (expected[index] ?? 0));
    offset += values.length;
    if (term.kind === "dice") {
      const wrong = values.findIndex((value) => value > term.sides);
      if (wrong >= 0) {
        return err(
          "invalid_input",
          `Die ${String(offset - values.length + wrong + 1)} is a d${String(term.sides)} but shows ${String(values[wrong])}; it can only show 1 to ${String(term.sides)}. This roll needs ${wanted} in ${field}, in that order.`,
        );
      }
    }
    perTerm.push(values);
  }
  return ok(perTerm);
}

/**
 * Validates `{ expression, critical?, dieValues? }` and rolls it with the injected RNG, or uses the physical dice;
 * `field` is the parameter the dice are sent in, named in the errors.
 */
export function rollDice(
  input: unknown,
  rng: Rng,
  field = "die_values",
): Result<DiceBreakdown, DiceError> {
  const parsedInput = rollInputSchema.safeParse(input);
  if (!parsedInput.success) {
    return err(
      "invalid_input",
      `Invalid roll input: ${zodIssuesMessage(parsedInput.error)}. Send { expression: string, critical?: boolean, dieValues?: number[] }.`,
    );
  }
  const { expression, critical = false, dieValues } = parsedInput.data;
  const parsedTerms = parseDiceExpression(expression);
  if (!parsedTerms.ok) {
    return parsedTerms;
  }
  const keepingTerm = parsedTerms.value.find(
    (term) => term.kind === "dice" && term.keep !== undefined,
  );
  if (critical && keepingTerm !== undefined) {
    return err(
      "invalid_input",
      `A critical hit doubles the dice, which is not defined for a term that keeps dice (kh/kl). Roll "${expression.trim()}" without critical, or write the doubled dice yourself.`,
    );
  }
  const physical =
    dieValues === undefined
      ? undefined
      : splitDieValues(parsedTerms.value, critical, dieValues, field);
  if (physical?.ok === false) {
    return physical;
  }
  const terms = parsedTerms.value.map((term, index) =>
    resolveTerm(term, physical?.value[index] ?? rollValues(term, critical, rng)),
  );
  const total = terms.reduce(
    (sum, term) => sum + (term.kind === "dice" ? term.subtotal : term.value),
    0,
  );
  return ok({ kind: "dice", expression: expression.trim(), critical, terms, total });
}
