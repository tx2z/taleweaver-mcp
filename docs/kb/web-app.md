# Web app

Source files: [`web/src/main.tsx`](../../web/src/main.tsx), [`App.tsx`](../../web/src/App.tsx), [`pages/`](../../web/src/pages/), [`components/`](../../web/src/components/), [`lib/`](../../web/src/lib/), [`index.css`](../../web/src/index.css), [`vite.config.ts`](../../web/vite.config.ts), [`index.html`](../../web/index.html), [`package.json`](../../web/package.json), [`components.json`](../../web/components.json).

A React single-page app on Firebase Hosting. It reads Firestore live and writes only through `/api`. Map drawing is in [maps](maps.md); the table screen in [table view](table-view.md).

## Boot and routes

`main.tsx` loads the pixel font and `index.css` and renders `App`. `App` waits for `useUser`, then picks a page from `matchRoute` in [`router.tsx`](../../web/src/lib/router.tsx) (a small history router: `usePath`, `navigate`, `Link`).

| Path | Page | Access |
|---|---|---|
| `/` | `CampaignListPage` | Google user |
| `/campaigns/:id` | `CampaignPage` | Google user; rules limit it to the owner |
| `/campaigns/:id/table` | `TablePage`, without the app header | same |
| `/join` | `JoinPage` | anyone |
| `/play/:id` | `PlayPage` | anonymous user with a membership |

For every route but `join` and `play`, a signed-out or anonymous user gets `SignInPage`. The access checks in `App` are navigation only; [`firestore.rules`](../../functions/firestore.rules) and the API enforce access (see [auth](auth.md)). Which paths Hosting serves `index.html` for is set in [`web/firebase.json`](../../web/firebase.json), so a new route needs both.

## Pages

- `CampaignListPage`: the owner's campaigns. Campaigns are created from chat, not here.
- `CampaignPage`: cover, link to the table view, `CampaignBoard` with `dim` fog, `ReadingPaceCard`, `InviteCard` and the owner-only recap (`RecapCard`, remounted by `recapCount`).
- `JoinPage`: takes the token from the URL fragment and clears it (`takeToken`), signs in anonymously, joins and goes to `/play`.
- `PlayPage`: `Member` checks the membership, then `PlayerView` offers `CharacterPicker` and the board with the chosen character highlighted. It is wrapped in `PaceProvider`.
- `CampaignLoader` shows loading or not-found for owner, player and table pages; a denied read and a missing campaign look the same.

`CampaignBoard` composes scene, `MapPanel`, party (`PartyCard`, `CollapsedPartyCard`) and `EventFeed`. It receives only the scene, never the recap. `InviteCard` shows the link and `QrCode` only for the invite created in this session.

## Data layer

- [`data.ts`](../../web/src/lib/data.ts) is the only module that talks to Firebase; tests replace it. `envSchema` validates the `VITE_*` variables and optionally connects the emulators.
- `watch*` functions subscribe and validate each document with the zod schemas of `core` (see [data model](data-model.md)). In lists, invalid documents are skipped with a warning; an invalid single document is an error. `loadOlderEvents` is a one-off read.
- `callApi` sends the ID token to `/api`: `createInvite`, `revokeInvite`, `setReadingPace`, `joinCampaign` (404 gives `undefined`), `chooseCharacter` (409 gives `false`). See [REST API](rest-api.md).
- [`hooks.ts`](../../web/src/lib/hooks.ts) wraps subscriptions as `Loadable<T>` (`loading`, `error`, `ready`). `useLoadable` subscribes once, so a component whose input changes must be remounted with `key`.
- Under a `PaceProvider` some hooks delay live changes (see [table view](table-view.md)).

## Event feed text

[`feed.ts`](../../web/src/lib/feed.ts) turns events into text: `eventText` (full line), `eventSummary` (compact), `eventLine` and `readableDice` (plain words, split for staged reveal), `dieFace`, `rollTone` and `toneClasses`. Map event lines go through `mapEventText` (see [maps](maps.md)).

[`EventFeed.tsx`](../../web/src/components/EventFeed.tsx) shows the latest event and the previous ones, and a history dialog (`EventHistory`) with its own unpaced subscription and paging. On a paced page the history is cut at the newest event the feed has released.

## i18n

[`i18n.ts`](../../web/src/lib/i18n.ts) holds the `Strings` interface, the `en` and `es` dictionaries and `stringsFor` (base language, English fallback). `checkLabel`, `abilityName` and `conditionName` translate server labels. Only `TablePage` provides `StringsContext`; elsewhere `useStrings` yields English, and many owner and player texts are literals.

## Pack themes and sprites

- [`packs.ts`](../../web/src/lib/packs.ts): `usePackTheme` adds `theme-<id>` to the root element; `coverForPack` feeds `PackCover`. Theme ids are `packThemes` in [`content/schema.ts`](../../core/src/content/schema.ts); each non-default one needs its class in `index.css`.
- [`sprites.ts`](../../web/src/lib/sprites.ts) maps game ids to tiles (classes, species, creatures, conditions, event kinds); `characterTile` prefers the chosen portrait. `Sprite` draws a tile with `tileStyle` ([`tiles.ts`](../../web/src/lib/tiles.ts)). Art is under `web/src/assets/kenney/`.
- [`party-text.ts`](../../web/src/lib/party-text.ts) formats conditions, Hit Points, item names and resources. Sheet values come from `deriveSheet` (see [characters](characters.md)).

## UI components and styling

- `components/ui/` holds the base shadcn `card` and `badge`; `components/ui/8bit/` the 8bitcn `card`, `badge`, `button` and `dialog`. `asChildProps` in [`compat.ts`](../../web/src/components/ui/8bit/lib/compat.ts) adapts `asChild` to the UI SDK `render` prop. `components.json` declares the `@8bitcn` registry.
- [`index.css`](../../web/src/index.css) holds the Tailwind v4 theme tokens, the pack theme classes, the animations and the `short` variant. `cn` is in [`utils.ts`](../../web/src/lib/utils.ts).
- Components do not use `uppercase`, because the pixel font lacks accented capitals; [`screen.test.tsx`](../../web/test/screen.test.tsx) enforces it.

## Vite build

`vite.config.ts` defines two virtual modules (typed in [`virtual.d.ts`](../../web/src/virtual.d.ts)) through `virtualModule`:

- `virtual:pack-looks`: only `theme` and `cover` from each `packs/<id>/pack.md`, the cover as a hashed asset.
- `virtual:pack-maps`: every `.json` file of every pack, parsed and unvalidated, so nothing secret may be in one.

It also sets the `@` alias to `src` and the Vitest jsdom setup. `pnpm dev` runs Vite in `emulator` mode. See [build and test](build-and-test.md) and [deploy](deploy.md).
