import {
  abilityIdSchema,
  notableItems,
  type CharacterSheet,
  type DerivedSheet,
  type DerivedSpell,
  type InventoryEntry,
} from "@taleweaver/core"
import { z } from "zod"

export const signed = (value: number): string => (value >= 0 ? `+${String(value)}` : String(value))

const abilityOrder = abilityIdSchema.options

function abilityLine(derived: DerivedSheet): string {
  return abilityOrder
    .map(
      (id) => `${id.toUpperCase()} ${String(derived.abilities[id].score)} (${signed(derived.abilities[id].modifier)})`,
    )
    .join(", ")
}

function hitPoints(derived: DerivedSheet): string {
  const { current, max, temp } = derived.hitPoints
  return `HP ${String(current)}/${String(max)}${temp > 0 ? ` (+${String(temp)} temp)` : ""}`
}

const conditionsText = (derived: DerivedSheet): string => {
  const list = [...derived.conditions, ...(derived.exhaustion > 0 ? [`exhaustion ${String(derived.exhaustion)}`] : [])]
  return list.length === 0 ? "none" : list.join(", ")
}

/** One line per party member for `start_session`. */
export function partyLine(id: string, derived: DerivedSheet): string {
  return [
    `${derived.name} (player ${derived.playerName}, id ${id}): ${derived.species.name} ${derived.class.name} ${String(derived.level)}`,
    hitPoints(derived),
    `AC ${String(derived.armorClass.total)}`,
    abilityLine(derived),
    `initiative ${signed(derived.initiative.modifier)}`,
    `conditions: ${conditionsText(derived)}`,
  ].join(" | ")
}

/**
 * Wraps text written by users (campaign name, recap, scene, character names) so the AI treats it as game data.
 * The delimiter tags inside the text are dropped so it cannot close its own block.
 */
export function gameData(text: string): string {
  return `<game-data>${text.replaceAll(/<\/?game-data>/gi, "")}</game-data>`
}

function spellText(spell: DerivedSpell): string {
  const details = [
    `id ${spell.id}`,
    spell.level === 0 ? "cantrip" : `level ${String(spell.level)}`,
    ...(spell.attack === undefined ? [] : [`${spell.attack.type} attack ${signed(spell.attack.modifier)}`]),
    ...(spell.save === undefined ? [] : [`${spell.save.toUpperCase()} save DC ${String(spell.saveDc)}`]),
  ]
  return `${spell.name} (${details.join(", ")})`
}

/** Parts of the character sheet `get_character` can return; leaving them out returns all of them. */
export const sheetSections = [
  "summary",
  "abilities",
  "attacks",
  "spells",
  "features",
  "inventory",
  "conditions",
] as const
export const sheetSectionSchema = z.enum(sheetSections)
export type SheetSection = z.infer<typeof sheetSectionSchema>

interface SheetParts {
  id: string
  sheet: CharacterSheet
  derived: DerivedSheet
}

const coinTypes = ["pp", "gp", "ep", "sp", "cp"] as const

type FeatureUse = DerivedSheet["featureUses"][number]
type SpellSlot = NonNullable<DerivedSheet["spellcasting"]>["slots"][number]

const itemText = (item: InventoryEntry): string =>
  `${item.name} (id ${item.id})${item.quantity > 1 ? ` x${String(item.quantity)}` : ""}${item.equipped ? " [equipped]" : ""}${item.attuned ? " [attuned]" : ""}`

const slotLabel = (slot: SpellSlot): string => `L${String(slot.level)} ${String(slot.remaining)}/${String(slot.max)}`

const useText = (use: FeatureUse): string => `${use.name} (key ${use.id}) ${String(use.remaining)}/${String(use.max)}`

const coinText = (sheet: CharacterSheet): string[] =>
  coinTypes.filter((coin) => sheet.coins[coin] > 0).map((coin) => `${String(sheet.coins[coin])} ${coin}`)

function summaryLines({ id, derived }: SheetParts): string[] {
  return [
    `${derived.name} (player ${derived.playerName}, id ${id}): level ${String(derived.level)} ${derived.species.name} ${derived.class.name}, ${derived.background.name} background, ${String(derived.xp)} XP`,
    `${hitPoints(derived)} | Hit Dice ${String(derived.hitDice.remaining)}/${String(derived.hitDice.total)} d${String(derived.hitDice.die)} | AC ${String(derived.armorClass.total)} | speed ${String(derived.speed.walk)} ft${derived.darkvision > 0 ? ` | darkvision ${String(derived.darkvision)} ft` : ""} | proficiency ${signed(derived.proficiencyBonus)} | initiative ${signed(derived.initiative.modifier)} | passive Perception ${String(derived.passivePerception)}`,
  ]
}

function abilityLines({ derived }: SheetParts): string[] {
  const { weapons, armor, tools } = derived.proficiencies
  return [
    `Abilities: ${abilityLine(derived)}`,
    `Saving throws: ${abilityOrder
      .map((ability) => {
        const save = derived.savingThrows[ability]
        return `${ability.toUpperCase()} ${signed(save.modifier)}${save.proficient ? "*" : ""}`
      })
      .join(", ")} (* proficient)`,
    `Skills: ${derived.skills
      .map((skill) => `${skill.name} ${signed(skill.modifier)}${skill.proficiency === "none" ? "" : "*"}`)
      .join(", ")} (* proficient)`,
    `Proficiencies: weapons ${weapons.join(", ") || "none"}; armor ${armor.join(", ") || "none"}; tools ${tools.join(", ") || "none"}`,
  ]
}

