# Content

Sources: [core/src/content/](../../core/src/content/), [answer.ts](../../core/src/answer.ts), [functions/src/shell/content.ts](../../functions/src/shell/content.ts), [packs/](../../packs/) (`pack.md`), [dm-guide.md](../../dm-guide.md).

Content is files in the repository, not database documents. `packs/<id>/` holds adventure worlds, `rules/` the SRD text for the model, `dm-guide.md` the instructions for running a game. Individual entries are documented only by those files. SRD tables that drive mechanics are code ([characters.md](characters.md)).

## File format

Each markdown file is YAML frontmatter plus a body split into `## ` sections (`parseDocument`, `splitSections` in [parse.ts](../../core/src/content/parse.ts)).

`metaSchema` ([schema.ts](../../core/src/content/schema.ts)) is strict and discriminated by `type`:

- All types: `id`, `name`, `tags`, `related`, optional `names` by language.
- `pack`: `language`, optional `theme` (`packThemes`) and `cover`.
- `npc`, `creature`, `item`: optional `srd`, the SRD entry that gives the mechanics.
- `puzzle`: `answers` and `hints`, each hint with an optional `requires` check.
- `rule`: `level`, the level that unlocks it.

## Loading and validation

[library.ts](../../core/src/content/library.ts) is pure: it receives `{ path, content }` files.

- `loadRules` requires every file to be a `rule`.
- `loadPack` requires `pack.md`, maps each folder to a type (`PACK_DIRS`) and parses `maps/*.json` with `parseGameMap` ([maps.md](maps.md)).
- Checks: id equals file name, ids are unique, `related` ids exist, an item's `srd` is an SRD item, a creature's or NPC's `srd` has a `rules/monsters/<id>.md`, map spawns name pack creatures.
- All problems are collected into one `ContentError`.
- `packSummary` takes the first paragraph of the Description or Premise section of `pack.md`; `listByType` lists ids and names.

## At runtime

`loadContent` ([content.ts](../../functions/src/shell/content.ts)) reads `rules/`, every folder under `packs/` and `dm-guide.md`, and throws on any invalid file. It runs when the app is built on the first request ([mcp.ts](../../functions/src/shell/mcp.ts)). `defaultContentRoot` is the bundle folder when deployed, the repository root from source; `deployAssets` in [functions/package.json](../../functions/package.json) copies the three into the bundle ([build-and-test.md](build-and-test.md)).

The web reads `packs/` at build time only for pack theme and cover and for the map JSON ([vite.config.ts](../../web/vite.config.ts)), so markdown bodies and puzzle answers stay out of its bundle.

## Where it reaches the model

The `start_session` tool ([tools/campaigns.ts](../../functions/src/shell/tools/campaigns.ts)) returns `dm-guide.md` in full, the pack premise, adventure ids and `rulesForLevel` ([rules.ts](../../core/src/content/rules.ts)): the `ESSENTIAL_RULE_IDS` in full and an id index of the other rules up to the party level. `dm-guide.md` owns how the model runs the table; tool descriptions own each tool's use.

## Lookup

`lookup(pack, rules, query, section)` ([lookup.ts](../../core/src/content/lookup.ts)), behind the `lookup` tool:

- An exact id (pack first, then rules) returns the document. Above `MAX_FULL_LENGTH` characters and with headings, it returns an outline; `section` asks for one `##` or `###` heading (`Parent > Heading`, or `Intro`).
- Any other query is a text search: every word must hit the name, the tags or the body, ranked in that order, with up to `MAX_MATCHES` matches and further ids.
- A `LookupEntity` never carries puzzle `answers`, `hints` or the `## Resolution` section (`visibleSections`); search skips the same.

## Puzzles

The logic is pure; the tools `puzzle_attempt` and `puzzle_hint` ([tools/puzzles.ts](../../functions/src/shell/tools/puzzles.ts)) run it inside `Store.updatePuzzleState` ([data-model.md](data-model.md)).

- Answers: `isAnswerCorrect` compares `normalizeAnswer` of both sides ([answer.ts](../../core/src/answer.ts)): case, accents (ñ is kept), punctuation and Spanish or English articles are ignored. Answers are written in the pack's language; the model translates the players' answer first.
- State (`puzzleStateSchema`, [puzzle-state.ts](../../core/src/content/puzzle-state.ts)): `solved`, `hintsRevealed`, `attempts`, `recentAttempts`.
- `applyPuzzleAttempt` allows `MAX_ATTEMPTS_PER_MINUTE` answers per rolling minute. Only a correct answer, or an already solved puzzle, returns the resolution (`puzzleResolution`, [puzzle.ts](../../core/src/content/puzzle.ts)).
- `revealHint` gives hints in order. A hint with `requires` answers `needs_check` until a check succeeds; the tool rolls it with `performCheck`.
