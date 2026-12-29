import type { DiceBreakdown } from "../dice.js";
import type { MapHit, MapState, MapToken } from "../documents.js";
import { err, ok, type Result } from "../result.js";
import {
  DIRECTIONS,
  cellIndex,
  inBounds,
  isWalkable,
  revealedMask,
  zonesAt,
  type Cell,
  type GameMap,
} from "./schema.js";

/** SRD 5.2.1 grid: one cell is 5 ft and a diagonal step costs the same. */
export const FEET_PER_CELL = 5;

const squares = (count: number): string => `${String(count)} square${count === 1 ? "" : "s"}`;
const distance = (feet: number): string =>
  `${squares(Math.floor(feet / FEET_PER_CELL))} (${String(feet)} ft)`;
/** Walking speed of a creature whose stat block has none. */
export const DEFAULT_CREATURE_SPEED = 30;

const TOKEN_SYMBOLS = "123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
/** Token ids are `t1` to `t35`, so each token has a one-character symbol in the text view. */
export const MAX_TOKENS = TOKEN_SYMBOLS.length;

/** One-character symbol of a token in the text view, from its id (`t1` is `1`, `t10` is `A`). */
export const tokenSymbol = (token: MapToken): string =>
  TOKEN_SYMBOLS[Number(token.id.slice(1)) - 1] ?? "?";

export interface MapStep {
  state: MapState;
  /** What changed, with the details the dungeon master needs. */
  text: string;
  /** What the players read in the feed; `undefined` when they cannot see the change. */
  feed: string | undefined;
  /** Zones this step revealed. */
  revealed: readonly string[];
  /** Feet a move cost. */
  feet?: number;
  /** Damage a step dealt to a creature, for the feed event. */
  hit?: MapHit;
}

export type MapActionResult = Result<MapStep, "invalid_map_action">;

const fail = (message: string) => err("invalid_map_action", message);

type Team = "party" | "foe" | undefined;

/** Characters and allies form the party, foes the other team; neutral tokens belong to no team. */
const teamOf = (token: MapToken): Team =>
  token.kind === "character" || token.side === "ally"
    ? "party"
    : token.side === "neutral"
      ? undefined
      : "foe";

const areHostile = (a: MapToken, b: MapToken): boolean => {
  const [teamA, teamB] = [teamOf(a), teamOf(b)];
  return teamA !== undefined && teamB !== undefined && teamA !== teamB;
};

const at = (x: number, y: number): string => `${String(x)},${String(y)}`;

export const tokenAt = (state: MapState, x: number, y: number): MapToken | undefined =>
  state.tokens.find((token) => token.x === x && token.y === y);

/** Walking speed in feet from the `**Speed** 30 ft.` line of a monster stat block. */
export function monsterWalkSpeed(statBlock: string): number | undefined {
  const feet = /\*\*Speed\*\*\s+(\d+)\s*ft/.exec(statBlock)?.[1];
  return feet === undefined ? undefined : Number(feet);
}

/** Armor Class and Hit Points from the `**AC** 15` and `**HP** 10 (3d6)` lines of a monster stat block. */
export function monsterStats(statBlock: string): { ac?: number; hp?: number } {
  const ac = /\*\*AC\*\*\s+(\d+)/.exec(statBlock)?.[1];
  const hp = /\*\*HP\*\*\s+(\d+)/.exec(statBlock)?.[1];
  return {
    ...(ac === undefined ? {} : { ac: Number(ac) }),
    ...(hp === undefined ? {} : { hp: Number(hp) }),
  };
}

/** The token with this id, else the one with this label (case-insensitive); an unknown one lists the tokens. */
export function findToken(
  state: MapState,
  reference: string,
): Result<MapToken, "invalid_map_action"> {
  const wanted = reference.trim().toLowerCase();
  const found =
    state.tokens.find((token) => token.id === wanted) ??
    state.tokens.find((token) => token.label.toLowerCase() === wanted);
  if (found !== undefined) return ok(found);
  const labels = state.tokens.map((token) => `${token.label} (${token.id})`).join(", ");
  return fail(`No token "${reference}" on the map. Tokens: ${labels === "" ? "none" : labels}.`);
}

/** The walkable cells one step from `cell`; a diagonal step may not cut the corner of a wall. */
function stepsFrom(map: GameMap, cell: Cell): Cell[] {
  return DIRECTIONS.flatMap(([dx, dy]) => {
    const next = { x: cell.x + dx, y: cell.y + dy };
    const cutsCorner =
      dx !== 0 &&
      dy !== 0 &&
      (!isWalkable(map, cell.x + dx, cell.y) || !isWalkable(map, cell.x, cell.y + dy));
    return isWalkable(map, next.x, next.y) && !cutsCorner ? [next] : [];
  });
}

