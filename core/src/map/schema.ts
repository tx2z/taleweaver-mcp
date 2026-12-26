import { z } from "zod";
import { err, ok, zodIssuesMessage, type Result } from "../result.js";
import { idSchema } from "../srd/index.js";

/** Largest map, in cells. */
export const MAX_MAP_WIDTH = 40;
export const MAX_MAP_HEIGHT = 30;
export const TILE_SIZE = 16;
/**
 * The Kenney sheets (CC0, 16 px tiles, no spacing) a map may use, by the tileset name written in the map. In a
 * layer a cell holds a gid: the sheet's `firstgid` plus the tile's index in the sheet (row by row), 0 being empty.
 */
export const TILESETS = {
  "tiny-dungeon": { columns: 12, rows: 11 },
  "tiny-town": { columns: 12, rows: 11 },
  "tiny-farm": { columns: 12, rows: 11 },
  "tiny-battle": { columns: 18, rows: 11 },
} as const;
export type TilesetName = keyof typeof TILESETS;
/** Number of tiles in a sheet. */
const tilesetCount = (name: TilesetName): number => TILESETS[name].columns * TILESETS[name].rows;
const tilesetNames = Object.keys(TILESETS) as [TilesetName, ...TilesetName[]];
/** Name of the party start points in the `spawns` layer; any other name is a pack creature id. */
export const PARTY_SPAWN = "party";
/** Path of a map file inside a pack folder; the capture is the map id. */
export const MAP_PATH_PATTERN = /^maps\/([^/]+)\.json$/;
/** Value of an empty cell in `GameMap` layers. */
export const NO_TILE = -1;

const propertySchema = z.looseObject({ name: z.string(), value: z.unknown() });

const tileLayerSchema = z.looseObject({
  type: z.literal("tilelayer"),
  name: z.enum(["floor", "walls", "decor"]),
  width: z.int(),
  height: z.int(),
  data: z.array(z.int().min(0)),
});

const objectLayerSchema = z.looseObject({
  type: z.literal("objectgroup"),
  name: z.enum(["zones", "spawns"]),
  objects: z.array(
    z.looseObject({
      name: z.string(),
      x: z.number(),
      y: z.number(),
      width: z.number().optional(),
      height: z.number().optional(),
      point: z.boolean().optional(),
      properties: z.array(propertySchema).optional(),
    }),
  ),
});

/** The subset of Tiled JSON (.tmj) a pack map may use. */
export const tiledMapSchema = z.looseObject({
  type: z.literal("map"),
  orientation: z.literal("orthogonal"),
  infinite: z.literal(false).optional(),
  width: z.int().min(1).max(MAX_MAP_WIDTH),
  height: z.int().min(1).max(MAX_MAP_HEIGHT),
  tilewidth: z.literal(TILE_SIZE),
  tileheight: z.literal(TILE_SIZE),
  tilesets: z.array(z.looseObject({ firstgid: z.int().min(1), name: z.enum(tilesetNames) })).min(1),
  properties: z.array(propertySchema).optional(),
  layers: z.array(z.discriminatedUnion("type", [tileLayerSchema, objectLayerSchema])),
});

export interface Cell {
  x: number;
  y: number;
}

export interface Zone extends Cell {
  name: string;
  /** Display names by language code, from the zone's `name_<code>` custom properties. */
  names: Readonly<Record<string, string>>;
  width: number;
  height: number;
}

export interface CreatureSpawn extends Cell {
  /** Pack creature id. */
  creature: string;
}

export interface MapTileset {
  firstgid: number;
  name: TilesetName;
}

/** A validated map. Layers hold one tile number (`gid - 1`) per cell, row by row, `NO_TILE` where empty. */
export interface GameMap {
  /** Display name from the map's `name` custom property, when it has one. */
  name?: string | undefined;
  /** Display names by language code, from the map's `name_<code>` custom properties. */
  names: Readonly<Record<string, string>>;
  width: number;
  height: number;
  /** The sheets of the map, in ascending `firstgid` order. */
  tilesets: readonly MapTileset[];
  floor: readonly number[];
  walls: readonly number[];
  decor: readonly number[];
  zones: readonly Zone[];
  partySpawns: readonly Cell[];
  creatureSpawns: readonly CreatureSpawn[];
}

