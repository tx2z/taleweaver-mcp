import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  DEFAULT_CREATURE_SPEED,
  amountMessage,
  amountOrDice,
  damageToken,
  diceForValues,
  endCombat,
  exactlyOneAmount,
  formatBreakdown,
  healToken,
  monsterStats,
  nextTurn,
  rollDice,
  startCombat,
  MAX_MAP_HEIGHT,
  MAX_MAP_WIDTH,
  MAX_TOKENS,
  findToken,
  idSchema,
  monsterWalkSpeed,
  moveToken,
  placeToken,
  relocateCharacter,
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
  type MapHit,
  type MapState,
  type MapStep,
  type MapToken,
  type PackLibrary,
  type Result,
} from "@taleweaver/core";
import { z } from "zod";
import { ToolError } from "../../core/errors.js";
import {
  campaignIdField,
  characterField,
  derive,
  registerTool,
  requireCampaign,
  requirePack,
  resolveCharacter,
  type ToolContext,
} from "./context.js";
import { gameData } from "../../core/tools/format.js";

const MAX_ACTIONS = 20;

const tokenField = z
  .string()
  .trim()
  .min(1)
  .max(64, "token must be at most 64 characters: use the label or id from the map legend.")
  .describe("Token label or id (such as t1) from the map legend.");
const xField = z
  .int()
  .min(0)
  .max(MAX_MAP_WIDTH - 1)
  .describe("Column of the cell, counted from 0 at the left.");
const yField = z
  .int()
  .min(0)
  .max(MAX_MAP_HEIGHT - 1)
  .describe("Row of the cell, counted from 0 at the top.");

const actionSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z
      .literal("load")
      .describe("Load a map: replaces the current one and puts the party on its start cells."),
    map_id: idSchema.describe("Map id from list_maps."),
  }),
  z.strictObject({
    type: z
      .literal("place_character")
      .describe(
        "Put a party character on the map, by default on a free start cell. One already on the map goes straight to x/y, with no path or speed check (travel, teleport); use move for walking.",
      ),
    character: characterField,
    x: xField.optional(),
    y: yField.optional(),
  }),
  z.strictObject({
    type: z
      .literal("place_creature")
      .describe(
        "Put an enemy or other-side token on the map; it blocks the way of the hostile side. Its id can be reused after remove.",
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
      .describe(
        "Pack creature id the token looks like (also gives its speed, its Hit Points and Armor Class from its stat block, and its spawn cells).",
      ),
    side: z.enum(["foe", "ally", "neutral"]).optional().describe("Side of the token. Default foe."),
    hp: z
      .int()
      .min(1)
      .optional()
      .describe(
        "Hit Points of the token, overriding the stat block; without a stat block and without hp it has no HP bar.",
      ),
    x: xField.optional(),
    y: yField.optional(),
  }),
  z.strictObject({
    type: z
      .literal("move")
      .describe(
        "Move a token; the server finds the path around walls and hostile tokens and checks the distance against its speed: 5 ft per cell (tell the players squares), diagonals included, doubled with dash, crawling when prone costs double; several moves of one token in a call add up.",
      ),
    token: tokenField,
    x: xField,
    y: yField,
    dash: z
      .boolean()
      .optional()
      .describe("True when the token uses its action to Dash: it may move twice its speed."),
  }),
  z.strictObject({
    type: z.literal("remove").describe("Take a token off the map (defeated, left, gone)."),
    token: tokenField,
  }),
  z
    .strictObject({
      type: z
        .literal("damage")
        .describe(
          "Hit Points lost by a creature token (not a party character: use update_character). At 0 it is defeated.",
        ),
      token: tokenField,
      ...amountOrDice("Hit Points lost."),
      critical: z
        .boolean()
        .optional()
        .describe("True for a Critical Hit: doubles the dice of a dice expression."),
    })
    .refine(exactlyOneAmount, amountMessage)
    .refine(diceForValues, "dieValues needs dice"),
  z.strictObject({
    type: z.literal("heal").describe("Hit Points regained by a creature token, up to its maximum."),
    token: tokenField,
    amount: z.int().min(1).describe("Hit Points regained."),
  }),
  z.strictObject({
    type: z
      .literal("start_combat")
      .describe("Start a combat after initiative: round 1, the first token acts."),
    order: z
      .array(tokenField)
      .min(1)
      .max(MAX_TOKENS)
      .describe("Tokens in initiative order, highest first."),
  }),
  z.strictObject({
    type: z
      .literal("next_turn")
      .describe("Pass the turn to the next combatant; defeated creatures are skipped."),
  }),
  z.strictObject({ type: z.literal("end_combat").describe("End the combat.") }),
  z.strictObject({
    type: z
      .literal("reveal")
      .describe("Show a zone to the players (a door opens, a light comes on)."),
    zone: z.string().trim().min(1).max(64).describe("Zone name from the map view."),
  }),
]);
type Action = z.infer<typeof actionSchema>;

