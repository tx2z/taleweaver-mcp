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
import { partyLine, sheetText } from "./format.js"

export function registerCharacterTools(server: McpServer, ctx: ToolContext): void {
  registerTool(server, {
    name: "create_character",
    title: "Create a character",
    description:
      "Create a level 1 character from SRD choices (species, background, class, ability scores, skills, spells). Reports every problem at once: fix them all and send the complete sheet again.",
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
      return `${sheetText(record.id, sheet, derived)}\nNext: show the sheet to the player and explain the key numbers simply; create the next character or start playing.`
    },
  })

  registerTool(server, {
    name: "get_character",
    title: "Get a character sheet",
    description:
      "Get the full character sheet with derived values (modifiers, AC, skills, attacks, spells, inventory). Use it whenever you are unsure about the sheet.",
    input: { campaign_id: campaignIdField, character: characterField },
    readOnly: true,
    run: async (args, uid) => {
      const campaign = await requireCampaign(ctx, uid, args.campaign_id)
      const member = resolveCharacter(await ctx.store.listCharacters(campaign.id), args.character)
      return sheetText(member.id, member.sheet, derive(member.sheet))
    },
  })

  registerTool(server, {
    name: "update_character",
    title: "Update a character",
    description:
      "Apply changes to a character: damage, heal, temp_hp, death_save, conditions, items (add, remove, equip, attune), coins, xp, feature uses, spell slots, short_rest, long_rest, level_up. Changes are atomic: if one fails nothing is applied. Call it every time something changes.",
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
      return [...value.map((change) => `- ${change.text}`), `Now: ${partyLine(record.id, derived)}`, ...reminders].join(
        "\n",
      )
    },
  })
}
