# Design

## Context

The table and player pages subscribe to four Firestore sources (campaign, characters, map, events) through the hooks of `web/src/lib/hooks.ts`. A tool call writes the event and the changed document together, but they arrive through different subscriptions. `web/src/lib/reveal.ts` stages a roll from its arrival.

## Goals / Non-Goals

**Goals:** one owner for the delays, so a card, the map and its notice never disagree.

**Non-Goals:** no server-side timing; the server stores and sends as today.

## Decisions

- **One release queue per page** (`web/src/lib/pace.ts`), given to the hooks through a React context by the table and player pages. Without the context the hooks are live, which is the owner page. Alternative: a delay in each component; rejected, because order across sources would break.
- **Release time** of a snapshot: `max(now + delay(kind) * factor, release time of the previous one)`. The first snapshot of each source is released at once. An events snapshot queues one release per new event, oldest first, each with its own kind; the other sources are always "other". The history dialog is not queued: it ends at the newest event shown.
- **Constants:** 10 000, 15 000 and 45 000 ms; factors 1.5, 1 and 0.6. They live together in `pace.ts` so the measurement task changes one place.
- **Tumbling:** the queue exposes the oldest app roll still waiting. The reveal uses it for its `rolling` stage, which ends at the release instead of after a fixed 2 s; `total` and `outcome` keep their timing. The live owner page keeps the 2 s.
- **Pace itself is never delayed:** the campaign snapshot applies `readingPace` on arrival and delays only the scene.
- **Storage:** `readingPace: "slow" | "normal" | "fast"`, default `normal`, in `campaignSchema`.
- **API:** `PUT /api/campaigns/:campaignId/reading-pace` with `{ "pace": ... }`; 204, or the existing 400, 401, 403 and 404 answers.
- **Band:** one component used by the three screens; `DecisionOverlay` is deleted.
- **`ask` before the narration:** in the simulated games (Claude Code, Sonnet), narration written before a tool call reached the reader in 3 of 8 turns with a decision, the rest only as a short reasoning summary; with `ask` first it did in 7 of 7. The final text came 2.6 to 5.8 s after `ask`, with about 135 words, 54 s of reading at 150 words per minute, and the question at the end.
- **Measured rolls and consequences:** the reader says a roll's result 9 to 12 s after the call, and a hit's damage about 13 s after it.
- **Guide size:** `start_session` is a few characters under its 17 000 budget, so the new sentence replaces the current one about `ask` and other wording is trimmed. The budget does not change.

## Risks / Trade-offs

- [A long narration outlasts the delays] → the pace control; the order still holds.
- [An answered decision shows for a moment before the next event replaces it] → accepted: a tumbling roll hides it on a map.
- [Longer narrations than the first measurements] → in the last games, with the final guide, `ask` came first in 3 of 3 turns with a decision, but the narrations had 193 to 254 words: the band then shows before the reader reaches the question. The slow pace or shorter narrations help.
- [A turn that rolls and then calls more tools] → its text can start 10 s after the roll, so the number shows as the text arrives.
- [The app players use may order text and tools differently from Claude Code] → `ask` first is safe in both; the pace control covers the timing.
- [A background tab slows timers] → the changes show late, never early.

## Post-deploy

1. The operator deploys the functions, then the web: the control needs the new route.
