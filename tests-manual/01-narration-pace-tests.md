# Narration pace tests

## Test environment

`make dev-stack`, app origin `http://localhost:5080`, project `demo-taleweaver-api`. An emulator owner with a campaign of three characters, created through the local MCP endpoint. Stop the stack at the end.

## Happy path

### Case 1: A decision on a map

**Preconditions**: a map in play and the table view open at 1920x1080.

**Steps**:
1. Send an `ask` with three long options.
2. Wait 45 seconds.
3. Repeat at 1366x1024 and at 1024x1366 (portrait).

**Expected**: the band, the map and every character card are readable and nothing overlaps or is cut; no console errors.

**Scenario**: table-decisions/Decision on a map

**Result**: Passed

### Case 2: A decision in combat

**Preconditions**: a combat running and the table view open at 1920x1080.

**Steps**:
1. Send an `ask` with three long options.
2. Wait 45 seconds.

**Expected**: the band, the turn order, the map and the Hit Points panels are readable together; no console errors.

**Scenario**: table-decisions/Decision on a map

**Result**: Passed

### Case 3: An app roll

**Preconditions**: the table view open outside combat.

**Steps**:
1. Make a check with app dice.

**Expected**: the die tumbles at once without a readable number and lands after 10 seconds; no console errors.

**Scenario**: narration-pace/App roll

**Result**: Passed

## Cleanup

Stop the stack.
