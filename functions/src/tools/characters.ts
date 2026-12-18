import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { applyChanges, changesSchema, createCharacter, createCharacterInputSchema, isDying } from "@taleweaver/core"
import { ToolError } from "../errors.js"
import {
  campaignIdField,
  characterField,
  derive,
  registerTool,
  requireCampaign,
  resolveCharacter,
  type ToolContext,
} from "./context.js"
import { z } from "zod"
import { carryLine, gameData, partyLine, sheetSectionSchema, sheetText } from "./format.js"

/** Changes that alter items, coins, spell slots or limited uses, so the carry line is worth repeating. */
const carryChangeTypes: ReadonlySet<string> = new Set([
  "item_add",
  "item_remove",
  "equip",
  "unequip",
  "attune",
  "unattune",
  "coins",
  "use_feature",
  "restore_feature",
  "spend_slot",
  "arcane_recovery",
  "short_rest",
  "long_rest",
  "level_up",
])

export function registerCharacterTools(server: McpServer, ctx: ToolContext): void {
  registerTool(server, {
    name: "create_character",
    title: "Create a character",
    description:
      "Create a level 1 character from SRD choices (species, background, class, ability scores, skills, spells). Reports every problem it can find in one pass: fix them all and resend the complete sheet.",
    input: {
      campaign_id: campaignIdField,
      sheet: createCharacterInputSchema.describe("The character's choices."),
    },
    run: async (args, uid) => {
      const campaign = await requireCampaign(ctx, uid, args.campaign_id)
      const created = createCharacter(args.sheet)
      if (!created.ok) {
        throw new ToolError(created.error.message)
      }
      const sheet = created.value
      const derived = derive(sheet)
      const createdAt = ctx.now()
      const record = await ctx.store.addCharacter(
        campaign.id,
        sheet,
        (characterId) => ({
          type: "character_change",
          createdAt,
          payload: {
            characterId,
            characterName: sheet.name,
            changes: [
              { type: "create", text: `${sheet.name} created: ${derived.species.name} ${derived.class.name} 1` },
            ],
          },
        }),
        createdAt,
      )
      if (record === undefined) {
        throw new ToolError(
          `A character named "${sheet.name}" already exists in this campaign. Names must be unique: choose another name.`,
        )
      }
      return `${sheetText(record.id, sheet, derived)}\nNext: show the sheet to the player and explain the key numbers simply; create the next character; after the last one, go on with the next step of the start_session script.`
    },
  })

  registerTool(server, {
    name: "get_character",
    title: "Get a character sheet",
    description:
      "Get a character sheet with derived values. Use it whenever a decision depends on the sheet or you are unsure what a character has. Ask only for the sections you need with sections (summary, abilities, attacks, spells, features, inventory, conditions); omit sections for the full sheet.",
    input: {
      campaign_id: campaignIdField,
      character: characterField,
      sections: z
        .array(sheetSectionSchema)
        .min(1, "omit sections for the full sheet")
        .max(sheetSectionSchema.options.length)
        .optional()
        .describe(
          "Parts of the sheet to return. summary: identity, HP, AC, speed. abilities: scores, saves, skills, proficiencies. attacks. spells: spellcasting, slots, prepared spells and spellbook. features: features and remaining uses. inventory: items and coins. conditions: conditions, resistances, death saves, notes. Omit for the full sheet.",
        ),
    },
    readOnly: true,
    run: async (args, uid) => {
      const campaign = await requireCampaign(ctx, uid, args.campaign_id)
      const member = resolveCharacter(await ctx.store.listCharacters(campaign.id), args.character)
      return sheetText(member.id, member.sheet, derive(member.sheet), args.sections)
    },
  })

  registerTool(server, {
    name: "update_character",
    title: "Update a character",
    description:
      "Apply changes to a character: damage, heal, temp_hp, death_save, conditions, items (add, remove, equip, attune), coins, xp, feature uses, spell slots, short_rest, long_rest, level_up. Changes are atomic: if one fails nothing is applied. Heal and damage take either amount or a dice expression (2d4+2) that the server rolls (for a player's roll, only after the player agreed to an app roll, or pass their dieValues): a potion is item_remove plus heal dice, a healing spell is spend_slot plus heal dice, a monster's hit is damage dice (critical: true on a critical hit), never a separate roll. spend_slot and item_remove go on the character who casts or gives, heal on the target: two calls when they differ. For a feature that heals (Second Wind), send only use_feature: the server rolls (after the player agreed to an app roll, or with their dieValues) and applies the healing, so never add a separate heal. Call it every time something changes.",
    input: { campaign_id: campaignIdField, character: characterField, changes: changesSchema },
    run: async (args, uid) => {
      const campaign = await requireCampaign(ctx, uid, args.campaign_id)
      const member = resolveCharacter(await ctx.store.listCharacters(campaign.id), args.character)
      const { record, value } = await ctx.store.updateCharacter(campaign.id, member.id, (sheet) => {
        const result = applyChanges(sheet, args.changes, ctx.rng)
        if (!result.ok) {
          throw new ToolError(result.error.message)
        }
        return {
          next: result.value.sheet,
          value: result.value.applied,
          event: {
            type: "character_change",
            createdAt: ctx.now(),
            payload: { characterId: member.id, characterName: sheet.name, changes: result.value.applied },
          },
        }
      })
      const derived = derive(record.sheet)
      const reminders = [
        ...(value.some((change) => change.levelUpAvailable === true)
          ? [`${record.sheet.name} can level up: send a level_up change when the players are ready.`]
          : []),
        ...(isDying(derived)
          ? [`${record.sheet.name} is at 0 HP: narrate it and handle death saves with death_save changes.`]
          : []),
      ]
      const touched = new Map<string, string>()
      for (const change of args.changes) {
        if (change.type.startsWith("item_") && "id" in change && typeof change.id === "string") {
          const known = member.sheet.inventory.find((item) => item.id === change.id)?.name
          const named = "name" in change && typeof change.name === "string" ? change.name : undefined
          touched.set(change.id, known ?? named ?? touched.get(change.id) ?? change.id)
        }
      }
      const carries = value.some((change) => carryChangeTypes.has(change.type))
      return [
        ...value.map((change) => `- ${change.text}`),
        gameData(
          [
            `Now: ${partyLine(record.id, derived)}`,
            ...(carries ? [carryLine(record.sheet, derived, touched)] : []),
          ].join("\n"),
        ),
        ...reminders,
      ].join("\n")
    },
  })
}
