import { z } from "zod"
import { err, ok, zodIssuesMessage, type Result } from "../result.js"
import { idSchema } from "../srd/index.js"

/** Largest map, in cells. */
export const MAX_MAP_WIDTH = 40
export const MAX_MAP_HEIGHT = 30
/** Geometry of the Tiny Dungeon sheet; a layer cell holds `tile + 1`, 0 being empty. */
export const TILESET_COLUMNS = 12
export const TILESET_ROWS = 11
export const TILE_COUNT = TILESET_COLUMNS * TILESET_ROWS
export const TILE_SIZE = 16
export const TILESET_NAME = "tiny-dungeon"
/** Name of the party start points in the `spawns` layer; any other name is a pack creature id. */
export const PARTY_SPAWN = "party"
/** Path of a map file inside a pack folder; the capture is the map id. */
export const MAP_PATH_PATTERN = /^maps\/([^/]+)\.json$/
/** Value of an empty cell in `GameMap` layers. */
export const NO_TILE = -1

const tileLayerSchema = z.looseObject({
  type: z.literal("tilelayer"),
  name: z.enum(["floor", "walls", "decor"]),
  width: z.int(),
  height: z.int(),
  data: z.array(z.int().min(0).max(TILE_COUNT)),
})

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
    }),
  ),
})

/** The subset of Tiled JSON (.tmj) a pack map may use. */
export const tiledMapSchema = z.looseObject({
  type: z.literal("map"),
  orientation: z.literal("orthogonal"),
  infinite: z.literal(false).optional(),
  width: z.int().min(1).max(MAX_MAP_WIDTH),
  height: z.int().min(1).max(MAX_MAP_HEIGHT),
  tilewidth: z.literal(TILE_SIZE),
  tileheight: z.literal(TILE_SIZE),
  tilesets: z.tuple([z.looseObject({ firstgid: z.literal(1), name: z.literal(TILESET_NAME) })]),
  layers: z.array(z.discriminatedUnion("type", [tileLayerSchema, objectLayerSchema])),
})

export interface Cell {
  x: number
  y: number
}

export interface Zone extends Cell {
  name: string
  width: number
  height: number
}

export interface CreatureSpawn extends Cell {
  /** Pack creature id. */
  creature: string
}

/** A validated map. Layers hold one tile number per cell, row by row, `NO_TILE` where empty. */
export interface GameMap {
  width: number
  height: number
  floor: readonly number[]
  walls: readonly number[]
  decor: readonly number[]
  zones: readonly Zone[]
  partySpawns: readonly Cell[]
  creatureSpawns: readonly CreatureSpawn[]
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
]

export const cellIndex = (map: Pick<GameMap, "width">, x: number, y: number): number => y * map.width + x

export const inBounds = (map: Pick<GameMap, "width" | "height">, x: number, y: number): boolean =>
  x >= 0 && y >= 0 && x < map.width && y < map.height

/** A cell with a floor tile and no wall tile. */
export function isWalkable(map: GameMap, x: number, y: number): boolean {
  if (!inBounds(map, x, y)) return false
  const index = cellIndex(map, x, y)
  return map.floor[index] !== NO_TILE && map.walls[index] === NO_TILE
}

export const zoneContains = (zone: Zone, x: number, y: number): boolean =>
  x >= zone.x && y >= zone.y && x < zone.x + zone.width && y < zone.y + zone.height

/** The zones that contain the cell. */
export const zonesAt = (map: GameMap, x: number, y: number): Zone[] =>
  map.zones.filter((zone) => zoneContains(zone, x, y))

/** Per cell, whether it lies in a revealed zone. */
export function revealedMask(map: GameMap, revealedZones: readonly string[]): boolean[] {
  const zones = map.zones.filter((zone) => revealedZones.includes(zone.name))
  return Array.from({ length: map.width * map.height }, (_, index) => {
    const x = index % map.width
    const y = Math.floor(index / map.width)
    return zones.some((zone) => zoneContains(zone, x, y))
  })
}

