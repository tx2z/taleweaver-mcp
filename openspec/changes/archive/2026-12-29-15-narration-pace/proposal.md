Issue: tx2z/taleweaver-mcp#15
Approved: 2026-12-29 (revised the same day after the simulated game)

# Proposal

## Why

In the 2026-12-26 game the screens showed every change as soon as the server stored it, while the reader was still telling the story aloud. The reader tells the roll result first, then the consequences, and the decision last, so the screens must follow that order.

## What Changes

- The table view and the player page show live changes after a delay that depends on their kind: rolls about 10 s, character, map, scene and notice changes about 15 s, decisions about 45 s, or as soon as something newer arrives. The owner page stays live.
- An app roll tumbles without its number while it waits; a physical roll appears directly with its number.
- The owner page gets a "Reading pace" control (slow, normal, fast), stored in the campaign, that scales the three delays.
- Decisions show in a band with the question and the numbered options in the rest, scene and combat screens. The full-screen decision is removed; only rolls are full screen.
- The DM guide tells the agent to call `ask` first and then write the whole narration as its final message.

## Capabilities

### New Capabilities

- `narration-pace`: when the shared screens show what happens in the game, and the control that adjusts it.
- `table-decisions`: how the table view shows the decision a player has to take, and when the agent sends it.

### Modified Capabilities

None.

## Impact

- `core`: the campaign document gets a reading pace.
- `functions`: one new owner route in the web API; the DM guide, inside its current size budget.
- `web`: live data of the table and player pages, roll reveal, decision band, owner page control.
- `docs/DESIGN.md`, section 9, phase 5.

## Out of scope

- Tapping the screen to show pending changes at once.
- Voice detection, or the agent signalling when to show something.
- A separate setting for each delay or each screen.

## Compatibility impact

Additive: campaigns stored without a reading pace read as normal. No Firestore rule changes.
