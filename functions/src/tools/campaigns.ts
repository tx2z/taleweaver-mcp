import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import {
  deriveSheet,
  listByType,
  lookup,
  partyLevel,
  rulesForLevel,
  type LookupEntity,
  type LookupResult,
} from "@taleweaver/core"
import { z } from "zod"
import { ToolError } from "../errors.js"
import { campaignIdField, registerTool, requireCampaign, requirePack, type ToolContext } from "./context.js"
import { gameData, partyLine } from "./format.js"

export function registerCampaignTools(server: McpServer, ctx: ToolContext): void {
  registerTool(server, {
    name: "list_packs",
    title: "List adventure packs",
    description: "List the available adventure packs (worlds) with a short summary. Use it before create_campaign.",
    input: {},
    readOnly: true,
    run: () => {
      const packs = ctx.content.packSummaries
      const text = packs.map((pack) => `- ${pack.id}: ${pack.name}. ${pack.premise}`).join("\n")
      return Promise.resolve(`Packs:\n${text}`)
    },
  })

  registerTool(server, {
    name: "list_campaigns",
    title: "List campaigns",
    description:
      "List the campaigns of the signed-in user. Use it to find a campaign id or to let the players pick which game to continue.",
    input: {},
    readOnly: true,
    run: async (_args, uid) => {
      const campaigns = await ctx.store.listCampaigns(uid)
      return campaigns.length === 0
        ? "No campaigns yet. Call list_packs, then create_campaign."
        : `${campaigns.map((c) => `- ${gameData(c.name)} (id ${c.id}, pack ${c.packId}, language ${c.language})`).join("\n")}\nNext: call start_session with the chosen campaign id.`
    },
  })

  registerTool(server, {
    name: "create_campaign",
    title: "Create a campaign",
    description:
      "Create a new campaign in a pack. Use it once when the group starts a new adventure. language is the language to narrate in (default es).",
    input: {
      pack_id: z.string().min(1).max(64).describe("Pack id from list_packs."),
      name: z
        .string()
        .trim()
        .min(1)
        .max(100, "name must be at most 100 characters: shorten it.")
        .regex(/^[^\n\r]+$/, "name must be a single line.")
        .describe("Campaign name: one line of at most 100 characters."),
      language: z
        .string()
        .regex(/^[a-z]{2}(?:-[A-Z]{2})?$/, "language must look like es, en or pt-BR.")
        .optional()
        .describe("Narration language code such as es, en or pt-BR. Default es."),
    },
    run: async (args, uid) => {
      if (!ctx.content.packs.has(args.pack_id)) {
        throw new ToolError(
          `Unknown pack "${args.pack_id}". Available packs: ${[...ctx.content.packs.keys()].join(", ")}.`,
        )
      }
      const campaign = await ctx.store.createCampaign({
        ownerUid: uid,
        packId: args.pack_id,
        name: args.name,
        language: args.language ?? "es",
        createdAt: ctx.now(),
        recap: "",
        openThreads: [],
        currentScene: "",
        recapCount: 0,
      })
      return `Campaign ${gameData(campaign.name)} created (id ${campaign.id}, pack ${campaign.packId}, language ${campaign.language}).\nNext: call start_session with this campaign id.`
    },
  })

  registerTool(server, {
    name: "start_session",
    title: "Start a session",
    description:
      "Call this first in every chat. Returns the DM guide, pack summary, campaign language, recap, open threads, current scene, the party and the rules for its level.",
    input: { campaign_id: campaignIdField },
    readOnly: true,
    run: async (args, uid) => {
      const campaign = await requireCampaign(ctx, uid, args.campaign_id)
      const pack = requirePack(ctx, campaign)
      const members = await ctx.store.listCharacters(campaign.id)
      const level = partyLevel(members.map((member) => member.sheet))
      const rules = rulesForLevel(ctx.content.rules, level)
      const summary = ctx.content.packSummaries.find((candidate) => candidate.id === pack.id)
      const adventures = listByType(pack, "adventure")

      const partyLines = members.map((member) => {
        const derived = deriveSheet(member.sheet)
        return derived.ok
          ? partyLine(member.id, derived.value)
          : `${member.sheet.name} (id ${member.id}): sheet needs repair: ${derived.error.message.replaceAll(/\s+/g, " ")}`
      })
      const nextStep =
        members.length === 0
          ? "Guide the players through creating their characters, then call create_character for each."
          : campaign.recap === "" && campaign.currentScene === ""
            ? "Introduce the adventure (pick one from the adventure list and use lookup on it) and ask what the party does."
            : "Recap the story so far for the players and ask what the party does next."
      return [
        "# DM guide",
        ctx.content.dmGuide.trim(),
        "# Campaign",
        `${gameData(campaign.name)} (id ${campaign.id}). Narrate in language: ${campaign.language}.`,
        `Pack ${summary?.name ?? pack.id} (id ${pack.id}): ${summary?.premise ?? ""}`,
        `## Adventures\nUse lookup with the pack id (${pack.id}) for the adventure hooks, or with an adventure id for its details.\n${adventures.map((adventure) => `- ${adventure.id}: ${adventure.name}`).join("\n") || "None."}`,
        `## Recap (the whole story so far)\n${campaign.recap === "" ? "None yet: this is the first session." : gameData(campaign.recap)}`,
        `## Open threads\n${campaign.openThreads.length === 0 ? "None." : gameData(campaign.openThreads.map((thread) => `- ${thread}`).join("\n"))}`,
        `## Current scene\n${campaign.currentScene === "" ? "Not set yet." : gameData(campaign.currentScene)}`,
        `# Party\n${members.length === 0 ? "No characters yet." : gameData(partyLines.map((line) => `- ${line}`).join("\n"))}`,
        `# Rules for level ${String(level)}`,
        ...rules.essential.map((rule) => `## ${rule.name}\n${rule.text.trim()}`),
        "## Other rules (use lookup with the id)",
        rules.index.map((entry) => `- ${entry.category}: ${entry.rules.map((rule) => rule.id).join(", ")}`).join("\n"),
        `# Next step\n${nextStep}`,
      ].join("\n\n")
    },
  })

  registerTool(server, {
    name: "lookup",
    title: "Look up pack content or rules",
    description:
      "Look up pack content (places, NPCs, creatures, items, adventures, puzzles) or SRD rules by id or text. Use it for anything not in your context; for monsters, look up the stat block by its srd id. Never returns puzzle solutions.",
    input: {
      campaign_id: campaignIdField,
      query: z
        .string()
        .trim()
        .min(1)
        .max(200, "query must be at most 200 characters: use a few key words.")
        .describe("An exact id (e.g. goblin-warrior) or words to search for."),
    },
    readOnly: true,
    run: async (args, uid) => {
      const campaign = await requireCampaign(ctx, uid, args.campaign_id)
      const result = lookup(requirePack(ctx, campaign), ctx.content.rules, args.query)
      return lookupText(result, args.query)
    },
  })
}