const WINDOW_PADDING = 1

export interface MapWindow {
  x: number
  y: number
  width: number
  height: number
}

/** The bounding box of the revealed cells plus one cell of padding, clamped to the map; the whole map when nothing is revealed. */
export function revealedWindow(map: GameMap, revealed: readonly boolean[]): MapWindow {
  let minX = map.width
  let minY = map.height
  let maxX = -1
  let maxY = -1
  revealed.forEach((isRevealed, index) => {
    if (!isRevealed) return
    const x = index % map.width
    const y = Math.floor(index / map.width)
    minX = Math.min(minX, x)
    maxX = Math.max(maxX, x)
    minY = Math.min(minY, y)
    maxY = Math.max(maxY, y)
  })
  if (maxX < 0) return { x: 0, y: 0, width: map.width, height: map.height }
  const x = Math.max(0, minX - WINDOW_PADDING)
  const y = Math.max(0, minY - WINDOW_PADDING)
  return {
    x,
    y,
    width: Math.min(map.width, maxX + WINDOW_PADDING + 1) - x,
    height: Math.min(map.height, maxY + WINDOW_PADDING + 1) - y,
  }
}

type TiledMap = z.infer<typeof tiledMapSchema>

function tileLayer(tiled: TiledMap, name: string, problems: string[], required: boolean): readonly number[] {
  const size = tiled.width * tiled.height
  const found = tiled.layers.filter((layer) => layer.name === name)
  const layer = found[0]
  if (found.length > 1) problems.push(`layer "${name}" appears more than once`)
  if (layer?.type !== "tilelayer") {
    if (required) problems.push(`tile layer "${name}" is missing`)
    return Array.from({ length: size }, () => NO_TILE)
  }
  if (layer.width !== tiled.width || layer.height !== tiled.height || layer.data.length !== size) {
    problems.push(`layer "${name}" must be ${String(tiled.width)}x${String(tiled.height)} cells`)
  }
  return layer.data.map((gid) => gid - 1)
}

function objectLayer(tiled: TiledMap, name: string, problems: string[]) {
  const found = tiled.layers.filter((candidate) => candidate.name === name)
  const layer = found[0]
  if (found.length > 1) problems.push(`layer "${name}" appears more than once`)
  if (layer?.type !== "objectgroup") {
    problems.push(`object layer "${name}" is missing`)
    return []
  }
  return layer.objects
}

/** Pixel position and size of a Tiled object in cells; a coordinate off the grid is reported. */
function toCells(label: string, values: readonly number[], problems: string[]): number[] {
  const cells = values.map((value) => value / TILE_SIZE)
  if (cells.some((value) => !Number.isInteger(value))) problems.push(`${label} is not aligned to the 16 px grid`)
  return cells
}

function readZones(tiled: TiledMap, problems: string[]): Zone[] {
  const zones: Zone[] = []
  for (const object of objectLayer(tiled, "zones", problems)) {
    const label = `zone "${object.name}"`
    const [x = 0, y = 0, width = 0, height = 0] = toCells(
      label,
      [object.x, object.y, object.width ?? 0, object.height ?? 0],
      problems,
    )
    if (object.name === "") problems.push("a zone has no name")
    else if (zones.some((zone) => zone.name.toLowerCase() === object.name.toLowerCase()))
      problems.push(`${label} is repeated`)
    if (width < 1 || height < 1) problems.push(`${label} must be a rectangle`)
    else if (x < 0 || y < 0 || x + width > tiled.width || y + height > tiled.height)
      problems.push(`${label} is outside the map`)
    zones.push({ name: object.name, x, y, width, height })
  }
  return zones
}

