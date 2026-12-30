# table-decisions Specification

## Purpose
The table view shows the decision a named player has to take without hiding the map and the cards the players need to take it.

## Requirements

### Requirement: Decision band

The table view SHALL show a decision in a band with the player's name, the question and the numbered options, with "something else" as the last one, in the rest, scene and combat screens. The map and the character cards, or in combat the Hit Points panels, MUST stay visible.

#### Scenario: Decision on a map

- **WHEN** a decision shows while a map is in play
- **THEN** the band and the map with the character cards, or the Hit Points panels in combat, are visible together

### Requirement: Full screen only for rolls

Only a roll SHALL cover the whole table view. A decision MUST NOT cover it.

#### Scenario: Decision after a roll

- **WHEN** a decision shows after a full-screen roll has ended
- **THEN** the decision appears in the band

### Requirement: End of a decision

In the scene and combat screens the band SHALL disappear when the next event shows or 2 minutes after it appeared, whichever comes first. In the rest screen it SHALL stay until a newer decision replaces it or 20 newer events have arrived. On opening the page, the 2 minutes count from when the decision was made.

#### Scenario: The player answers

- **WHEN** the band is visible on a map and the next event shows
- **THEN** the band disappears

#### Scenario: Reload after it expired

- **WHEN** the table view is opened on a map 3 minutes after the last event, a decision
- **THEN** the band does not show

#### Scenario: Nobody answers

- **WHEN** 2 minutes pass on a map without another event
- **THEN** the band disappears

### Requirement: Whole narration after asking

The DM guide SHALL tell the agent to call `ask` first and then to write the whole narration as its final message, ending with the same question and options.

#### Scenario: Guide sent to the agent

- **WHEN** the agent starts a session
- **THEN** the guide it receives says to call `ask` first and then write the whole narration
