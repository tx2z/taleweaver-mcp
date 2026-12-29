# Tasks

## 1. Reading pace in core and API

- [x] 1.1 Add `readingPace` to the campaign document; core test: a stored campaign without it reads as normal (R: Reading pace control)
- [x] 1.2 Add the owner route; API tests: owner stores each value and repeats one, player and other owner rejected, unknown value rejected (R: Only the owner changes the pace)

## 2. Paced screens

- [x] 2.1 Add the release queue; tests with fake timers for the three delays (R: Delay by kind of change), order (R: Order of arrival), an answered decision (R: Answered decision), first snapshot (R: Current state on opening) and the factors, including a change while open (R: Reading pace control)
- [x] 2.2 Use it in the table and player pages; tests: card and notice change together (R: Delay by kind of change), owner page unchanged (R: Live owner page)
- [x] 2.3 Tumble until the release; tests: app roll shows no number before it, physical roll stays hidden (R: Rolling while waiting)
- [x] 2.4 Add the control to the owner page; tests: saves the value, shows an error and the pace in force when it fails (R: Reading pace control)

## 3. Decisions

- [x] 3.1 Add the band to the three screens and delete the overlay; tests per screen (R: Decision band), no full-screen decision (R: Full screen only for rolls), next event and 2 minutes (R: End of a decision)
- [x] 3.2 Update the DM guide inside its budget; functions test on the `start_session` text (R: Whole narration after asking)

## 4. Integration

- [x] 4.1 Update `docs/DESIGN.md` section 9, phase 5; verify it matches both specs
- [x] 4.2 Play a simulated local game (roll, combat, exploration, decision), record tool call, end of text and reading time at 150 words per minute, and adjust the constants in the specs and the code if they do not fit (R: Delay by kind of change)
- [x] 4.3 Run `tests-manual/01-narration-pace-tests.md`; every case Passed
