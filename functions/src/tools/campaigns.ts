import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import {
  deriveSheet,
  getPuzzle,
  languageCodeSchema,
  listByType,
  lookup,
  partyLevel,
  rulesForLevel,
  type LookupEntity,
  type LookupResult,
  type RulesForLevel,
  type SectionRef,
} from "@taleweaver/core"
import { z } from "zod"
import { ToolError } from "../errors.js"
import { campaignIdField, registerTool, requireCampaign, requirePack, type ToolContext } from "./context.js"
import { carryLine, gameData, languageLabel, partyLine } from "./format.js"

export function registerCampaignTools(server: McpServer, ctx: ToolContext): void {
  registerTool(server, {
    name: "list_packs",
    title: "List adventure packs",
    description: "List the available adventure packs (worlds) with a short summary. Use it before create_campaign.",
    input: {},
    readOnly: true,
    run: () => {
      const packs = ctx.content.packSummaries
      const text = packs
        .map(
          (pack) => `- ${pack.id}: ${pack.name} (content language: ${languageLabel(pack.language)}). ${pack.premise}`,
        )
        .join("\n")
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
      language: languageCodeSchema.optional().describe("Narration language code such as es, en or pt-BR. Default es."),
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
      const recap = await ctx.store.getLatestRecap(campaign)
      const level = partyLevel(members.map((member) => member.sheet))
      const rules = rulesForLevel(ctx.content.rules, level)
      const summary = ctx.content.packSummaries.find((candidate) => candidate.id === pack.id)
      const adventures = listByType(pack, "adventure")

      const partyLines = members.map((member) => {
        const derived = deriveSheet(member.sheet)
        return derived.ok
          ? `${partyLine(member.id, derived.value)}\n  ${carryLine(member.sheet, derived.value)}`
          : `${member.sheet.name} (id ${member.id}): sheet needs repair: ${derived.error.message.replaceAll(/\s+/g, " ")}`
      })
      const puzzleStates = await ctx.store.listPuzzleStates(campaign.id)
      const puzzleLines = listByType(pack, "puzzle").flatMap(({ id }) => {
        const state = puzzleStates.get(id)
        if (state === undefined || (!state.solved && state.attempts === 0 && state.hintsRevealed === 0)) {
          return []
        }
        const total = getPuzzle(pack, id)?.meta.hints.length ?? 0
        return [
          `- ${id}: ${state.solved ? "solved" : "not solved"}, hints revealed ${String(state.hintsRevealed)}/${String(total)}, attempts ${String(state.attempts)}`,
        ]
      })
      const packLanguage = languageLabel(pack.language)
      const packDocId = pack.docs.find((doc) => doc.meta.type === "pack")?.meta.id ?? "pack"
      const nextStep =
        members.length === 0
          ? "Guide the players through creating their characters, then call create_character for each."
          : recap === undefined && campaign.currentScene === ""
            ? "Introduce the adventure (pick one from the adventure list and use lookup on it) and ask what the party does."
            : "Recap the story so far for the players and ask what the party does next."
      return [
        "# DM guide",
        ctx.content.dmGuide.trim(),
        "# Campaign",
        `${gameData(campaign.name)} (id ${campaign.id}). Narrate in language: ${campaign.language}.`,
        `Pack ${summary?.name ?? pack.id} (id ${pack.id}, content language: ${packLanguage}): ${summary?.premise ?? ""}`,
        `## Adventures\nAdventure hooks: lookup "${packDocId}" with section "Adventure hooks". An adventure's details: lookup its id.\n${adventures.map((adventure) => adventure.id).join(", ") || "None."}`,
        `## Recap (the whole story so far)\n${recap === undefined ? "None yet: this is the first session." : gameData(recap.summary)}`,
        `## Open threads\n${recap === undefined || recap.openThreads.length === 0 ? "None." : gameData(recap.openThreads.map((thread) => `- ${thread}`).join("\n"))}`,
        `## Current scene\n${campaign.currentScene === "" ? "Not set yet." : gameData(campaign.currentScene)}`,
        `## Puzzles started or solved\n${puzzleLines.join("\n") || "None."}`,
        `# Party\n${members.length === 0 ? "No characters yet." : gameData(partyLines.map((line) => `- ${line}`).join("\n"))}`,
        `# Rules for level ${String(level)}`,
        ...rules.essential.map((rule) => `## ${rule.name}\n${rule.text.trim()}`),
        "## Other rules (use lookup with the id)",
        rules.index.map(indexLine).join("\n"),
        `# Next step\n${nextStep}`,
      ].join("\n\n")
    },
  })

  registerTool(server, {
    name: "lookup",
    title: "Look up pack content or rules",
    description:
      'Look up pack content (places, NPCs, creatures, items, adventures, puzzles) or SRD rules. By id it returns the document; a long one (such as an adventure with many scenes) comes as an intro and its section headings, so call again with section for the one you need (a scene, or "Parent > Heading"). Omit section for short documents such as monster stat blocks. By text it lists compact matches (id, type, name, snippet); then look up the id. For monsters, look up the stat block by its srd id. Never returns puzzle solutions.',
    input: {
      campaign_id: campaignIdField,
      query: z
        .string()
        .trim()
        .min(1)
        .max(200, "query must be at most 200 characters: use a few key words.")
        .describe("An exact id (e.g. goblin-warrior) or words to search for."),
      section: z
        .string()
        .trim()
        .min(1)
        .max(100, "section must be at most 100 characters: copy a heading from the outline.")
        .optional()
        .describe(
          'Heading of one section of a long document found by an exact id, as listed in its outline (e.g. a scene of an adventure; "Parent > Heading" when the same heading repeats). Omit for short documents and to get the outline.',
        ),
    },
    readOnly: true,
    run: async (args, uid) => {
      const campaign = await requireCampaign(ctx, uid, args.campaign_id)
      const result = lookup(requirePack(ctx, campaign), ctx.content.rules, args.query, args.section)
      return lookupText(result, args.query, args.section)
    },
  })
}

