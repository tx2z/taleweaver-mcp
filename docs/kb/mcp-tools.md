# MCP tools

Sources: [`tools/context.ts`](../../functions/src/shell/tools/context.ts), [`ask.ts`](../../functions/src/shell/tools/ask.ts), [`campaigns.ts`](../../functions/src/shell/tools/campaigns.ts), [`characters.ts`](../../functions/src/shell/tools/characters.ts), [`dice.ts`](../../functions/src/shell/tools/dice.ts), [`puzzles.ts`](../../functions/src/shell/tools/puzzles.ts), [`recap.ts`](../../functions/src/shell/tools/recap.ts), [`format.ts`](../../functions/src/shell/tools/format.ts), [`core/tools/format.ts`](../../functions/src/core/tools/format.ts), [`core/prompts.ts`](../../functions/src/core/prompts.ts), [`prompts.ts`](../../functions/src/shell/prompts.ts)

`createMcpServer` in [`server.ts`](../../functions/src/shell/server.ts) builds a server per request and calls one `register*Tools` function per family ([architecture.md](architecture.md)).

## Defining a tool

All tools go through `registerTool` in [`context.ts`](../../functions/src/shell/tools/context.ts) with a `ToolSpec`: `name`, `title`, `description`, `input` (a zod shape), optional `readOnly`, and `run(args, uid)` returning the text the model reads.

- `uid` comes from the access token (`extra.authInfo`, set by the Bearer middleware, see [auth.md](auth.md)).
- A thrown `ToolError` becomes an `isError` result with its message. Anything else is logged and answered with `failureText`.
- Annotations: `readOnlyHint` follows `readOnly`; `destructiveHint` and `openWorldHint` are always false.
- `ToolContext` carries `store`, `content`, `rng`, `publicBaseUrl` and `now()`.
- Shared input fields: `campaignIdField`, `characterField`, `reasonField` (the reason is shown to players).

Descriptions and error messages are instructions to the model: they say when to call and what to do next. Many successful replies end with a `Next:` step for the same reason.

## Finding campaign, pack and character

- `requireCampaign(ctx, uid, id)` uses `Store.getCampaign`, so another user's campaign reads as not found. Every tool with a `campaign_id` starts with it.
- `requirePack(ctx, campaign)` takes the pack from `ctx.content.packs`.
- `resolveCharacter(party, reference)` matches an id or a case-insensitive name; unknown or ambiguous lists the party.
- `derive(sheet)` computes the derived sheet and reports a sheet that needs repair ([characters.md](characters.md)).

## Families

| File | Tools | Notes |
|---|---|---|
| [`campaigns.ts`](../../functions/src/shell/tools/campaigns.ts) | `list_packs`, `list_campaigns`, `create_campaign`, `set_tutorial`, `start_session`, `lookup` | `start_session` returns the DM guide, recap, scene, party, level rules and the next-step script (`newGameSteps`, `firstSessionSteps`, `resumeSteps`) |
| [`characters.ts`](../../functions/src/shell/tools/characters.ts) | `create_character`, `get_character`, `update_character` | changes are applied by `applyChanges` of `core`; portraits are unique per campaign (`requireFreePortrait`) |
| [`dice.ts`](../../functions/src/shell/tools/dice.ts) | `roll`, `check` | `performCheck` builds, rolls and logs a character check; see [dice.md](dice.md) |
| [`puzzles.ts`](../../functions/src/shell/tools/puzzles.ts) | `puzzle_attempt`, `puzzle_hint` | a hint that requires a check runs it through `performCheck`; see [content.md](content.md) |
| [`ask.ts`](../../functions/src/shell/tools/ask.ts) | `ask` | puts a decision on the table screen |
| [`recap.ts`](../../functions/src/shell/tools/recap.ts) | `save_recap` | what `start_session` returns in the next chat |
| [`map.ts`](../../functions/src/shell/tools/map.ts) | `list_maps`, `map` | owned by [maps.md](maps.md) |

The rules themselves live in `core`; a tool parses, loads, calls `core`, writes and formats.

## Text formatting

- [`tools/format.ts`](../../functions/src/shell/tools/format.ts): `sheetText` (sheet by section), `partyLine` and `carryLine` (one line per character).
- [`core/tools/format.ts`](../../functions/src/core/tools/format.ts): `gameData` wraps user-written text (names, recap, scene) in `<game-data>` tags and strips those tags from the content; `sheetSections` lists the sections `get_character` accepts; `languageLabel` names a language code.
- Lookup results and the session text are formatted inside [`campaigns.ts`](../../functions/src/shell/tools/campaigns.ts) (`lookupText`, `indexLine`).

## Prompts

[`core/prompts.ts`](../../functions/src/core/prompts.ts) (`prompts`) holds two optional entry points, `nueva-partida` and `continuar-partida`; `registerPrompts` in [`shell/prompts.ts`](../../functions/src/shell/prompts.ts) registers each as one user message. They only point at the first tool: the instructions that matter travel in tool replies.

## Writing state and events

Tools write only through `Store` ([`store.ts`](../../functions/src/shell/store/store.ts), documented in [data-model.md](data-model.md)). The web draws from these writes ([architecture.md](architecture.md)). Where a change needs both state and event, one `Store` method writes them in one batch or transaction.

| Event type | Written by | Store method |
|---|---|---|
| `campaign` | `create_campaign` | `createCampaign` |
| `character_change` | `create_character`, `update_character` | `addCharacter`, `updateCharacter` |
| `roll`, `check`, `ask` | `roll`, `performCheck`, `ask` | `addEvent` |
| `puzzle` | `puzzle_attempt`, `puzzle_hint` | `updatePuzzleState`, `addEvent` (withheld hint) |
| `recap` | `save_recap` | `saveRecap` |
| `map` | `map` | `updateMap` |

`set_tutorial` (`Store.setTutorial`) writes no event. `updateCharacter`, `updatePuzzleState` and `updateMap` take a callback that decides from the stored state inside the transaction, so it can run again on contention.

To add a tool: add it to a family file (or a new `register*Tools` called from `createMcpServer`) using `registerTool`.