/** The 8 steps around a cell. */
export const DIRECTIONS: readonly (readonly [number, number])[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];

export const cellIndex = (map: Pick<GameMap, "width">, x: number, y: number): number =>
  y * map.width + x;

export const inBounds = (map: Pick<GameMap, "width" | "height">, x: number, y: number): boolean =>
  x >= 0 && y >= 0 && x < map.width && y < map.height;

/** A cell with a floor tile and no wall tile. */
export function isWalkable(map: GameMap, x: number, y: number): boolean {
  if (!inBounds(map, x, y)) return false;
  const index = cellIndex(map, x, y);
  return map.floor[index] !== NO_TILE && map.walls[index] === NO_TILE;
}

/** The sheet and the index inside it of a layer tile number. */
export function resolveTile(
  map: Pick<GameMap, "tilesets">,
  tile: number,
): { sheet: TilesetName; index: number } {
  const gid = tile + 1;
  const tileset = map.tilesets.findLast((candidate) => candidate.firstgid <= gid);
  if (tileset === undefined) throw new Error(`Tile ${String(tile)} belongs to no tileset`);
  return { sheet: tileset.name, index: gid - tileset.firstgid };
}

export const zoneContains = (zone: Zone, x: number, y: number): boolean =>
  x >= zone.x && y >= zone.y && x < zone.x + zone.width && y < zone.y + zone.height;

/** The zones that contain the cell. */
export const zonesAt = (map: GameMap, x: number, y: number): Zone[] =>
  map.zones.filter((zone) => zoneContains(zone, x, y));

/** Per cell, whether it lies in a revealed zone. */
export function revealedMask(map: GameMap, revealedZones: readonly string[]): boolean[] {
  const zones = map.zones.filter((zone) => revealedZones.includes(zone.name));
  return Array.from({ length: map.width * map.height }, (_, index) => {
    const x = index % map.width;
    const y = Math.floor(index / map.width);
    return zones.some((zone) => zoneContains(zone, x, y));
  });
}

const WINDOW_PADDING = 1;

