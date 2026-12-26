import type { MapState } from "../documents.js";
import { tokenAt, tokenSymbol } from "./play.js";
import { NO_TILE, cellIndex, isWalkable, revealedMask, zonesAt, type GameMap } from "./schema.js";

const range = (from: number, to: number): number[] =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i);

/** One line per token: its symbol, label, id, kind, cell, the zones it stands in and whether they are revealed. */
export function renderTokenLegend(map: GameMap, state: MapState): string[] {
  const visible = revealedMask(map, state.revealedZones);
  const lines = state.tokens.map((token) => {
    const zones = zonesAt(map, token.x, token.y)
      .map((zone) => zone.name)
      .join(" / ");
    const where = zones === "" ? "" : `, in ${zones}`;
    const hidden = visible[cellIndex(map, token.x, token.y)] === true ? "" : ", not revealed";
    const stats = [
      token.side,
      token.hp === undefined ? undefined : `HP ${String(token.hp.current)}/${String(token.hp.max)}`,
      token.ac === undefined ? undefined : `AC ${String(token.ac)}`,
      token.hp?.current === 0 ? "defeated" : undefined,
    ].filter((part) => part !== undefined);
    const statsText = stats.length === 0 ? "" : `: ${stats.join(", ")}`;
    return `${tokenSymbol(token)} = ${token.label} (${token.id}, ${token.kind}, ${String(token.x)},${String(token.y)}${where}${hidden})${statsText}`;
  });
  const { combat } = state;
  const turn = state.tokens.find((token) => token.id === combat?.order[combat.turn]);
  return combat === undefined
    ? lines
    : [
        ...lines,
        `Combat: round ${String(combat.round)}, ${turn?.label ?? "nobody"}'s turn. Order: ${combat.order.map((id) => state.tokens.find((token) => token.id === id)?.label ?? id).join(", ")}.`,
      ];
}

/**
 * The whole map as text for the dungeon master (the players never see it): a grid with column and row numbers
 * (# wall, . revealed floor, , unrevealed floor, one symbol per token), the token legend and the zones with their cells.
 */
export function renderMapText(map: GameMap, state: MapState): string {
  const visible = revealedMask(map, state.revealedZones);
  const used = visible.flatMap((_, index) =>
    map.floor[index] === NO_TILE && map.walls[index] === NO_TILE
      ? []
      : [{ x: index % map.width, y: Math.floor(index / map.width) }],
  );
  const columns = range(Math.min(...used.map((c) => c.x)), Math.max(...used.map((c) => c.x)));
  const rows = range(Math.min(...used.map((c) => c.y)), Math.max(...used.map((c) => c.y)));
  const cellChar = (x: number, y: number): string => {
    const index = cellIndex(map, x, y);
    const token = tokenAt(state, x, y);
    if (token !== undefined) return tokenSymbol(token);
    if (map.walls[index] !== NO_TILE) return "#";
    if (!isWalkable(map, x, y)) return " ";
    return visible[index] === true ? "." : ",";
  };
  const tens = columns
    .map((x, i) => (x % 10 === 0 || i === 0 ? String(Math.floor(x / 10)) : " "))
    .join("");
  const units = columns.map((x) => String(x % 10)).join("");
  const grid = [
    `   ${tens}`,
    `   ${units}`,
    ...rows.map((y) => `${String(y).padStart(2)} ${columns.map((x) => cellChar(x, y)).join("")}`),
  ];
  const zones = map.zones.map(
    (zone) =>
      `${zone.name} (x ${String(zone.x)}-${String(zone.x + zone.width - 1)}, y ${String(zone.y)}-${String(zone.y + zone.height - 1)}, ${state.revealedZones.includes(zone.name) ? "revealed" : "not revealed"})`,
  );
  return [
    `Map ${state.mapId} (${String(map.width)}x${String(map.height)} cells of 5 ft; x runs right, y runs down).`,
    ...grid,
    ...renderTokenLegend(map, state),
    `Zones: ${zones.join(", ")}.`,
  ].join("\n");
}