const withTokenAt = (state: MapState, token: MapToken, to: Cell): MapState => ({
  ...state,
  tokens: state.tokens.map((item) => (item.id === token.id ? { ...item, ...to } : item)),
});

/** Zones that contain any of the cells and are not revealed yet are added to the revealed list. */
function withRevealed(
  map: GameMap,
  state: MapState,
  cells: readonly Cell[],
): { state: MapState; revealed: string[] } {
  const names = map.zones
    .filter((zone) => !state.revealedZones.includes(zone.name))
    .filter((zone) => cells.some((cell) => zonesAt(map, cell.x, cell.y).includes(zone)))
    .map((zone) => zone.name);
  return {
    state: { ...state, revealedZones: [...state.revealedZones, ...names] },
    revealed: names,
  };
}

const revealedText = (names: readonly string[]): string =>
  names.length === 0 ? "" : `; reveals ${names.join(", ")}`;

const isShown = (map: GameMap, state: MapState, x: number, y: number): boolean =>
  revealedMask(map, state.revealedZones)[cellIndex(map, x, y)] === true;

/** The nearest cell without a token that can be walked to from `from`. */
function nearestFree(map: GameMap, state: MapState, from: Cell): Cell | undefined {
  const seen = new Set([at(from.x, from.y)]);
  const queue: Cell[] = [from];
  for (const cell of queue) {
    if (tokenAt(state, cell.x, cell.y) === undefined) return cell;
    for (const next of stepsFrom(map, cell)) {
      if (!seen.has(at(next.x, next.y))) {
        seen.add(at(next.x, next.y));
        queue.push(next);
      }
    }
  }
  return undefined;
}

/** The first free party spawn, or else the free cell nearest to the first one. */
export function partySpawnCell(map: GameMap, state: MapState): Cell | undefined {
  const free = map.partySpawns.find((spawn) => tokenAt(state, spawn.x, spawn.y) === undefined);
  const [first] = map.partySpawns;
  return free ?? (first === undefined ? undefined : nearestFree(map, state, first));
}

/** The first free spawn of a creature. */
export function creatureSpawnCell(
  map: GameMap,
  state: MapState,
  creature: string,
): Cell | undefined {
  return map.creatureSpawns.find(
    (spawn) => spawn.creature === creature && tokenAt(state, spawn.x, spawn.y) === undefined,
  );
}

/** Why a token cannot stand on this cell: outside the map, not walkable or occupied. */
function cellProblem(map: GameMap, state: MapState, { x, y }: Cell): string | undefined {
  if (!inBounds(map, x, y))
    return `${at(x, y)} is outside the map (${String(map.width)}x${String(map.height)}).`;
  if (!isWalkable(map, x, y)) return `${at(x, y)} is a wall or empty: choose a floor cell.`;
  const occupant = tokenAt(state, x, y);
  return occupant === undefined ? undefined : `${at(x, y)} is occupied by ${occupant.label}.`;
}

export interface NewToken {
  kind: MapToken["kind"];
  label: string;
  characterId?: string;
  sprite?: string;
  side?: MapToken["side"];
  hp?: number;
  ac?: number;
  x: number;
  y: number;
}

/** Puts a token on a free walkable cell. A character's zone is revealed; a creature's stays hidden. */
export function placeToken(map: GameMap, state: MapState, input: NewToken): MapActionResult {
  const { x, y, label } = input;
  if (/^t\d+$/i.test(label))
    return fail(`The label "${label}" looks like a token id: use another label.`);
  if (state.tokens.some((token) => token.label.toLowerCase() === label.toLowerCase())) {
    return fail(`A token labelled "${label}" is already on the map. Use another label.`);
  }
  const number = Array.from({ length: MAX_TOKENS }, (_, index) => index + 1).find(
    (candidate) => !state.tokens.some((token) => token.id === `t${String(candidate)}`),
  );
  if (number === undefined)
    return fail(`The map holds at most ${String(MAX_TOKENS)} tokens: remove some first.`);
  const problem = cellProblem(map, state, { x, y });
  if (problem !== undefined) return fail(problem);

  const id = `t${String(number)}`;
  const token: MapToken = {
    id,
    kind: input.kind,
    label,
    x,
    y,
    ...(input.characterId === undefined ? {} : { characterId: input.characterId }),
    ...(input.sprite === undefined ? {} : { sprite: input.sprite }),
    ...(input.kind === "creature"
      ? { side: input.side ?? "foe" }
      : input.side === undefined
        ? {}
        : { side: input.side }),
    ...(input.hp === undefined ? {} : { hp: { current: input.hp, max: input.hp } }),
    ...(input.ac === undefined ? {} : { ac: input.ac }),
  };
  const placed = { ...state, tokens: [...state.tokens, token] };
  const { state: next, revealed } = withRevealed(
    map,
    placed,
    input.kind === "character" ? [{ x, y }] : [],
  );
  const text = `${label} (${id}) placed at ${at(x, y)}${revealedText(revealed)}`;
  return ok({ state: next, text, feed: isShown(map, next, x, y) ? text : undefined, revealed });
}