export interface MapWindow {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The bounding box of the revealed cells plus one cell of padding, clamped to the map; the whole map when nothing is revealed. */
export function revealedWindow(map: GameMap, revealed: readonly boolean[]): MapWindow {
  let minX = map.width;
  let minY = map.height;
  let maxX = -1;
  let maxY = -1;
  revealed.forEach((isRevealed, index) => {
    if (!isRevealed) return;
    const x = index % map.width;
    const y = Math.floor(index / map.width);
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  });
  if (maxX < 0) return { x: 0, y: 0, width: map.width, height: map.height };
  const x = Math.max(0, minX - WINDOW_PADDING);
  const y = Math.max(0, minY - WINDOW_PADDING);
  return {
    x,
    y,
    width: Math.min(map.width, maxX + WINDOW_PADDING + 1) - x,
    height: Math.min(map.height, maxY + WINDOW_PADDING + 1) - y,
  };
}

type TiledMap = z.infer<typeof tiledMapSchema>;

/** Tileset rules: ascending, non-overlapping `firstgid` ranges and each sheet used once. */
function tilesetProblems(tilesets: readonly MapTileset[]): string[] {
  const problems: string[] = [];
  tilesets.forEach((tileset, index) => {
    const next = tilesets[index + 1];
    if (next !== undefined && next.firstgid < tileset.firstgid + tilesetCount(tileset.name)) {
      problems.push(
        `tileset "${tileset.name}" overlaps the next one: firstgid ${String(next.firstgid)} is too low`,
      );
    }
    if (tilesets.findIndex((other) => other.name === tileset.name) !== index) {
      problems.push(`tileset "${tileset.name}" appears more than once`);
    }
  });
  return problems;
}

function tileLayer(
  tiled: TiledMap,
  tilesets: readonly MapTileset[],
  name: string,
  problems: string[],
  required: boolean,
): readonly number[] {
  const size = tiled.width * tiled.height;
  const found = tiled.layers.filter((layer) => layer.name === name);
  const layer = found[0];
  if (found.length > 1) problems.push(`layer "${name}" appears more than once`);
  if (layer?.type !== "tilelayer") {
    if (required) problems.push(`tile layer "${name}" is missing`);
    return Array.from({ length: size }, () => NO_TILE);
  }
  if (layer.width !== tiled.width || layer.height !== tiled.height || layer.data.length !== size) {
    problems.push(`layer "${name}" must be ${String(tiled.width)}x${String(tiled.height)} cells`);
  }
  const outOfRange = layer.data.filter(
    (gid) =>
      gid !== 0 &&
      !tilesets.some(
        (tileset) => gid >= tileset.firstgid && gid < tileset.firstgid + tilesetCount(tileset.name),
      ),
  );
  if (outOfRange.length > 0) {
    problems.push(`layer "${name}" has tiles outside every tileset: gid ${String(outOfRange[0])}`);
  }
  return layer.data.map((gid) => gid - 1);
}

function objectLayer(tiled: TiledMap, name: string, problems: string[]) {
  const found = tiled.layers.filter((candidate) => candidate.name === name);
  const layer = found[0];
  if (found.length > 1) problems.push(`layer "${name}" appears more than once`);
  if (layer?.type !== "objectgroup") {
    problems.push(`object layer "${name}" is missing`);
    return [];
  }
  return layer.objects;
}

/** Pixel position and size of a Tiled object in cells; a coordinate off the grid is reported. */
function toCells(label: string, values: readonly number[], problems: string[]): number[] {
  const cells = values.map((value) => value / TILE_SIZE);
  if (cells.some((value) => !Number.isInteger(value)))
    problems.push(`${label} is not aligned to the 16 px grid`);
  return cells;
}

/** The `name_<code>` custom properties of an object as display names by language code; an empty value is reported. */
function readNames(
  label: string,
  properties: readonly z.infer<typeof propertySchema>[] | undefined,
  problems: string[],
): Record<string, string> {
  const names = Object.fromEntries(
    (properties ?? []).flatMap(({ name, value }) => {
      const language = /^name_([a-z]{2}(?:-[A-Z]{2})?)$/.exec(name)?.[1];
      return language === undefined ? [] : [[language, value]];
    }),
  ) as Record<string, unknown>;
  if (Object.values(names).some((value) => typeof value !== "string" || value === "")) {
    problems.push(`${label} has a name_<language> property that is not a non-empty string`);
  }
  return names as Record<string, string>;
}

function readZones(tiled: TiledMap, problems: string[]): Zone[] {
  const zones: Zone[] = [];
  for (const object of objectLayer(tiled, "zones", problems)) {
    const label = `zone "${object.name}"`;
    const [x = 0, y = 0, width = 0, height = 0] = toCells(
      label,
      [object.x, object.y, object.width ?? 0, object.height ?? 0],
      problems,
    );
    const names = readNames(label, object.properties, problems);
    if (object.name === "") problems.push("a zone has no name");
    else if (zones.some((zone) => zone.name.toLowerCase() === object.name.toLowerCase()))
      problems.push(`${label} is repeated`);
    if (width < 1 || height < 1) problems.push(`${label} must be a rectangle`);
    else if (x < 0 || y < 0 || x + width > tiled.width || y + height > tiled.height)
      problems.push(`${label} is outside the map`);
    zones.push({ name: object.name, names, x, y, width, height });
  }
  return zones;
}

function readSpawns(
  tiled: TiledMap,
  problems: string[],
): { party: Cell[]; creatures: CreatureSpawn[] } {
  const party: Cell[] = [];
  const creatures: CreatureSpawn[] = [];
  for (const object of objectLayer(tiled, "spawns", problems)) {
    const label = `spawn "${object.name}"`;
    if (object.point !== true) problems.push(`${label} must be a point`);
    const [x = 0, y = 0] = toCells(label, [object.x, object.y], problems);
    if (object.name === PARTY_SPAWN) party.push({ x, y });
    else if (idSchema.safeParse(object.name).success)
      creatures.push({ creature: object.name, x, y });
    else problems.push(`${label} must be "${PARTY_SPAWN}" or a creature id`);
  }
  if (party.length === 0)
    problems.push(`the spawns layer needs at least one "${PARTY_SPAWN}" point`);
  return { party, creatures };
}

const isWallAt = (map: GameMap, x: number, y: number): boolean =>
  inBounds(map, x, y) && map.walls[cellIndex(map, x, y)] !== NO_TILE;

/** A walkable cell with walls on both sides, left and right or above and below. */
const isDoorway = (map: GameMap, x: number, y: number): boolean =>
  (isWallAt(map, x - 1, y) && isWallAt(map, x + 1, y)) ||
  (isWallAt(map, x, y - 1) && isWallAt(map, x, y + 1));

const cellList = (cells: readonly string[]): string =>
  `${cells.slice(0, 5).join(" ")}${cells.length > 5 ? " ..." : ""}`;

/**
 * Zone rules: every walkable cell and every wall next to a walkable cell lies in a zone, and a walkable cell lies in
 * two zones only when it is a doorway.
 */
function zoneProblems(map: GameMap): string[] {
  const uncovered: string[] = [];
  const unwalled: string[] = [];
  const shared: string[] = [];
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      const inZones = zonesAt(map, x, y).length;
      const label = `${String(x)},${String(y)}`;
      if (isWalkable(map, x, y)) {
        if (inZones === 0) uncovered.push(label);
        else if (inZones > 1 && !isDoorway(map, x, y)) shared.push(label);
      } else if (
        inZones === 0 &&
        isWallAt(map, x, y) &&
        DIRECTIONS.some(([dx, dy]) => isWalkable(map, x + dx, y + dy))
      ) {
        unwalled.push(label);
      }
    }
  }
  return [
    ...(uncovered.length > 0 ? [`walkable cells outside every zone: ${cellList(uncovered)}`] : []),
    ...(unwalled.length > 0
      ? [`walls next to walkable cells outside every zone: ${cellList(unwalled)}`]
      : []),
    ...(shared.length > 0
      ? [`walkable cells in several zones that are not doorways: ${cellList(shared)}`]
      : []),
  ];
}

