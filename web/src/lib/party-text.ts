import { featureUseName, itemName, srdItemName, type DerivedSheet, type InventoryEntry } from "@taleweaver/core"
import type { Strings } from "@/lib/i18n"

/** The active conditions of a character, with Exhaustion as `exhaustion N` when it has a level. */
export const conditionsOf = (derived: DerivedSheet): string[] => [
  ...derived.conditions,
  ...(derived.exhaustion > 0 ? [`exhaustion ${String(derived.exhaustion)}`] : []),
]

/** Hit Points as `HP 5/13 (+3 temp)` in the language of `t`. */
export const hitPointsLine = ({ current, max, temp }: DerivedSheet["hitPoints"], t: Strings): string =>
  `${t.hitPointsShort} ${String(current)}/${String(max)}${temp > 0 ? ` (+${String(temp)} ${t.temporary})` : ""}`

/** The name of an inventory item in the language of `t`; an item the DM renamed keeps its name. */
export function displayItemName(item: Pick<InventoryEntry, "id" | "name" | "srd">, t: Strings): string {
  const srdId = item.srd ?? item.id
  return item.name === srdItemName(srdId) ? itemName(srdId, t.language, item.name) : item.name
}

/** A resource a character can still spend: a spell slot level or a limited-use feature, with the uses left of `max`. */
export interface Resource {
  name: string
  remaining: number
  max: number
}

/** The spell slot levels and limited uses of a character with their names in the language of `t`; those without uses are left out. */
export function resourcesOf(derived: DerivedSheet, t: Strings): Resource[] {
  const slots = (derived.spellcasting?.slots ?? [])
    .filter((slot) => slot.max > 0)
    .map((slot) => ({ name: t.spellsLevel(slot.level), remaining: slot.remaining, max: slot.max }))
  const uses = derived.featureUses
    .filter((use) => use.max > 0)
    .map((use) => ({
      name: featureUseName(use.id, t.language) ?? use.name,
      remaining: use.remaining,
      max: use.max,
    }))
  return [...slots, ...uses]
}