/** Puts a character's token on another free walkable cell, with no path or speed check. The zone of the cell is revealed. */
export function relocateCharacter(
  map: GameMap,
  state: MapState,
  token: MapToken,
  to: Cell,
): MapActionResult {
  if (token.x === to.x && token.y === to.y)
    return fail(`${token.label} is already at ${at(to.x, to.y)}.`);
  const problem = cellProblem(map, state, to);
  if (problem !== undefined) return fail(problem);
  const { state: next, revealed } = withRevealed(map, withTokenAt(state, token, to), [to]);
  const text = `${token.label} (${token.id}) placed at ${at(to.x, to.y)}${revealedText(revealed)}`;
  return ok({
    state: next,
    text,
    feed: isShown(map, next, to.x, to.y) ? text : undefined,
    revealed,
  });
}

/** A fresh map state: the party on the `party` spawns and every zone of a party spawn revealed. */
export function startMap(
  map: GameMap,
  packId: string,
  mapId: string,
  party: readonly { id: string; name: string }[],
): Result<MapState, "invalid_map_action"> {
  let state = withRevealed(
    map,
    { packId, mapId, tokens: [], revealedZones: [] },
    map.partySpawns,
  ).state;
  for (const member of party) {
    const cell = partySpawnCell(map, state);
    if (cell === undefined) return fail("The party does not fit on the map.");
    const placed = placeToken(map, state, {
      kind: "character",
      label: member.name,
      characterId: member.id,
      ...cell,
    });
    if (!placed.ok) return placed;
    state = placed.value.state;
  }
  return ok(state);
}

/**
 * The shortest path from `from` to `to` (without the start) over walkable cells, 8 directions, with no corner
 * cutting; `blocked` marks cells that cannot be entered.
 */
function findPath(
  map: GameMap,
  from: Cell,
  to: Cell,
  blocked: (x: number, y: number) => boolean,
): Cell[] | undefined {
  const previous = new Map<number, Cell>();
  const queue: Cell[] = [from];
  const start = cellIndex(map, from.x, from.y);
  const visited = new Set([start]);
  for (const cell of queue) {
    if (cell.x === to.x && cell.y === to.y) {
      const path: Cell[] = [];
      let step: Cell | undefined = cell;
      while (step !== undefined && cellIndex(map, step.x, step.y) !== start) {
        path.unshift(step);
        step = previous.get(cellIndex(map, step.x, step.y));
      }
      return path;
    }
    for (const next of stepsFrom(map, cell)) {
      const index = cellIndex(map, next.x, next.y);
      if (visited.has(index) || blocked(next.x, next.y)) continue;
      visited.add(index);
      previous.set(index, cell);
      queue.push(next);
    }
  }
  return undefined;
}

export interface MoveOptions {
  /** Walking speed in feet. */
  speed: number;
  /** Dash doubles the distance. */
  dash: boolean;
  /** A prone token crawls: every foot costs one extra foot. */
  prone: boolean;
  /** Feet the token already moved in the same call. */
  spent: number;
}

/**
 * Moves a token along the shortest path that avoids walls and hostile tokens (party characters and allies against foes; other creatures can be passed through).
 * The destination must be free and the cost, with the feet already spent, at most the speed (doubled by a dash). The
 * zones along the path are revealed when a character moves.
 */
