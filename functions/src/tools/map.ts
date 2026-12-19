import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import {
  DEFAULT_CREATURE_SPEED,
  MAX_MAP_HEIGHT,
  MAX_MAP_WIDTH,
  findToken,
  idSchema,
  monsterWalkSpeed,
  moveToken,
  placeToken,
  removeToken,
  creatureSpawnCell,
  partySpawnCell,
  renderMapText,
  renderTokenLegend,
  revealZone,
  startMap,
  type CharacterRecord,
  type EventData,
  type GameMap,
  type MapState,
  type MapStep,
  type MapToken,
  type PackLibrary,
  type Result,
} from "@taleweaver/core"
import { z } from "zod"
import { ToolError } from "../errors.js"
import {
  campaignIdField,
  characterField,
  derive,
  registerTool,
  requireCampaign,
  requirePack,
  resolveCharacter,
  type ToolContext,
} from "./context.js"
import { gameData } from "./format.js"

const MAX_ACTIONS = 20

const tokenField = z
  .string()
  .trim()
  .min(1)
  .max(64, "token must be at most 64 characters: use the label or id from the map legend.")
  .describe("Token label or id (such as t1) from the map legend.")
const xField = z
  .int()
  .min(0)
  .max(MAX_MAP_WIDTH - 1)
  .describe("Column of the cell, counted from 0 at the left.")
const yField = z
  .int()
  .min(0)
  .max(MAX_MAP_HEIGHT - 1)
  .describe("Row of the cell, counted from 0 at the top.")

const actionSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("load").describe("Load a map: replaces the current one and puts the party on its start cells."),
    map_id: idSchema.describe("Map id from list_maps."),
  }),
  z.strictObject({
    type: z.literal("place_character").describe("Put a party character on the map, by default on a free start cell."),
    character: characterField,
    x: xField.optional(),
    y: yField.optional(),
  }),
  z.strictObject({
    type: z
      .literal("place_creature")
      .describe(
        "Put an enemy or other-side token on the map; it blocks the characters' way. Its id can be reused after remove.",
      ),
    label: z
      .string()
      .trim()
      .min(1)
      .max(40, "label must be at most 40 characters.")
      .regex(/^[^\n\r]+$/, "label must be a single line.")
      .describe("Name shown to the players, unique on the map."),
    creature: idSchema
      .optional()
      .describe("Pack creature id the token looks like (also gives its speed and its spawn cells)."),
    x: xField.optional(),
    y: yField.optional(),
  }),
  z.strictObject({
    type: z.literal("move").describe("Move a token; the server finds the path and checks the distance."),
    token: tokenField,
    x: xField,
    y: yField,
    dash: z.boolean().optional().describe("True when the token uses its action to Dash: it may move twice its speed."),
  }),
  z.strictObject({
    type: z.literal("remove").describe("Take a token off the map (defeated, left, gone)."),
    token: tokenField,
  }),
  z.strictObject({
    type: z.literal("reveal").describe("Show a zone to the players (a door opens, a light comes on)."),
    zone: z.string().trim().min(1).max(64).describe("Zone name from the map view."),
  }),
])
type Action = z.infer<typeof actionSchema>

const noMap = "No map is loaded. Call list_maps, then map with a load action."

const sizeOf = (map: GameMap): string => `${String(map.width)}x${String(map.height)}`

function unwrap<T>(result: Result<T, "invalid_map_action">): T {
  if (!result.ok) throw new ToolError(result.error.message)
  return result.value
}

function requireMap(pack: PackLibrary, state: MapState | undefined): { map: GameMap; state: MapState } {
  if (state === undefined) throw new ToolError(noMap)
  const map = pack.maps.get(state.mapId)
  if (map === undefined) {
    throw new ToolError(`The map "${state.mapId}" is no longer in the pack. Load another one with list_maps.`)
  }
  return { map, state }
}

/** Both coordinates or none. */
function cellOf(x: number | undefined, y: number | undefined) {
  if ((x === undefined) !== (y === undefined)) throw new ToolError("Give both x and y, or neither.")
  return x === undefined || y === undefined ? undefined : { x, y }
}

