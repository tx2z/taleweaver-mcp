# Data model

Sources: [documents.ts](../../core/src/documents.ts), [store.ts](../../functions/src/shell/store/store.ts), [converter.ts](../../functions/src/shell/store/converter.ts), [firestore.rules](../../functions/firestore.rules), [firestore.indexes.json](../../functions/firestore.indexes.json).

Game state lives in Firestore under `campaigns/{campaignId}`. The server writes it through `Store` with the Admin SDK; the web reads it directly, subject to the rules. The `oauth_*` collections belong to [auth.md](auth.md).

## Documents

| Path | Schema | Holds |
|---|---|---|
| `campaigns/{id}` | `campaignSchema` | Owner uid, pack, name, language, current scene, `recapCount`, `tutorial`, `readingPace` |
| `.../characters/{id}` | `characterDocSchema` | The stored sheet plus `createdAt` ([characters.md](characters.md)) |
| `.../events/{id}` | `eventSchema` | Log entry, discriminated by `type`: `campaign`, `roll`, `check`, `character_change`, `puzzle`, `ask`, `recap`, `map` |
| `.../puzzles/{puzzleId}` | `puzzleStateSchema` ([puzzle-state.ts](../../core/src/content/puzzle-state.ts)) | Per-campaign puzzle progress ([content.md](content.md)) |
| `.../map/current` | `mapDocSchema` | Map in play: tokens, revealed zones, combat order ([maps.md](maps.md)) |
| `.../recaps/{n}` | `recapSchema` | Saved summaries; the current one is `n == recapCount` |
| `.../invites/{sha256(token)}` | `inviteSchema` | The campaign's invite and its expiry; the token is not stored |
| `.../players/{uid}` | `playerSchema` | An anonymous player's membership and picked character |
| `.../characterNames/{key}` | inline in `Store.characterNames` | Makes character names unique, case-insensitively (`nameKey`) |
| `.../characterClaims/{characterId}` | inline in `Store.characterClaims` | Which player holds a character |

The schemas live in `core`, so the server, the rules and the web share the types. `toCharacterRecord` splits a stored character into `{ id, createdAt, sheet }`, and `MapState` is `MapDoc` without `updatedAt`. Derived sheet values are never stored.

## Parsing

`converter(schema)` validates both directions. `toFirestore` drops `undefined` values with a JSON round trip and parses; `fromFirestore` parses the snapshot data, so schema defaults (`tutorial`, `readingPace`, `recentAttempts`) fill fields a document lacks, and unknown fields are stripped. `Store.setTutorial` and `Store.setReadingPace` use `update()`, which does not pass through the converter. The web parses what it reads with the same `core` schemas ([data.ts](../../web/src/lib/data.ts)).

## Store

`Store` owns every game read and write. `getCampaign(ownerUid, id)` returns `undefined` for another owner's campaign, so it looks the same as a missing one. Tools reach it through `requireCampaign` ([context.ts](../../functions/src/shell/tools/context.ts)); the owner's `/api` routes through `ownedCampaign` ([routes.ts](../../functions/src/shell/api/routes.ts)). The player routes check the invite or the membership instead ([rest-api.md](rest-api.md)).

A state change and the event that records it are written together:

| Method | Mechanism | Writes |
|---|---|---|
| `createCampaign` | batch | campaign, `campaign` event |
| `addCharacter` | batch with `create` | name key, character, event; returns `undefined` when the name is taken |
| `updateCharacter` | transaction | new sheet, event |
| `updatePuzzleState` | transaction | state and event, only when `decide` returns a `write` |
| `updateMap` | transaction | `map/current`, the events returned |
| `saveRecap` | transaction | `recaps/{n}`, campaign scene and count, `recap` event |
| `replaceInvite` | transaction | deletes old invites, rewrites the campaign document, creates the new invite |
| `joinWithInvite` | transaction | membership, if the invite is valid and fewer than `MAX_PLAYERS` have joined |
| `chooseCharacter` | transaction | claim and membership; releases the previous claim |

The callbacks of `updateCharacter`, `updatePuzzleState` and `updateMap` are where `core` logic runs, on the state read inside the transaction; throwing there aborts the write. `addEvent` writes a lone event (rolls, checks, `ask`, a withheld hint). `revokeInvite` deletes the invite in a transaction, then removes players and claims in pages of `DELETE_PAGE` (`deleteAll`), so that second part is not atomic. `saveRecap` and `replaceInvite` rewrite the whole campaign document, which keeps only the schema's fields.

## Who can read what

[firestore.rules](../../functions/firestore.rules) lets clients only read. `isOwner` is a Google sign-in whose uid equals `ownerUid`; `isPlayer` is an anonymous sign-in with a `players/{uid}` document in that campaign.

| Documents | Owner | Player |
|---|---|---|
| Campaign, `characters`, `events`, `map` | read | read |
| `recaps`, `invites` | read | no |
| `players` | read all | read own only |
| `puzzles`, `characterNames`, `characterClaims`, `oauth_*`, anything else | no | no |

Client writes are never allowed: they fall through to Firestore's default deny. The Admin SDK bypasses the rules. [rules.test.ts](../../functions/test/rules.test.ts) covers them.

## Indexes

[firestore.indexes.json](../../functions/firestore.indexes.json) declares no composite index. Its `fieldOverrides` set a TTL on `expiresAt` for `oauth_codes`, `oauth_pending` and `oauth_tokens`, keeping the single-field indexes. Game queries (campaigns by `ownerUid`, characters and events by `createdAt`) rely on Firestore's automatic single-field indexes; invite documents have no TTL.