export function moveToken(
  map: GameMap,
  state: MapState,
  token: MapToken,
  to: Cell,
  { speed, dash, prone, spent }: MoveOptions,
): MapActionResult {
  if (token.x === to.x && token.y === to.y)
    return fail(`${token.label} is already at ${at(to.x, to.y)}.`);
  const problem = cellProblem(map, state, to);
  if (problem !== undefined) return fail(problem);
  const path = findPath(map, token, to, (x, y) => {
    const other = tokenAt(state, x, y);
    return other !== undefined && areHostile(token, other);
  });
  if (path === undefined) {
    return fail(`${token.label} has no path to ${at(to.x, to.y)}: walls or enemies block the way.`);
  }
  const cost = path.length * FEET_PER_CELL * (prone ? 2 : 1);
  const allowed = (dash ? speed * 2 : speed) - spent;
  if (cost > allowed) {
    const hint = prone
      ? " It is prone and crawling costs double: to stand up (half its speed) remove the prone condition, then move."
      : !dash && cost <= speed * 2 - spent
        ? " A dash doubles it: send dash true."
        : "";
    return fail(
      `${token.label} needs ${distance(cost)} to reach ${at(to.x, to.y)} but can move ${distance(Math.max(0, allowed))}${dash ? " with a dash" : ""}${spent > 0 ? ` (${distance(spent)} already used in this call)` : ""}.${hint}`,
    );
  }
  const { state: next, revealed } = withRevealed(
    map,
    withTokenAt(state, token, to),
    token.kind === "character" ? path : [],
  );
  const notes = [dash ? "dash" : "", prone ? "crawling" : ""]
    .filter((note) => note !== "")
    .join(", ");
  const text = `${token.label} moved to ${at(to.x, to.y)} (${squares(path.length)}${notes === "" ? "" : `, ${notes}`})${revealedText(revealed)}`;
  const feed = isShown(map, next, to.x, to.y)
    ? text
    : isShown(map, state, token.x, token.y)
      ? `${token.label} moved out of sight`
      : undefined;
  return ok({ state: next, text, feed, revealed, feet: cost });
}

const isDefeated = (token: MapToken): boolean => token.hp?.current === 0;

type Combat = NonNullable<MapState["combat"]>;

/**
 * The combat with the turn on the first combatant at or after position `first` (wrapping, the round increasing at
 * each wrap) that is not a defeated creature; `undefined` when every combatant is defeated.
 */
function activeTurn(
  tokens: readonly MapToken[],
  combat: Combat,
  first: number,
): Combat | undefined {
  const length = combat.order.length;
  for (let step = 0; step < length; step++) {
    const position = first + step;
    const token = tokens.find((item) => item.id === combat.order[position % length]);
    if (token !== undefined && !isDefeated(token)) {
      return {
        round: combat.round + Math.floor(position / length),
        order: combat.order,
        turn: position % length,
      };
    }
  }
  return undefined;
}

/** Takes a token off the map and out of the combat order, keeping the turn on the same combatant. */
export function removeToken(map: GameMap, state: MapState, token: MapToken): MapStep {
  const text = `${token.label} removed`;
  const { combat, ...rest } = state;
  const tokens = state.tokens.filter((item) => item.id !== token.id);
  const index = combat?.order.indexOf(token.id) ?? -1;
  let next: MapState = { ...rest, tokens };
  if (combat !== undefined) {
    const order = combat.order.filter((id) => id !== token.id);
    if (order.length > 0) {
      const wrapped = index === combat.turn && combat.turn >= order.length;
      const turn = wrapped ? 0 : index >= 0 && index < combat.turn ? combat.turn - 1 : combat.turn;
      const moved = { round: combat.round + (wrapped ? 1 : 0), order, turn };
      next = {
        ...next,
        combat:
          (index === combat.turn ? activeTurn(tokens, moved, moved.turn) : undefined) ?? moved,
      };
    }
  }
  return {
    state: next,
    text,
    feed: isShown(map, state, token.x, token.y) ? text : undefined,
    revealed: [],
  };
}

function creatureWithHp(
  token: MapToken,
): Result<MapToken & { hp: NonNullable<MapToken["hp"]> }, "invalid_map_action"> {
  if (token.kind !== "creature") {
    return fail(`${token.label} is a party character: use update_character for its Hit Points.`);
  }
  return token.hp === undefined
    ? fail(
        `${token.label} has no Hit Points tracked: place it again with hp or a creature that has a stat block.`,
      )
    : ok({ ...token, hp: token.hp });
}

function withHp(state: MapState, token: MapToken, current: number): MapState {
  return {
    ...state,
    tokens: state.tokens.map((item) =>
      item.id === token.id && item.hp !== undefined
        ? { ...item, hp: { ...item.hp, current } }
        : item,
    ),
  };
}