/** Categories with more rules than this are listed by count only: lookup finds them by name. */
const MAX_LISTED_RULES = 50

function indexLine(entry: RulesForLevel["index"][number]): string {
  return entry.rules.length > MAX_LISTED_RULES
    ? `- ${entry.category}: ${String(entry.rules.length)} entries (lookup by name${entry.category === "spells" ? "; class lists: spell-lists" : ""})`
    : `- ${entry.category}: ${entry.rules.map((rule) => rule.id).join(", ")}`
}

function entityHeader(entity: LookupEntity): string[] {
  return [
    `# ${entity.name} (${entity.type}, id ${entity.id}, from ${entity.source})`,
    ...(entity.tags.length > 0 ? [`Tags: ${entity.tags.join(", ")}`] : []),
    ...(entity.related.length > 0 ? [`Related ids (use lookup for more): ${entity.related.join(", ")}`] : []),
    ...(entity.srd === undefined ? [] : [`SRD id: ${entity.srd} (use lookup with this id for the mechanics)`]),
  ]
}

const headingList = (headings: readonly SectionRef[]): string =>
  headings
    .map((entry) => `${entry.parent === undefined ? "-" : "  -"} ${entry.heading} (${String(entry.size)} chars)`)
    .join("\n")

function entityText(entity: LookupEntity): string {
  const sections = entity.sections.map((section) =>
    section.heading === "" ? section.text : `## ${section.heading}\n${section.text}`,
  )
  return [...entityHeader(entity), ...sections].join("\n\n")
}

function lookupText(result: LookupResult, query: string, section: string | undefined): string {
  if (result.kind === "entity") {
    return entityText(result.entity)
  }
  if (result.kind === "outline") {
    return `${entityText(result.entity)}\n\nThis document is long. Call lookup again with the same query and section set to the heading you need:\n${headingList(result.headings)}`
  }
  if (result.kind === "no_section") {
    return `"${result.id}" has no section "${section ?? ""}". Sections:\n${headingList(result.headings)}`
  }
  if (result.matches.length === 0) {
    return `Nothing found for "${query}". Try other words or an exact id.`
  }
  const next =
    section === undefined
      ? "Call lookup with an exact id to read one."
      : `A section needs an exact id: call lookup again with one of these ids and the same section "${section}".`
  const lines = result.matches.map(
    (match) => `- ${match.id} (${match.type}, ${match.source}): ${match.name}. ${match.excerpt}`,
  )
  const more =
    result.more > 0
      ? `\n${String(result.more)} more matches (${result.more > result.moreIds.length ? `first ${String(result.moreIds.length)} ids` : "ids"}: ${result.moreIds.join(", ")}): narrow the query or look one up.`
      : ""
  return `Matches for "${query}":\n${lines.join("\n")}${more}\n${next}`
}