export function registerMapTools(server: McpServer, ctx: ToolContext): void {
  const walkSpeed = (pack: PackLibrary, characters: readonly CharacterRecord[], token: MapToken): number => {
    if (token.kind === "character") {
      const member = characters.find((candidate) => candidate.id === token.characterId)
      return member === undefined ? DEFAULT_CREATURE_SPEED : derive(member.sheet).speed.walk
    }
    const srd = token.sprite === undefined ? undefined : pack.byId.get(token.sprite)?.meta
    const statBlock =
      srd !== undefined && "srd" in srd && srd.srd !== undefined ? ctx.content.rules.byId.get(srd.srd) : undefined
    return (statBlock === undefined ? undefined : monsterWalkSpeed(statBlock.body)) ?? DEFAULT_CREATURE_SPEED
  }

  function runAction(
    pack: PackLibrary,
    characters: readonly CharacterRecord[],
    state: MapState | undefined,
    action: Action,
    spent: ReadonlyMap<string, number>,
  ): MapStep {
    switch (action.type) {
      case "load": {
        const map = pack.maps.get(action.map_id)
        if (map === undefined) {
          throw new ToolError(
            `Unknown map "${action.map_id}". Maps in this pack: ${[...pack.maps.keys()].join(", ") || "none"}.`,
          )
        }
        const party = characters.map((member) => ({ id: member.id, name: member.sheet.name }))
        const next = unwrap(startMap(map, pack.id, action.map_id, party))
        const placed = party.length === 0 ? "no characters to place yet" : "party placed"
        const text = `Map ${action.map_id} loaded, ${placed}; revealed: ${next.revealedZones.join(", ")}`
        return { state: next, text, feed: text, revealed: next.revealedZones }
      }
      case "place_character": {
        const { map, state: current } = requireMap(pack, state)
        const member = resolveCharacter(characters, action.character)
        if (current.tokens.some((token) => token.characterId === member.id)) {
          throw new ToolError(`${member.sheet.name} is already on the map: use move.`)
        }
        const at = cellOf(action.x, action.y) ?? partySpawnCell(map, current)
        if (at === undefined) throw new ToolError("There is no free cell near the party spawn: give x and y.")
        return unwrap(
          placeToken(map, current, { kind: "character", label: member.sheet.name, characterId: member.id, ...at }),
        )
      }
      case "place_creature": {
        const { map, state: current } = requireMap(pack, state)
        if (characters.some((member) => member.sheet.name.toLowerCase() === action.label.toLowerCase())) {
          throw new ToolError(`"${action.label}" is a party character's name: use place_character or another label.`)
        }
        if (action.creature !== undefined && pack.byId.get(action.creature)?.meta.type !== "creature") {
          throw new ToolError(`"${action.creature}" is not a creature of this pack: use its id from lookup.`)
        }
        const at =
          cellOf(action.x, action.y) ??
          (action.creature === undefined ? undefined : creatureSpawnCell(map, current, action.creature))
        if (at === undefined) throw new ToolError("Give x and y: this token has no free spawn cell.")
        return unwrap(
          placeToken(map, current, {
            kind: "creature",
            label: action.label,
            ...(action.creature === undefined ? {} : { sprite: action.creature }),
            ...at,
          }),
        )
      }
      case "move": {
        const { map, state: current } = requireMap(pack, state)
        const token = unwrap(findToken(current, action.token))
        const member =
          token.kind === "character" ? characters.find((candidate) => candidate.id === token.characterId) : undefined
        return unwrap(
          moveToken(
            map,
            current,
            token,
            { x: action.x, y: action.y },
            {
              speed: walkSpeed(pack, characters, token),
              dash: action.dash === true,
              prone: member?.sheet.conditions.includes("prone") === true,
              spent: spent.get(token.id) ?? 0,
            },
          ),
        )
      }
      case "remove": {
        const { map, state: current } = requireMap(pack, state)
        return removeToken(map, current, unwrap(findToken(current, action.token)))
      }
      case "reveal": {
        const { map, state: current } = requireMap(pack, state)
        return unwrap(revealZone(map, current, action.zone))
      }
    }
  }

  const view = (pack: PackLibrary, state: MapState): string => {
    const { map } = requireMap(pack, state)
    return gameData(renderMapText(map, state))
  }

  registerTool(server, {
    name: "list_maps",
    title: "List the maps of the pack",
    description:
      "List the grid maps of the campaign's pack with their size, zones and creature spawns. Use it before loading a map.",
    input: { campaign_id: campaignIdField },
    readOnly: true,
    run: async (args, uid) => {
      const pack = requirePack(ctx, await requireCampaign(ctx, uid, args.campaign_id))
      if (pack.maps.size === 0) return "This pack has no maps."
      const lines = [...pack.maps].map(([id, map]) => {
        const counts = new Map<string, number>()
        for (const { creature } of map.creatureSpawns) counts.set(creature, (counts.get(creature) ?? 0) + 1)
        const spawns = [...counts].map(([creature, count]) => `${creature} x${String(count)}`).join(", ")
        return `- ${id}${id.endsWith("-world") ? " (world map)" : ""}: ${sizeOf(map)}; zones: ${map.zones.map((zone) => zone.name).join(", ")}; creature spawns: ${spawns || "none"}`
      })
      return `Maps:\n${lines.join("\n")}\nNext: call map with a load action.`
    },
  })

  registerTool(server, {
    name: "map",
    title: "Show and change the grid map",
    description:
      "The grid map shown to the players on the web. With no actions it returns the current map as text for you only: a grid (# wall, . revealed floor, , unrevealed floor, one symbol per token), the token legend (with each token's zone) and the zones with their cell ranges. Actions run in order and are all-or-nothing: load a map (puts the party on its start cells and reveals the start zone), place_character, place_creature (an enemy or other-side token that blocks the characters; its id can be reused after remove), move a token (the server finds the path around walls and enemy tokens; the distance must be within the token's speed, 5 ft per cell (tell the players squares), diagonals included, doubled with dash, halved by crawling when prone; the feet of several moves of one token in a call add up), remove a token, reveal a zone. A character moving into a zone reveals it. Players see only revealed zones. The reply lists the steps and the token legend, plus the full grid after a load, a reveal and when a zone is revealed.",
    input: {
      campaign_id: campaignIdField,
      actions: z
        .array(actionSchema)
        .max(MAX_ACTIONS, `at most ${String(MAX_ACTIONS)} actions per call: split them.`)
        .optional()
        .describe("Actions to run in order; leave out to just see the map."),
    },
    run: async (args, uid) => {
      const campaign = await requireCampaign(ctx, uid, args.campaign_id)
      const pack = requirePack(ctx, campaign)
      const actions = args.actions ?? []
      if (actions.length === 0) {
        const state = await ctx.store.getMap(campaign.id)
        return state === undefined ? noMap : view(pack, state)
      }
      const characters = await ctx.store.listCharacters(campaign.id)
      const now = ctx.now()
      const { state, lines, revealed } = await ctx.store.updateMap(campaign.id, (current) => {
        let state: MapState | undefined = current
        const lines: string[] = []
        const feed: string[] = []
        const spent = new Map<string, number>()
        let revealed = false
        for (const [index, action] of actions.entries()) {
          try {
            const step = runAction(pack, characters, state, action, spent)
            state = step.state
            lines.push(`- ${step.text}`)
            if (step.feed !== undefined) feed.push(step.feed)
            if (step.revealed.length > 0) revealed = true
            if (step.feet !== undefined && action.type === "move") {
              const id = unwrap(findToken(state, action.token)).id
              spent.set(id, (spent.get(id) ?? 0) + step.feet)
            }
          } catch (error) {
            if (error instanceof ToolError) {
              throw new ToolError(
                `Action ${String(index + 1)} (${action.type}) failed: ${error.message} Nothing was changed.`,
              )
            }
            throw error
          }
        }
        if (state === undefined) throw new Error("A map action produced no state.")
        const next = { ...state, updatedAt: now }
        const events: EventData[] =
          feed.length === 0 ? [] : [{ type: "map", createdAt: now, payload: { text: feed.join("; ") } }]
        return { next, events, value: { state, lines, revealed } }
      })
      const { map } = requireMap(pack, state)
      const after = revealed ? view(pack, state) : gameData(renderTokenLegend(map, state).join("\n"))
      return `${lines.join("\n")}\n${after}`
    },
  })
}