const noMap = "No map is loaded. Call list_maps, then map with a load action.";

const sizeOf = (map: GameMap): string => `${String(map.width)}x${String(map.height)}`;

function unwrap<T>(result: Result<T, "invalid_map_action">): T {
  if (!result.ok) throw new ToolError(result.error.message);
  return result.value;
}

function requireMap(
  pack: PackLibrary,
  state: MapState | undefined,
): { map: GameMap; state: MapState } {
  if (state === undefined) throw new ToolError(noMap);
  const map = pack.maps.get(state.mapId);
  if (map === undefined) {
    throw new ToolError(
      `The map "${state.mapId}" is no longer in the pack. Load another one with list_maps.`,
    );
  }
  return { map, state };
}

/** Both coordinates or none. */
function cellOf(x: number | undefined, y: number | undefined) {
  if ((x === undefined) !== (y === undefined))
    throw new ToolError("Give both x and y, or neither.");
  return x === undefined || y === undefined ? undefined : { x, y };
}

export function registerMapTools(server: McpServer, ctx: ToolContext): void {
  const statBlockOf = (pack: PackLibrary, creature: string | undefined): string | undefined => {
    const meta = creature === undefined ? undefined : pack.byId.get(creature)?.meta;
    return meta !== undefined && "srd" in meta && meta.srd !== undefined
      ? ctx.content.rules.byId.get(meta.srd)?.body
      : undefined;
  };

  const walkSpeed = (
    pack: PackLibrary,
    characters: readonly CharacterRecord[],
    token: MapToken,
  ): number => {
    if (token.kind === "character") {
      const member = characters.find((candidate) => candidate.id === token.characterId);
      return member === undefined ? DEFAULT_CREATURE_SPEED : derive(member.sheet).speed.walk;
    }
    const statBlock = statBlockOf(pack, token.sprite);
    return (
      (statBlock === undefined ? undefined : monsterWalkSpeed(statBlock)) ?? DEFAULT_CREATURE_SPEED
    );
  };

  /** A creature token placed without Hit Points takes them from its stat block, when it has one. */
  const withTrackedHp = (
    pack: PackLibrary,
    state: MapState,
    token: MapToken,
  ): { state: MapState; token: MapToken } => {
    const statBlock =
      token.hp === undefined && token.kind === "creature"
        ? statBlockOf(pack, token.sprite)
        : undefined;
    const { hp, ac } = statBlock === undefined ? {} : monsterStats(statBlock);
    if (hp === undefined) return { state, token };
    const tracked = {
      ...token,
      hp: { current: hp, max: hp },
      ...(token.ac === undefined && ac !== undefined ? { ac } : {}),
    };
    return {
      state: {
        ...state,
        tokens: state.tokens.map((item) => (item.id === token.id ? tracked : item)),
      },
      token: tracked,
    };
  };

  function runAction(
    pack: PackLibrary,
    characters: readonly CharacterRecord[],
    state: MapState | undefined,
    action: Action,
    spent: ReadonlyMap<string, number>,
  ): MapStep {
    switch (action.type) {
      case "load": {
        const map = pack.maps.get(action.map_id);
        if (map === undefined) {
          throw new ToolError(
            `Unknown map "${action.map_id}". Maps in this pack: ${[...pack.maps.keys()].join(", ") || "none"}.`,
          );
        }
        const party = characters.map((member) => ({ id: member.id, name: member.sheet.name }));
        const next = unwrap(startMap(map, pack.id, action.map_id, party));
        const placed = party.length === 0 ? "no characters to place yet" : "party placed";
        const text = `Map ${action.map_id} loaded, ${placed}; revealed: ${next.revealedZones.join(", ")}`;
        return { state: next, text, feed: text, revealed: next.revealedZones };
      }
      case "place_character": {
        const { map, state: current } = requireMap(pack, state);
        const member = resolveCharacter(characters, action.character);
        const target = cellOf(action.x, action.y);
        const token = current.tokens.find((candidate) => candidate.characterId === member.id);
        if (token !== undefined) {
          if (target === undefined)
            throw new ToolError(
              `${member.sheet.name} is already on the map: give x and y to relocate, or use move.`,
            );
          return unwrap(relocateCharacter(map, current, token, target));
        }
        const at = target ?? partySpawnCell(map, current);
        if (at === undefined)
          throw new ToolError("There is no free cell near the party spawn: give x and y.");
        return unwrap(
          placeToken(map, current, {
            kind: "character",
            label: member.sheet.name,
            characterId: member.id,
            ...at,
          }),
        );
      }
      case "place_creature": {
        const { map, state: current } = requireMap(pack, state);
        if (
          characters.some(
            (member) => member.sheet.name.toLowerCase() === action.label.toLowerCase(),
          )
        ) {
          throw new ToolError(
            `"${action.label}" is a party character's name: use place_character or another label.`,
          );
        }
        if (
          action.creature !== undefined &&
          pack.byId.get(action.creature)?.meta.type !== "creature"
        ) {
          throw new ToolError(
            `"${action.creature}" is not a creature of this pack: use its id from lookup.`,
          );
        }
        const at =
          cellOf(action.x, action.y) ??
          (action.creature === undefined
            ? undefined
            : creatureSpawnCell(map, current, action.creature));
        if (at === undefined)
          throw new ToolError("Give x and y: this token has no free spawn cell.");
        const statBlock = statBlockOf(pack, action.creature);
        const stats = statBlock === undefined ? {} : monsterStats(statBlock);
        const hp = action.hp ?? stats.hp;
        return unwrap(
          placeToken(map, current, {
            kind: "creature",
            label: action.label,
            ...(action.side === undefined ? {} : { side: action.side }),
            ...(action.creature === undefined ? {} : { sprite: action.creature }),
            ...(hp === undefined ? {} : { hp }),
            ...(stats.ac === undefined ? {} : { ac: stats.ac }),
            ...at,
          }),
        );
      }
      case "move": {
        const { map, state: current } = requireMap(pack, state);
        const token = unwrap(findToken(current, action.token));
        const member =
          token.kind === "character"
            ? characters.find((candidate) => candidate.id === token.characterId)
            : undefined;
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
        );
      }
      case "remove": {
        const { map, state: current } = requireMap(pack, state);
        return removeToken(map, current, unwrap(findToken(current, action.token)));
      }
      case "damage": {
        const { map, state: tracked } = requireMap(pack, state);
        const { state: current, token } = withTrackedHp(
          pack,
          tracked,
          unwrap(findToken(tracked, action.token)),
        );
        if (action.dice === undefined)
          return unwrap(damageToken(map, current, token, action.amount ?? 0));
        const rolled = rollDice(
          { expression: action.dice, critical: action.critical, dieValues: action.dieValues },
          ctx.rng,
          "dieValues",
        );
        if (!rolled.ok) throw new ToolError(rolled.error.message);
        const amount = Math.max(0, rolled.value.total);
        const step = unwrap(damageToken(map, current, token, amount, rolled.value));
        return { ...step, text: `${formatBreakdown(rolled.value)}: ${step.text}` };
      }
      case "heal": {
        const { map, state: tracked } = requireMap(pack, state);
        const { state: current, token } = withTrackedHp(
          pack,
          tracked,
          unwrap(findToken(tracked, action.token)),
        );
        return unwrap(healToken(map, current, token, action.amount));
      }
      case "start_combat": {
        const { map, state: current } = requireMap(pack, state);
        return unwrap(startCombat(map, current, action.order));
      }
      case "next_turn": {
        const { state: current } = requireMap(pack, state);
        return unwrap(nextTurn(current));
      }
      case "end_combat": {
        const { state: current } = requireMap(pack, state);
        return unwrap(endCombat(current));
      }
      case "reveal": {
        const { map, state: current } = requireMap(pack, state);
        return unwrap(revealZone(map, current, action.zone));
      }
    }
  }

  const view = (pack: PackLibrary, state: MapState): string => {
    const { map } = requireMap(pack, state);
    return gameData(renderMapText(map, state));
  };

  registerTool(server, {
    name: "list_maps",
    title: "List the maps of the pack",
    description:
      "List the grid maps of the campaign's pack with their size, zones and creature spawns. Use it before loading a map.",
    input: { campaign_id: campaignIdField },
    readOnly: true,
    run: async (args, uid) => {
      const pack = requirePack(ctx, await requireCampaign(ctx, uid, args.campaign_id));
      if (pack.maps.size === 0) return "This pack has no maps.";
      const lines = [...pack.maps].map(([id, map]) => {
        const counts = new Map<string, number>();
        for (const { creature } of map.creatureSpawns)
          counts.set(creature, (counts.get(creature) ?? 0) + 1);
        const spawns = [...counts]
          .map(([creature, count]) => `${creature} x${String(count)}`)
          .join(", ");
        return `- ${id}${id.endsWith("-world") ? " (world map)" : ""}: ${sizeOf(map)}; zones: ${map.zones.map((zone) => zone.name).join(", ")}; creature spawns: ${spawns || "none"}`;
      });
      return `Maps:\n${lines.join("\n")}\nNext: call map with a load action.`;
    },
  });

  registerTool(server, {
    name: "map",
    title: "Show and change the grid map",
    description:
      "The grid map shown to the players on the web. With no actions it returns the current map as text for you only (grid, token legend, zones). Actions run in order and are all-or-nothing: load, place_character, place_creature, move, remove, reveal, damage, heal, start_combat, next_turn, end_combat. Players see only revealed zones. The reply lists the steps and the token legend, plus the full grid after a load or a reveal.",
    input: {
      campaign_id: campaignIdField,
      actions: z
        .array(actionSchema)
        .max(MAX_ACTIONS, `at most ${String(MAX_ACTIONS)} actions per call: split them.`)
        .optional()
        .describe("Actions to run in order; leave out to just see the map."),
    },
    run: async (args, uid) => {
      const campaign = await requireCampaign(ctx, uid, args.campaign_id);
      const pack = requirePack(ctx, campaign);
      const actions = args.actions ?? [];
      if (actions.length === 0) {
        const state = await ctx.store.getMap(campaign.id);
        return state === undefined ? noMap : view(pack, state);
      }
      const characters = await ctx.store.listCharacters(campaign.id);
      const now = ctx.now();
      const { state, lines, revealed } = await ctx.store.updateMap(campaign.id, (current) => {
        let state: MapState | undefined = current;
        const lines: string[] = [];
        const feed: string[] = [];
        const spent = new Map<string, number>();
        const revealedZones: string[] = [];
        const hits: MapHit[] = [];
        for (const [index, action] of actions.entries()) {
          try {
            const step = runAction(pack, characters, state, action, spent);
            state = step.state;
            lines.push(`- ${step.text}`);
            if (step.feed !== undefined) feed.push(step.feed);
            if (step.hit !== undefined) hits.push(step.hit);
            for (const zone of step.revealed)
              if (!revealedZones.includes(zone)) revealedZones.push(zone);
            if (step.feet !== undefined && action.type === "move") {
              const id = unwrap(findToken(state, action.token)).id;
              spent.set(id, (spent.get(id) ?? 0) + step.feet);
            }
          } catch (error) {
            if (error instanceof ToolError) {
              throw new ToolError(
                `Action ${String(index + 1)} (${action.type}) failed: ${error.message} Nothing was changed.`,
              );
            }
            throw error;
          }
        }
        if (state === undefined) throw new Error("A map action produced no state.");
        const next = { ...state, updatedAt: now };
        const events: EventData[] =
          feed.length === 0
            ? []
            : [
                {
                  type: "map",
                  createdAt: now,
                  payload: {
                    text: feed.join("; "),
                    mapId: state.mapId,
                    ...(actions.some((action) => action.type === "load") ? { loaded: true } : {}),
                    ...(revealedZones.length === 0 ? {} : { revealed: revealedZones }),
                    ...(hits.length === 0 ? {} : { hits }),
                  },
                },
              ];
        return { next, events, value: { state, lines, revealed: revealedZones.length > 0 } };
      });
      const { map } = requireMap(pack, state);
      const after = revealed
        ? view(pack, state)
        : gameData(renderTokenLegend(map, state).join("\n"));
      return `${lines.join("\n")}\n${after}`;
    },
  });
}