/**
 * Checks a Tiled JSON map against the supported subset and the content rules: size, tilesets, layers, tile numbers, zones
 * inside the map with unique names, spawns on walkable cells, and the zone coverage rules.
 */
export function parseGameMap(raw: unknown): Result<GameMap> {
  const parsed = tiledMapSchema.safeParse(raw);
  if (!parsed.success) return err("invalid_map", zodIssuesMessage(parsed.error));
  const tiled = parsed.data;
  const problems: string[] = [];
  const spawns = readSpawns(tiled, problems);
  const tilesets = tiled.tilesets
    .map(({ firstgid, name }) => ({ firstgid, name }))
    .sort((a, b) => a.firstgid - b.firstgid);
  problems.push(...tilesetProblems(tilesets));
  const title = tiled.properties?.find((property) => property.name === "name")?.value;
  if (title !== undefined && (typeof title !== "string" || title === "")) {
    problems.push("the map's name property is not a non-empty string");
  }
  const map: GameMap = {
    ...(typeof title === "string" ? { name: title } : {}),
    names: readNames("the map", tiled.properties, problems),
    width: tiled.width,
    height: tiled.height,
    tilesets,
    floor: tileLayer(tiled, tilesets, "floor", problems, true),
    walls: tileLayer(tiled, tilesets, "walls", problems, true),
    decor: tileLayer(tiled, tilesets, "decor", problems, false),
    zones: readZones(tiled, problems),
    partySpawns: spawns.party,
    creatureSpawns: spawns.creatures,
  };
  if (problems.length > 0) return err("invalid_map", [...new Set(problems)].join("; "));

  for (const spawn of [...map.partySpawns, ...map.creatureSpawns]) {
    if (!isWalkable(map, spawn.x, spawn.y)) {
      problems.push(`a spawn at ${String(spawn.x)},${String(spawn.y)} is not on a walkable cell`);
    }
  }
  problems.push(...zoneProblems(map));
  return problems.length > 0 ? err("invalid_map", problems.join("; ")) : ok(map);
}
