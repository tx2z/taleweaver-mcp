# Characters

Sources: [core/src/character/](../../core/src/character/), [core/src/srd/](../../core/src/srd/), [abilities.ts](../../core/src/abilities.ts), [names.ts](../../core/src/names.ts).

All of this is pure code in `core`. The function calls it from [tools/characters.ts](../../functions/src/shell/tools/characters.ts) ([mcp-tools.md](mcp-tools.md)); the web derives sheets with the same code ([web-app.md](web-app.md)). Storage is in [data-model.md](data-model.md).

## Stored sheet and derived sheet

- `characterSheetSchema` ([sheet.ts](../../core/src/character/sheet.ts)) stores player choices and play state: species, class, background, scores, picks, current and temporary HP, death saves, conditions, inventory, coins, expended uses and slots.
- `deriveSheet` ([derive.ts](../../core/src/character/derive.ts)) computes the rest as a `DerivedSheet` (`derivedSheetSchema`, [derived.ts](../../core/src/character/derived.ts)): modifiers, AC, attacks, skills, HP maximum, spell slots, use maxima, sources of Advantage, notes. Each modifier keeps labeled `parts` ([parts.ts](../../core/src/character/parts.ts)).
- Derivation runs in three steps: `resolveSheet` ([resolve.ts](../../core/src/character/resolve.ts)) looks up every id and checks the picks; `activeEffects` and `foldEffects` ([effects.ts](../../core/src/character/effects.ts)) collect passive effects; `build` computes the values.
- `deriveSheet` fails on an unknown id, an invalid pick, a stored value that breaks an invariant (`invariantProblems`) or a stale `featureUses` key. `deriveSheetCollecting` instead gathers the invalid picks, for creation.

## SRD tables

`core/src/srd/` holds typed data only: `classes`, `species`, `backgrounds`, `feats`, `spells`, `spellLists`, equipment (`weapons`, `armor`, `equipmentGear`, `ammunitionGear`), `magicItems`, `conditions`, `skills`, `levelXpThresholds`, `abilityScoreGeneration`. [lookup.ts](../../core/src/character/lookup.ts) indexes them by id, and `unknownId` builds errors that list the valid ids. Rules prose for the model is separate, in `rules/` ([content.md](content.md)).

Mechanics the engine applies are `effectSchema` entries ([srd/effects.ts](../../core/src/srd/effects.ts)) attached to traits, features, feats and items. A new effect type needs a case in `foldEffects`, or in the handler that acts on it. Condition mechanics are code, not data: `conditionRules` ([condition-rules.ts](../../core/src/character/condition-rules.ts)).

`abilityModifier` and `proficiencyBonus` live in [abilities.ts](../../core/src/abilities.ts). `localizedName` ([names.ts](../../core/src/names.ts)) picks a display name by language; SRD Spanish names are in [names-es.ts](../../core/src/srd/names-es.ts) and [item-names.ts](../../core/src/srd/item-names.ts).

## Creation and picks

`createCharacter` ([creation.ts](../../core/src/character/creation.ts)) takes `createCharacterInputSchema` and returns a level 1 sheet: it validates score generation and the background increase, adds the fixed starting equipment (`startingInventory`, armor and shields equipped), sets HP to the derived maximum and numbers every problem found in one message. Pick validators (feat, species, feature choice, weapon mastery, spell) are in [picks.ts](../../core/src/character/picks.ts); `validateSpellPicks` takes a mode (`creation`, `level-up`, `change`).

The `create_character` tool adds what needs the party: a unique name and a portrait no other character has. `Store.addCharacter` enforces the name.

## Change pipeline

`update_character` sends a list of changes; `applyChanges` ([changes.ts](../../core/src/character/changes.ts)) applies them inside `Store.updateCharacter`.

1. `changeSchema` ([change-schema.ts](../../core/src/character/change-schema.ts)) is the discriminated union of change types, at most `MAX_CHANGES` per call.
2. `applyOne` dispatches to a handler that returns a new sheet and a readable `text` (`ChangeContext`, `Applied` in [change-support.ts](../../core/src/character/change-support.ts)).
3. The sheet is re-derived after each change. Any failure rejects the whole list. A dead character (`isDead`) accepts none.
4. `changeDetail` ([change-detail.ts](../../core/src/character/change-detail.ts)) adds structured `amount`, `ref` and `name`, read from the sheet before and after, so clients can phrase the event in any language. `changeSummarySchema` is what the `character_change` event stores.

A new change type touches `changeSchema`, `applyOne` and `changeDetail`.

| Area | Owner | Behaviour |
|---|---|---|
| Hit points, death saves | [hit-points.ts](../../core/src/character/hit-points.ts) | `applyDamage` (resistance, temporary HP, massive damage, drop-to-one trait), `applyHeal`, `applyTempHp`, `applyDeathSave`, `applyStabilize` |
| Conditions, exhaustion | [changes.ts](../../core/src/character/changes.ts) | `conditionChange` adds or removes; `exhaustionChange` is a level from 0 to 6, 6 is death |
| Rests | [rests.ts](../../core/src/character/rests.ts) | `applyShortRest` (Hit Dice, short rest uses), `applyLongRest`; both need HP above 0 |
| Resources | [resources.ts](../../core/src/character/resources.ts) | Coins, XP, feature uses (healing features roll and heal), spell slots, Arcane Recovery, `set_spells` |
| Level up | [level-up.ts](../../core/src/character/level-up.ts) | `applyLevelUp`: XP threshold, subclass, new choices and spells, fixed HP gain; `levelXpThresholds` stops at level 3 |
| Inventory | [inventory.ts](../../core/src/character/inventory.ts) | Add, remove, equip, attune; equip and attunement limits are checked by `resolveInventory` |

Expended uses are keyed in `featureUses` by feature id, `lineage:<spell>`, `magic-initiate:<list>:<spell>` or `item:<inventory id>` (`itemUseId`).

## Spells

`deriveSpells` ([derive-spells.ts](../../core/src/character/derive-spells.ts)) merges class spells (chosen plus subclass always-prepared) with lineage and feat spells, each with its own ability, DC and attack. The sheet stores only the picks (`characterSpellsSchema`); `mergeSpells` replaces the lists a change sends.

## Checks, portraits, summaries

- `buildD20Input` ([check.ts](../../core/src/character/check.ts)) turns a check request into a d20 test ([dice.md](dice.md)); `matchingRollEffects` ([roll-effects.ts](../../core/src/character/roll-effects.ts)) picks the Advantage and Disadvantage sources, using [proficiency.ts](../../core/src/character/proficiency.ts) for training.
- `PORTRAITS` ([portraits.ts](../../core/src/character/portraits.ts)) is the gallery; the number is stored as `portrait`, `portraitIndex` maps it to a tile, and `freePortraits` and `randomPortrait` handle assignment.
- `partyLevel` and `isDying` ([party.ts](../../core/src/character/party.ts)), `notableItems` and `isStoryItem` ([notable-items.ts](../../core/src/character/notable-items.ts)) serve summaries.