/** Takes Hit Points off a creature token; at 0 it is defeated but stays on the map and in the combat order. */
export function damageToken(
  map: GameMap,
  state: MapState,
  token: MapToken,
  amount: number,
  breakdown?: DiceBreakdown,
): MapActionResult {
  const creature = creatureWithHp(token);
  if (!creature.ok) return creature;
  const { current, max } = creature.value.hp;
  const remaining = Math.max(0, current - amount);
  const defeated = remaining === 0 && current > 0;
  const text = `${token.label} takes ${String(amount)} damage (HP ${String(remaining)}/${String(max)})${defeated ? `; ${token.label} defeated` : ""}`;
  const shown = isShown(map, state, token.x, token.y);
  return ok({
    state: withHp(state, token, remaining),
    text,
    feed: shown
      ? defeated
        ? `${token.label} defeated`
        : `${token.label} takes ${String(amount)} damage`
      : undefined,
    revealed: [],
    ...(shown
      ? {
          hit: {
            label: token.label,
            amount,
            current: remaining,
            max,
            ...(breakdown === undefined ? {} : { breakdown }),
          },
        }
      : {}),
  });
}

/** Gives Hit Points back to a creature token, up to its maximum. */
export function healToken(
  map: GameMap,
  state: MapState,
  token: MapToken,
  amount: number,
): MapActionResult {
  const creature = creatureWithHp(token);
  if (!creature.ok) return creature;
  const { current, max } = creature.value.hp;
  const healed = Math.min(max, current + amount);
  const text = `${token.label} regains ${String(healed - current)} HP (HP ${String(healed)}/${String(max)})`;
  return ok({
    state: withHp(state, token, healed),
    text,
    feed: isShown(map, state, token.x, token.y)
      ? `${token.label} regains ${String(healed - current)} HP`
      : undefined,
    revealed: [],
  });
}

/** Starts a combat: round 1, the first combatant that is not defeated to act. */
export function startCombat(
  map: GameMap,
  state: MapState,
  references: readonly string[],
): MapActionResult {
  if (state.combat !== undefined) return fail("A combat is running: call end_combat first.");
  const order: MapToken[] = [];
  for (const reference of references) {
    const found = findToken(state, reference);
    if (!found.ok) return found;
    if (order.some((token) => token.id === found.value.id))
      return fail(`${found.value.label} is twice in the order.`);
    order.push(found.value);
  }
  const combat = activeTurn(order, { round: 1, order: order.map((token) => token.id), turn: 0 }, 0);
  if (combat === undefined) return fail("Every combatant is defeated: choose others.");
  const names = (tokens: readonly MapToken[]): string =>
    `Combat: ${tokens.map((token) => token.label).join(", ")}`;
  const visible = order.filter((token) => isShown(map, state, token.x, token.y));
  return ok({
    state: { ...state, combat },
    text: names(order),
    feed: visible.length === 0 ? undefined : names(visible),
    revealed: [],
  });
}

/** Moves to the next combatant that is not a defeated creature; the round increases when the order wraps. */
export function nextTurn(state: MapState): MapActionResult {
  const { combat } = state;
  if (combat === undefined) return fail("No combat is running: call start_combat first.");
  const next = activeTurn(state.tokens, combat, combat.turn + 1);
  if (next === undefined) return fail("Every combatant is defeated: call end_combat.");
  const token = state.tokens.find((item) => item.id === next.order[next.turn]);
  return ok({
    state: { ...state, combat: next },
    text: `Round ${String(next.round)}: ${token?.label ?? "?"}'s turn`,
    feed: undefined,
    revealed: [],
  });
}

/** Ends the combat. */
export function endCombat(state: MapState): MapActionResult {
  if (state.combat === undefined) return fail("No combat is running.");
  const rest = { ...state };
  delete rest.combat;
  return ok({ state: rest, text: "Combat ended", feed: undefined, revealed: [] });
}

/** Reveals a zone to the players by name (case-insensitive); an unknown name lists the zones. */
export function revealZone(map: GameMap, state: MapState, name: string): MapActionResult {
  const zone = map.zones.find(
    (candidate) => candidate.name.toLowerCase() === name.trim().toLowerCase(),
  );
  if (zone === undefined) {
    return fail(
      `No zone "${name}" on this map. Zones: ${map.zones.map((item) => item.name).join(", ")}.`,
    );
  }
  if (state.revealedZones.includes(zone.name)) {
    return ok({ state, text: `${zone.name} was already revealed`, feed: undefined, revealed: [] });
  }
  const text = `${zone.name} revealed`;
  return ok({
    state: { ...state, revealedZones: [...state.revealedZones, zone.name] },
    text,
    feed: text,
    revealed: [zone.name],
  });
}