function entityText(entity: LookupEntity): string {
  const sections = entity.sections.map((section) =>
    section.heading === "" ? section.text : `## ${section.heading}\n${section.text}`,
  )
  return [
    `# ${entity.name} (${entity.type}, id ${entity.id}, from ${entity.source})`,
    ...(entity.tags.length > 0 ? [`Tags: ${entity.tags.join(", ")}`] : []),
    ...(entity.related.length > 0 ? [`Related ids (use lookup for more): ${entity.related.join(", ")}`] : []),
    ...(entity.srd === undefined ? [] : [`SRD id: ${entity.srd} (use lookup with this id for the mechanics)`]),
    ...sections,
  ].join("\n\n")
}

function lookupText(result: LookupResult, query: string): string {
  if (result.kind === "entity") {
    return entityText(result.entity)
  }
  if (result.matches.length === 0) {
    return `Nothing found for "${query}". Try other words or an exact id.`
  }
  const lines = result.matches.map(
    (match) => `- ${match.id} (${match.type}, ${match.source}): ${match.name}. ${match.excerpt}`,
  )
  const more = result.more > 0 ? `\n${String(result.more)} more matches: narrow the query.` : ""
  return `Matches for "${query}":\n${lines.join("\n")}${more}\nCall lookup with an exact id to read one.`
}