function readSpawns(tiled: TiledMap, problems: string[]): { party: Cell[]; creatures: CreatureSpawn[] } {
  const party: Cell[] = []
  const creatures: CreatureSpawn[] = []
  for (const object of objectLayer(tiled, "spawns", problems)) {
    const label = `spawn "${object.name}"`
    if (object.point !== true) problems.push(`${label} must be a point`)
    const [x = 0, y = 0] = toCells(label, [object.x, object.y], problems)
    if (object.name === PARTY_SPAWN) party.push({ x, y })
    else if (idSchema.safeParse(object.name).success) creatures.push({ creature: object.name, x, y })
    else problems.push(`${label} must be "${PARTY_SPAWN}" or a creature id`)
  }
  if (party.length === 0) problems.push(`the spawns layer needs at least one "${PARTY_SPAWN}" point`)
  return { party, creatures }
}

const isWallAt = (map: GameMap, x: number, y: number): boolean =>
  inBounds(map, x, y) && map.walls[cellIndex(map, x, y)] !== NO_TILE

/** A walkable cell with walls on both sides, left and right or above and below. */
const isDoorway = (map: GameMap, x: number, y: number): boolean =>
  (isWallAt(map, x - 1, y) && isWallAt(map, x + 1, y)) || (isWallAt(map, x, y - 1) && isWallAt(map, x, y + 1))

const cellList = (cells: readonly string[]): string => `${cells.slice(0, 5).join(" ")}${cells.length > 5 ? " ..." : ""}`

/**
 * Zone rules: every walkable cell and every wall next to a walkable cell lies in a zone, and a walkable cell lies in
 * two zones only when it is a doorway.
 */
function zoneProblems(map: GameMap): string[] {
  const uncovered: string[] = []
  const unwalled: string[] = []
  const shared: string[] = []
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      const inZones = zonesAt(map, x, y).length
      const label = `${String(x)},${String(y)}`
      if (isWalkable(map, x, y)) {
        if (inZones === 0) uncovered.push(label)
        else if (inZones > 1 && !isDoorway(map, x, y)) shared.push(label)
      } else if (
        inZones === 0 &&
        isWallAt(map, x, y) &&
        DIRECTIONS.some(([dx, dy]) => isWalkable(map, x + dx, y + dy))
      ) {
        unwalled.push(label)
      }
    }
  }
  return [
    ...(uncovered.length > 0 ? [`walkable cells outside every zone: ${cellList(uncovered)}`] : []),
    ...(unwalled.length > 0 ? [`walls next to walkable cells outside every zone: ${cellList(unwalled)}`] : []),
    ...(shared.length > 0 ? [`walkable cells in several zones that are not doorways: ${cellList(shared)}`] : []),
  ]
}

/**
 * Checks a Tiled JSON map against the supported subset and the content rules: size, layers, tile numbers, zones
 * inside the map with unique names, spawns on walkable cells, and the zone coverage rules.
 */
export function parseGameMap(raw: unknown): Result<GameMap> {
  const parsed = tiledMapSchema.safeParse(raw)
  if (!parsed.success) return err("invalid_map", zodIssuesMessage(parsed.error))
  const tiled = parsed.data
  const problems: string[] = []
  const spawns = readSpawns(tiled, problems)
  const map: GameMap = {
    width: tiled.width,
    height: tiled.height,
    floor: tileLayer(tiled, "floor", problems, true),
    walls: tileLayer(tiled, "walls", problems, true),
    decor: tileLayer(tiled, "decor", problems, false),
    zones: readZones(tiled, problems),
    partySpawns: spawns.party,
    creatureSpawns: spawns.creatures,
  }
  if (problems.length > 0) return err("invalid_map", [...new Set(problems)].join("; "))

  for (const spawn of [...map.partySpawns, ...map.creatureSpawns]) {
    if (!isWalkable(map, spawn.x, spawn.y)) {
      problems.push(`a spawn at ${String(spawn.x)},${String(spawn.y)} is not on a walkable cell`)
    }
  }
  problems.push(...zoneProblems(map))
  return problems.length > 0 ? err("invalid_map", problems.join("; ")) : ok(map)
}
