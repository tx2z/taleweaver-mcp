# narration-pace Specification

## Purpose
The shared screens (the table view and the player page) follow the order and the speed at which a person reads the narration aloud, instead of showing each change when the server stores it.

## Requirements

### Requirement: Delay by kind of change

The table view and the player page SHALL show each live change after a delay counted from its arrival at the page. At the normal pace the delay MUST be 10 seconds for a roll or check, 45 seconds for a decision, and 15 seconds for any other change of events, characters, map or scene.

#### Scenario: A roll

- **WHEN** a check with a result arrives at the normal pace
- **THEN** its number shows 10 seconds later and not before

#### Scenario: A consequence

- **WHEN** a character loses Hit Points at the normal pace
- **THEN** the card and the notice both show the loss 15 seconds later

#### Scenario: A decision

- **WHEN** a decision arrives at the normal pace
- **THEN** it shows 45 seconds later

### Requirement: Order of arrival

The table view and the player page MUST NOT show a change before one that arrived earlier. A change whose delay ends sooner SHALL wait until the earlier ones show.

#### Scenario: A second roll right after damage

- **WHEN** damage arrives and another roll arrives 2 seconds later
- **THEN** the number of the roll shows no earlier than the damage

### Requirement: Answered decision

A decision that is still waiting when a newer event arrives has been answered: it and everything waiting before it SHALL show at once, and the newer event SHALL wait only its own delay.

#### Scenario: Quick answer

- **WHEN** a decision is waiting and a roll arrives 5 seconds after it
- **THEN** the number of the roll shows 10 seconds after the roll arrived

### Requirement: Rolling while waiting

While an app roll waits for its delay, the screen that shows it SHALL display its die tumbling from the moment it arrives, or from the end of the roll being revealed at that moment, without its number, total or outcome. With several waiting, the oldest one tumbles. A roll made with physical dice SHALL stay hidden until its delay ends and then appear with its number.

#### Scenario: App roll

- **WHEN** an app roll arrives outside combat while no other roll is being revealed
- **THEN** the table view covers the screen with the tumbling die at once and no result can be read until the delay ends

#### Scenario: Physical roll

- **WHEN** a roll with the player's own dice arrives
- **THEN** nothing shows until its delay ends, and then its number shows without tumbling

### Requirement: Current state on opening

Opening or reloading the table view or the player page SHALL show the current state at once, without delay. Only changes that arrive afterwards are delayed.

#### Scenario: Reload during a game

- **WHEN** the table view is reloaded while changes are waiting
- **THEN** it shows the latest stored state immediately

### Requirement: Live owner page

The owner page SHALL show every change when it arrives, without these delays.

#### Scenario: Damage on the owner page

- **WHEN** a character loses Hit Points
- **THEN** the owner page shows it at once

### Requirement: Reading pace control

The owner page SHALL offer a reading pace with the values slow, normal and fast, stored in the campaign; a campaign without one uses normal. Slow MUST multiply the three delays by 1.5 and fast by 0.6. A new pace SHALL apply on every open screen to the changes that arrive after it.

#### Scenario: Change during a game

- **WHEN** the owner selects slow while the table view is open
- **THEN** the next roll shows its number 15 seconds after it arrives, without reloading

#### Scenario: Change not saved

- **WHEN** the pace cannot be stored
- **THEN** the owner page says so and shows the pace that is still in force

### Requirement: Only the owner changes the pace

The server SHALL accept a reading pace only from the campaign's owner and only one of the three values. Sending the same value again MUST leave the campaign unchanged.

#### Scenario: Another user

- **WHEN** a player or another owner sends a pace for the campaign
- **THEN** the request is rejected and the pace does not change

#### Scenario: Unknown value

- **WHEN** the owner sends a value other than slow, normal or fast
- **THEN** the request is rejected as invalid and the pace does not change
