import type { MapState, MapToken } from "../../src/documents.js";
import { parseGameMap, type GameMap } from "../../src/map/schema.js";

export interface MapSpec {
  /** One string per row: `#` wall, `.` floor, `o` floor with a wall block, `d` floor with decor, space empty. */
  rows: readonly string[];
  zones: readonly (readonly [string, number, number, number, number])[];
  party: readonly (readonly [number, number])[];
  creatures?: readonly (readonly [string, number, number])[];
}

/** A Tiled JSON map as Tiled would write it, from a small ASCII drawing. */
export function tiled(spec: MapSpec): Record<string, unknown> {
  const height = spec.rows.length;
  const width = spec.rows[0]?.length ?? 0;
  const cells = spec.rows.flatMap((row) => Array.from(row));
  const layer = (name: string, tile: (cell: string) => number) => ({
    name,
    type: "tilelayer",
    width,
    height,
    data: cells.map(tile),
  });
  let nextId = 1;
  const object = (name: string, x: number, y: number, w = 0, h = 0, point = false) => ({
    id: nextId++,
    name,
    x: x * 16,
    y: y * 16,
    width: w * 16,
    height: h * 16,
    ...(point ? { point: true } : {}),
  });
  return {
    type: "map",
    orientation: "orthogonal",
    infinite: false,
    width,
    height,
    tilewidth: 16,
    tileheight: 16,
    tilesets: [{ firstgid: 1, name: "tiny-dungeon" }],
    layers: [
      layer("floor", (cell) => (cell === "." || cell === "o" || cell === "d" ? 1 : 0)),
      layer("walls", (cell) => (cell === "#" ? 41 : cell === "o" ? 19 : 0)),
      layer("decor", (cell) => (cell === "d" ? 90 : 0)),
      {
        name: "zones",
        type: "objectgroup",
        objects: spec.zones.map(([name, x, y, w, h]) => object(name, x, y, w, h)),
      },
      {
        name: "spawns",
        type: "objectgroup",
        objects: [
          ...spec.party.map(([x, y]) => object("party", x, y, 0, 0, true)),
          ...(spec.creatures ?? []).map(([id, x, y]) => object(id, x, y, 0, 0, true)),
        ],
      },
    ],
  };
}

export function gameMap(spec: MapSpec): GameMap {
  const parsed = parseGameMap(tiled(spec));
  if (!parsed.ok) throw new Error(parsed.error.message);
  return parsed.value;
}

/** Two rooms joined by a doorway at 4,3 (the only gap in the dividing wall). */
export const rooms: MapSpec = {
  rows: ["#########", "#...#...#", "#...#...#", "#.......#", "#########"],
  zones: [
    ["West", 0, 0, 5, 5],
    ["East", 4, 0, 5, 5],
  ],
  party: [
    [1, 1],
    [2, 1],
  ],
  creatures: [["goblin-scouts", 6, 1]],
};

/** A corridor of 12 cells in one zone. */
export const corridor: MapSpec = {
  rows: ["##############", "#............#", "##############"],
  zones: [["Hall", 0, 0, 14, 3]],
  party: [[1, 1]],
};

export const token = (
  id: string,
  kind: MapToken["kind"],
  label: string,
  x: number,
  y: number,
): MapToken => ({
  id,
  kind,
  label,
  x,
  y,
});

export function mapState(
  tokens: MapToken[] = [],
  revealedZones: string[] = [],
  mapId = "test-map",
): MapState {
  return { packId: "test-pack", mapId, tokens, revealedZones };
}
