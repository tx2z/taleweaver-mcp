# Table view

Source files: [`web/src/pages/TablePage.tsx`](../../web/src/pages/TablePage.tsx); components `RestScreen`, `SceneScreen`, `CombatScreen`, `NoticeColumn`, `RollOverlay`, `OverlayFrame`, `D20Die`, `DecisionBand`, `PortraitGallery`, `ReadingPaceCard` in [`web/src/components/`](../../web/src/components/); `screen`, `scene`, `pace`, `reveal`, `overlay`, `notices`, `combat` in [`web/src/lib/`](../../web/src/lib/).

The full-screen TV layout of a campaign at `/campaigns/:id/table`, in the campaign language (`StringsContext`). Behaviour is specified in [narration pace](../../openspec/specs/narration-pace/spec.md) and [table decisions](../../openspec/specs/table-decisions/spec.md).

## Composition

`TablePage` wraps everything in `PaceProvider`. `TableScreen` subscribes to characters, `useCampaignMap` and `useEvents` (`EVENTS_READ` events), derives one `Reveal` with `useReveal`, and renders nothing while the map is loading. It lays out a header (name, `sceneText`, `DecisionBand`), the mode area, `NoticeColumn` and, over all, `RollOverlay`.

`screenMode` ([`screen.ts`](../../web/src/lib/screen.ts)) picks the mode from the data alone:

| Mode | When | Shows |
|---|---|---|
| `combat` | loaded map with `combat` | `CombatBoard` |
| `scene` | other loaded map, or a map that failed to load | `SceneScreen`: cropped `MapScreen`, party zone names (`partyZones`), `CompactPartyCard`s |
| `rest` | no map | `RestScreen`: full cards, plus `PortraitGallery` while `recapCount` is 0 |

`sceneWindow` crops to the revealed zones the party stands in, or all revealed zones.

## Pace queue ([`pace.ts`](../../web/src/lib/pace.ts))

`createPaceQueue` is one FIFO per page. Each entry is due after `PACE_DELAY_MS[kind]` times `PACE_FACTOR[readingPace]` and never runs before an earlier one. `releaseNow` flushes an entry and all before it. `PaceContext` is `null` outside `PaceProvider` (the owner page), where nothing is delayed. `PlayPage` uses the same queue.

[`hooks.ts`](../../web/src/lib/hooks.ts) feeds the queue; the first value of each subscription is immediate:

- `pacedEvents`: each new event waits on its own, kind from `eventKind` (`roll` for check and roll, `decision` for ask, else `other`). A held decision is released when a newer event arrives. It also reports `tumbling`, the oldest held app roll newer than every shown event.
- `paced`: characters and map, as `other`.
- `pacedScene`: only `currentScene` of the campaign is held; the rest is live, and `readingPace` is applied to the queue from here.

The owner sets the pace with `ReadingPaceCard`, which calls `setReadingPace` (see [REST API](rest-api.md)).

## Roll reveal ([`reveal.ts`](../../web/src/lib/reveal.ts))

`useReveal` reveals one roll at a time: `rolling` (`ROLL_DURATION_MS`), `total` (`OUTCOME_DELAY_MS`), `outcome` (`OUTCOME_HOLD_MS`), `done`.

- On a paced page a released roll, and on any page a physical roll, starts at `total`.
- While no reveal is running, the `tumbling` roll heads the list in `rolling`, so an app roll tumbles during its delay (`isAppRoll`).
- `latestEvents` gives the event shown in full; a roll being revealed stays there until its hold ends.

The same hook drives `EventFeed` (see [web app](web-app.md)).

## Overlay and decision band ([`overlay.ts`](../../web/src/lib/overlay.ts))

- `rollOverlay` returns the revealing roll unless it started during combat; `RollOverlay` then covers the screen with `D20Die`s, sum, DC and verdict inside `OverlayFrame` (draining bar).
- The decision (`ask` event) never covers the screen; `DecisionBand` sits in the header with the options and "something else".
- `rest`: `spotlightAsk`, the latest `ask` among the events shown.
- `scene` and `combat`: `useShownAsk`, only while the `ask` is the event shown in full, for at most `DECISION_BAND_MS`. A decision already stored when the page opens gets only the time left since `createdAt`.

## Notices ([`notices.ts`](../../web/src/lib/notices.ts))

`NoticeColumn` shows up to `NOTICES_SHOWN` notices, newest first, older ones fading; the newest shows the die and is staged while its roll reveals.

- `noticeFor` writes plain localized words from structured event fields; `legacyText` reads stored change text when the fields are missing.
- `ask` events and map events that neither load a map nor reveal a zone give no notice.
- `noticesFor` merges equal XP gains of different characters within `XP_GROUP_MS`.
- `mapLabels` in `screen.ts` localizes map and zone names.

## Combat screen

[`CombatScreen.tsx`](../../web/src/components/CombatScreen.tsx) (`CombatBoard`) shows round, turn, order strip, the map and `Panel`s of foes, neutrals and heroes with `HpLine`s (shake on damage), then `LastActionBox`. From [`combat.ts`](../../web/src/lib/combat.ts):

- `combatants`: tokens in turn order on revealed cells; party values from the sheets, creature values from the tokens.
- `combatWindow`: the map crop around those tokens plus `FOCUS_PADDING`.
- `lastAction`: the latest attack roll among the shown events and the first damage after it, from `map` `hits` or a `character_change`. The box is not staged.

Rolls in combat appear in the notice column and this box, not as an overlay. Map rules are in [maps](maps.md).
