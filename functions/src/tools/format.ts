import { abilityIdSchema, type CharacterSheet, type DerivedSheet, type DerivedSpell } from "@taleweaver/core"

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

/** The full sheet as readable text for `get_character` and `create_character`. */
export function sheetText(id: string, sheet: CharacterSheet, derived: DerivedSheet): string {
  const lines = [
    `${derived.name} (player ${derived.playerName}, id ${id}): level ${String(derived.level)} ${derived.species.name} ${derived.class.name}, ${derived.background.name} background, ${String(derived.xp)} XP`,
    `${hitPoints(derived)} | Hit Dice ${String(derived.hitDice.remaining)}/${String(derived.hitDice.total)} d${String(derived.hitDice.die)} | AC ${String(derived.armorClass.total)} | speed ${String(derived.speed.walk)} ft${derived.darkvision > 0 ? ` | darkvision ${String(derived.darkvision)} ft` : ""} | proficiency ${signed(derived.proficiencyBonus)} | initiative ${signed(derived.initiative.modifier)} | passive Perception ${String(derived.passivePerception)}`,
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
  ]
  const { weapons, armor, tools } = derived.proficiencies
  lines.push(
    `Proficiencies: weapons ${weapons.join(", ") || "none"}; armor ${armor.join(", ") || "none"}; tools ${tools.join(", ") || "none"}`,
  )
  if (derived.resistances.length > 0) {
    lines.push(`Resistances: ${derived.resistances.join(", ")}`)
  }
  if (derived.attacks.length > 0) {
    lines.push(
      `Attacks: ${derived.attacks
        .map(
          (attack) =>
            `${attack.name} (id ${attack.id}) ${signed(attack.modifier)} to hit, ${attack.damage.dice}${attack.damage.modifier === 0 ? "" : signed(attack.damage.modifier)} ${attack.damage.type}`,
        )
        .join("; ")}`,
    )
  }
  if (derived.spellcasting !== undefined) {
    const { saveDc, attackModifier, slots } = derived.spellcasting
    const slotText = slots
      .map((slot) => `L${String(slot.level)} ${String(slot.remaining)}/${String(slot.max)}`)
      .join(", ")
    lines.push(
      `Spellcasting: save DC ${String(saveDc)}, spell attack ${signed(attackModifier)}${slotText === "" ? "" : `, slots ${slotText}`}`,
    )
  }
  if (derived.spells.length > 0) {
    lines.push(`Spells: ${derived.spells.map(spellText).join(", ")}`)
  }
  if (derived.features.length > 0) {
    lines.push(`Features: ${derived.features.map((feature) => feature.name).join(", ")}`)
  }
  const uses = derived.featureUses.filter((use) => use.max > 0)
  if (uses.length > 0) {
    lines.push(
      `Uses: ${uses.map((use) => `${use.name} (key ${use.id}) ${String(use.remaining)}/${String(use.max)}`).join(", ")}`,
    )
  }
  lines.push(
    `Inventory: ${
      sheet.inventory
        .map(
          (item) =>
            `${item.name} (id ${item.id})${item.quantity > 1 ? ` x${String(item.quantity)}` : ""}${item.equipped ? " [equipped]" : ""}${item.attuned ? " [attuned]" : ""}`,
        )
        .join(", ") || "empty"
    }`,
    `Coins: ${(["pp", "gp", "ep", "sp", "cp"] as const).map((coin) => `${String(sheet.coins[coin])} ${coin}`).join(", ")}`,
    `Conditions: ${conditionsText(derived)}`,
  )
  if (derived.hitPoints.current === 0) {
    const { successes, failures, stable } = derived.deathSaves
    lines.push(`Death saves: ${String(successes)} successes, ${String(failures)} failures${stable ? ", stable" : ""}`)
  }
  lines.push(...derived.notes.map((note) => `Note: ${note}`))
  return lines.join("\n")
}
