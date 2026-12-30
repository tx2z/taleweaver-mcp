# Dice

Sources: [dice.ts](../../core/src/dice.ts), [d20.ts](../../core/src/d20.ts), [rng.ts](../../core/src/rng.ts), [format.ts](../../core/src/format.ts), [functions/src/shell/rng.ts](../../functions/src/shell/rng.ts).

`core` resolves every roll and returns a breakdown; the server stores it in an event and formats it as text. Rolls can use the app's randomness or the players' physical dice (`dieValues`). The `roll` and `check` tools are in [tools/dice.ts](../../functions/src/shell/tools/dice.ts) ([mcp-tools.md](mcp-tools.md)).

## Randomness

`Rng` has one method, `int(min, max)`, both inclusive. It is always a parameter, never a global.

- The function passes `cryptoRng` (Node `randomInt`), wired in [mcp.ts](../../functions/src/shell/mcp.ts) and carried in `ToolContext`.
- `core` tests use `fixedRng` ([fixed-rng.ts](../../core/test/fixed-rng.ts)); function tests use `ScriptedRng` ([harness.ts](../../functions/test/harness.ts)). Both fail on a roll that was not scripted.
- Besides `rollDice` and `d20Test`, `applyShortRest` and `randomPortrait` draw from it ([characters.md](characters.md)).

## Dice expressions

`rollDice(input, rng, field)` takes `rollInputSchema`: `expression`, `critical`, `dieValues`.

- `parseDiceExpression` reads signed terms: `NdM`, optionally `khN` or `klN`, or a constant. Limits are the constants at the top of [dice.ts](../../core/src/dice.ts) (`MAX_EXPRESSION_LENGTH`, `MAX_DICE_PER_TERM`, `MIN_SIDES`, `MAX_SIDES`, `MAX_CONSTANT`).
- `critical` doubles the number of dice, not constants, and is rejected with keep terms.
- With `dieValues`, nothing is rolled: `splitDieValues` needs every die of the expression in order, including dropped ones, each within its die size.
- The result is a `DiceBreakdown`: per term every die with a `kept` flag, the subtotal, and the total.

## d20 tests

`d20Test(input, rng, field)` resolves ability checks, saving throws and attack rolls from `d20TestInputSchema`: `kind`, labeled `modifiers`, `mode`, optional `dc`, `dieValues`, `criticalRange`, `rerollNaturalOne`.

- `mode` is `advantage`, `disadvantage` or `none`; `resolveRollMode` cancels the two when both apply.
- Physical dice must be exactly one, or two with Advantage or Disadvantage (`d20DiceProblem`).
- With `rerollNaturalOne`, an app-rolled 1 is rolled again (counted in `rerolledOnes`); a physical 1 returns the error `reroll_required` so the player rolls that die again.
- Only attack rolls get `critical`: `hit` at `criticalRange` or above (20 by default), `miss` on a natural 1. A critical result decides `outcome` regardless of the total; otherwise `total >= dc`. Without `dc` there is no outcome.
- The result is a `D20Breakdown`: all `rolls`, the counting `die`, the modifiers and the total.

A character's check does not build this input by hand: `buildD20Input` ([check.ts](../../core/src/character/check.ts)) derives modifiers and mode from the sheet, and may report `autoFail`, in which case no die is rolled (`performCheck`). Death saves call `d20Test` from `applyDeathSave` ([hit-points.ts](../../core/src/character/hit-points.ts)).

## Errors

Both functions return a `Result`, not exceptions. The messages say what to send, and `field` names the caller's parameter in them (`die_values` for tool arguments, `dieValues` inside character changes).

## Formatting

[format.ts](../../core/src/format.ts) produces short English lines:

- `formatBreakdown` handles both breakdown types. Dropped dice show in brackets; `naturalD20Note` flags a natural 20 or 1 on a plain d20 expression.
- `signed`, `hitPointsText` and `attackText` format sheet values.

Events store the breakdown itself (`eventSchema` in [documents.ts](../../core/src/documents.ts) uses `diceBreakdownSchema` and `d20BreakdownSchema`), with `physical: true` when the player's dice were used on a `roll` or `check`, so the web renders it in its own language ([table-view.md](table-view.md)).