function attackLines({ derived }: SheetParts): string[] {
  return derived.attacks.length === 0
    ? []
    : [
        `Attacks: ${derived.attacks
          .map(
            (attack) =>
              `${attack.name} (id ${attack.id}) ${signed(attack.modifier)} to hit, ${attack.damage.dice}${attack.damage.modifier === 0 ? "" : signed(attack.damage.modifier)} ${attack.damage.type}${attack.missingAmmunition === undefined ? "" : ` (${attack.missingAmmunition})`}`,
          )
          .join("; ")}`,
      ]
}

function spellLines({ derived }: SheetParts): string[] {
  const lines: string[] = []
  if (derived.spellcasting !== undefined) {
    const { saveDc, attackModifier, slots, spellbook } = derived.spellcasting
    const slotText = slots.map(slotLabel).join(", ")
    lines.push(
      `Spellcasting: save DC ${String(saveDc)}, spell attack ${signed(attackModifier)}${slotText === "" ? "" : `, slots ${slotText}`}`,
    )
    if (spellbook.length > 0) {
      lines.push(`Spellbook (spells it can prepare; the prepared ones are under Spells): ${spellbook.join(", ")}`)
    }
  }
  if (derived.spells.length > 0) {
    lines.push(`Spells: ${derived.spells.map(spellText).join(", ")}`)
  }
  return lines
}

function featureLines({ derived }: SheetParts): string[] {
  const lines: string[] = []
  if (derived.features.length > 0) {
    lines.push(`Features: ${derived.features.map((feature) => feature.name).join(", ")}`)
  }
  const uses = derived.featureUses.filter((use) => use.max > 0)
  if (uses.length > 0) {
    lines.push(`Uses: ${uses.map(useText).join(", ")}`)
  }
  return lines
}

function inventoryLines({ sheet }: SheetParts): string[] {
  return [
    `Inventory: ${sheet.inventory.map(itemText).join(", ") || "empty"}`,
    `Coins: ${coinTypes.map((coin) => `${String(sheet.coins[coin])} ${coin}`).join(", ")}`,
  ]
}

function conditionLines({ derived }: SheetParts): string[] {
  const lines = derived.resistances.length > 0 ? [`Resistances: ${derived.resistances.join(", ")}`] : []
  lines.push(`Conditions: ${conditionsText(derived)}`)
  if (derived.hitPoints.current === 0) {
    const { successes, failures, stable } = derived.deathSaves
    lines.push(`Death saves: ${String(successes)} successes, ${String(failures)} failures${stable ? ", stable" : ""}`)
  }
  lines.push(...derived.notes.map((note) => `Note: ${note}`))
  return lines
}

const sectionLines: Record<SheetSection, (parts: SheetParts) => string[]> = {
  summary: summaryLines,
  abilities: abilityLines,
  attacks: attackLines,
  spells: spellLines,
  features: featureLines,
  inventory: inventoryLines,
  conditions: conditionLines,
}

/**
 * The sheet as readable text for `get_character` and `create_character`: the requested sections in a fixed order,
 * or all of them. Without the summary, the first line still names the character.
 */
export function sheetText(
  id: string,
  sheet: CharacterSheet,
  derived: DerivedSheet,
  sections: readonly SheetSection[] = sheetSections,
): string {
  const parts = { id, sheet, derived }
  const wanted = sheetSections.filter((section) => sections.includes(section))
  const lines = wanted.flatMap((section) => sectionLines[section](parts))
  return (wanted.includes("summary") ? lines : [`${derived.name} (id ${id})`, ...lines]).join("\n")
}

/**
 * One compact line with what a character carries and has left, using the sheet's own item, spell slot and feature use
 * formats: notable items and the `touched` ones, coins, spell slots and limited uses.
 */
export function carryLine(
  sheet: CharacterSheet,
  derived: DerivedSheet,
  touched: ReadonlyMap<string, string> = new Map(),
): string {
  const notable = notableItems(sheet)
  const gone = [...touched].filter(([id]) => !sheet.inventory.some((item) => item.id === id))
  const items = [
    ...sheet.inventory.filter((item) => notable.includes(item) || touched.has(item.id)).map(itemText),
    ...gone.map(([id, name]) => `${name} (id ${id}) x0`),
  ]
  const slots = (derived.spellcasting?.slots ?? []).map(slotLabel)
  const uses = derived.featureUses.filter((use) => use.max > 0).map(useText)
  return `${derived.name} carries: ${items.join(", ") || "no notable items"} | coins: ${coinText(sheet).join(", ") || "none"} | left: ${[...slots, ...uses].join(", ") || "none"}`
}

/** Display name of a language code, e.g. `English (en)`. */
export function languageLabel(code: string): string {
  const name = new Intl.DisplayNames(["en"], { type: "language" }).of(code)
  return name === undefined || name === code ? code : `${name} (${code})`
}
