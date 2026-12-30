# Maps

Source files: [`core/src/map/`](../../core/src/map/), [`functions/src/shell/tools/map.ts`](../../functions/src/shell/tools/map.ts), [`web/src/components/MapView.tsx`](../../web/src/components/MapView.tsx), [`web/src/lib/campaign-map.ts`](../../web/src/lib/campaign-map.ts), [`maps.ts`](../../web/src/lib/maps.ts), [`tiles.ts`](../../web/src/lib/tiles.ts), [`map-text.ts`](../../web/src/lib/map-text.ts).

A map is static pack content (`packs/<pack-id>/maps/<map-id>.json`). The play state on it is one Firestore document per campaign. `core` owns the format and the rules, the server applies them, the web only draws.

## Format and validation ([`schema.ts`](../../core/src/map/schema.ts))

- `tiledMapSchema` accepts a subset of Tiled JSON: orthogonal, at most `MAX_MAP_WIDTH` x `MAX_MAP_HEIGHT` cells of `TILE_SIZE` px, using the sheets listed in `TILESETS`.
- Tile layers: `floor` and `walls` are required, `decor` is optional. A cell is walkable when it has floor and no wall (`isWalkable`).
- Object layers: `zones` (named rectangles, optional `name_<code>` properties) and `spawns` (points; `PARTY_SPAWN` or a creature id).
- `parseGameMap` returns a `GameMap` (tiles as `gid - 1`, `NO_TILE` where empty; `resolveTile` maps one back to sheet and index). `tilesetProblems`, `readZones`, `readSpawns` and `zoneProblems` hold the content rules; `zoneProblems` requires walkable cells and their adjacent walls to lie in a zone, and allows two zones on a walkable cell only at a doorway.
- `loadMaps` in [`library.ts`](../../core/src/content/library.ts) adds the pack checks: kebab-case file name, spawn creatures that exist in the pack. See [content](content.md).
- `revealedMask`, `revealedWindow` and `zonesAt` are the geometry both server and web use.

## Play state ([`play.ts`](../../core/src/map/play.ts))

The stored shape is `mapDocSchema` in [`documents.ts`](../../core/src/documents.ts) (`map/current`: `tokens`, `revealedZones`, optional `combat`); see [data model](data-model.md). The rule functions are pure and return a `MapStep`: the next state, a `text` for the dungeon master, a `feed` line for the players (absent when they cannot see the change), newly revealed zones, and for moves or damage `feet` or `hit`.

- Tokens: `startMap`, `placeToken` (ids `t1` up to `MAX_TOKENS`, unique label), `relocateCharacter` (no path or speed check), `removeToken`, `findToken` (by id, then label).
- Movement: `moveToken` takes the shortest 8-direction path (`findPath`), no corner cutting. Hostile tokens block (`areHostile`: party and allies against foes). Each cell costs `FEET_PER_CELL`, double when prone; `dash` doubles the speed.
- Zones and fog: a character reveals the zones of its placement, relocation or whole path (`withRevealed`); creatures reveal nothing; `revealZone` reveals by name. Nothing hides a zone again.
- Combat: `startCombat`, `nextTurn`, `endCombat`; `activeTurn` skips defeated creatures. `damageToken` and `healToken` work on creatures only; party Hit Points live on the character sheet.

[`view.ts`](../../core/src/map/view.ts) renders text for the dungeon master: `renderMapText` (the whole map, unrevealed floor marked, token legend, zones) and `renderTokenLegend`.

## Tools ([`map.ts`](../../functions/src/shell/tools/map.ts), `registerMapTools`)

- `list_maps` lists the pack's maps with zones and creature spawns.
- `map` without actions returns the text view. With actions (`actionSchema`, at most `MAX_ACTIONS`), `runAction` applies each in order inside one `updateMap` transaction ([`store.ts`](../../functions/src/shell/store/store.ts)); a `ToolError` aborts all of them.
- The tool adds what core cannot know: character speed from the sheet, creature speed, HP and AC from the pack creature's SRD stat block (`walkSpeed`, `withTrackedHp`, `monsterStats`), damage dice, and feet already spent by a token in the same call.
- At most one `map` event is written per call, joining the `feed` lines, with `mapId`, `loaded`, `revealed` and `hits`.
- The reply has the step texts plus the full grid when a step revealed zones, else the token legend, wrapped by `gameData`. See [MCP tools](mcp-tools.md).

## Public and hidden

- Fog is presentation only. [`firestore.rules`](../../functions/firestore.rules) lets the owner and players read the whole `map/current` document, unrevealed tokens included, and the pack map files are in the web bundle.
- What is filtered: `feed` lines and `hits` cover only what stands on revealed cells (`isShown`); a creature leaving sight gives "moved out of sight" without coordinates. The grid text goes only to the tool caller.
- The web applies `MapFog`: `hidden` draws unrevealed cells black and omits their tokens (player and table views); `dim` darkens them and shows tokens faded (owner page).

## Web

1. [`vite.config.ts`](../../web/vite.config.ts) bundles the pack JSON as `virtual:pack-maps` (see [web app](web-app.md)).
2. `mapFor` ([`maps.ts`](../../web/src/lib/maps.ts)) picks the file with `MAP_PATH_PATTERN`, validates it with `parseGameMap` and caches the result; an invalid map is logged and treated as absent.
3. `useCampaignMap` ([`campaign-map.ts`](../../web/src/lib/campaign-map.ts)) joins the live document (`useMap`) with that map: `loading`, `error`, `none` or a `LoadedMap`.
4. [`MapView.tsx`](../../web/src/components/MapView.tsx): `MapGrid` draws a CSS grid of cells (decor, walls, floor as stacked backgrounds) with tokens positioned over it. `MapPanel` shows the whole map in a card with a token list; `MapScreen` shows a window of it scaled for the [table view](table-view.md).
5. `tileStyle` ([`tiles.ts`](../../web/src/lib/tiles.ts)) turns sheet tiles into CSS; token looks come from `tokenSprite` in [`sprites.ts`](../../web/src/lib/sprites.ts).

Map events carry English text. `mapEventText` ([`map-text.ts`](../../web/src/lib/map-text.ts)) translates each known line through `mapLines` and keeps the others, so a change to a text in `play.ts` needs the matching pattern.
