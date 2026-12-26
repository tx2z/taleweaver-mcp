import { describe, expect, it } from "vitest";
import {
  NO_TILE,
  isWalkable,
  parseGameMap,
  resolveTile,
  revealedMask,
  revealedWindow,
  zonesAt,
} from "../../src/map/index.js";
import { corridor, gameMap, rooms, tiled, type MapSpec } from "./fixtures.js";

function problemOf(raw: unknown): string {
  const parsed = parseGameMap(raw);
  return parsed.ok ? "" : parsed.error.message;
}

/** The fixture with `change` applied to the parsed JSON. */
function broken(
  change: (json: Record<string, unknown> & { layers: Record<string, unknown>[] }) => unknown,
): string {
  const json = structuredClone(tiled(rooms)) as Record<string, unknown> & {
    layers: Record<string, unknown>[];
  };
  change(json);
  return problemOf(json);
}

/** Overwrites fields of one object of an object layer. */
function patch(
  json: { layers: Record<string, unknown>[] },
  layerName: string,
  index: number,
  fields: object,
): object {
  const objects = layer(json, layerName)["objects"] as object[];
  return Object.assign(objects[index] ?? {}, fields);
}

const layer = (json: { layers: Record<string, unknown>[] }, name: string) => {
  const found = json.layers.find((candidate) => candidate["name"] === name);
  if (found === undefined) throw new Error(name);
  return found;
};

describe("parseGameMap", () => {
  it("reads layers, zones and spawns in cells", () => {
    const map = gameMap(rooms);
    expect([map.width, map.height]).toEqual([9, 5]);
    expect(map.floor[10]).toBe(0);
    expect(map.walls[0]).toBe(40);
    expect(map.walls[10]).toBe(NO_TILE);
    expect(map.zones[1]).toEqual({ name: "East", names: {}, x: 4, y: 0, width: 5, height: 5 });
    expect(map.partySpawns).toEqual([
      { x: 1, y: 1 },
      { x: 2, y: 1 },
    ]);
    expect(map.creatureSpawns).toEqual([{ creature: "goblin-scouts", x: 6, y: 1 }]);
  });

  it("treats walls and empty cells as not walkable and reports the zones of a cell", () => {
    const map = gameMap(rooms);
    expect(isWalkable(map, 1, 1)).toBe(true);
    expect(isWalkable(map, 0, 0)).toBe(false);
    expect(isWalkable(map, 4, 3)).toBe(true);
    expect(isWalkable(map, -1, 0)).toBe(false);
    expect(isWalkable(map, 9, 0)).toBe(false);
    expect(zonesAt(map, 4, 3).map((zone) => zone.name)).toEqual(["West", "East"]);
    expect(zonesAt(map, 1, 1).map((zone) => zone.name)).toEqual(["West"]);
  });

  it("accepts a map without a decor layer", () => {
    const json = structuredClone(tiled(corridor)) as { layers: Record<string, unknown>[] };
    json.layers = json.layers.filter((entry) => entry["name"] !== "decor");
    const parsed = parseGameMap(json);
    expect(parsed.ok && parsed.value.decor.every((tile) => tile === NO_TILE)).toBe(true);
  });

  it("reads tilesets, resolves tiles to a sheet and accepts a map with only the dungeon sheet", () => {
    const legacy = gameMap(rooms);
    expect(legacy.tilesets).toEqual([{ firstgid: 1, name: "tiny-dungeon" }]);
    expect(resolveTile(legacy, 40)).toEqual({ sheet: "tiny-dungeon", index: 40 });

    const json = structuredClone(tiled(rooms)) as Record<string, unknown> & {
      layers: Record<string, unknown>[];
    };
    json["tilesets"] = [
      { firstgid: 133, name: "tiny-farm" },
      { firstgid: 1, name: "tiny-town" },
      { firstgid: 265, name: "tiny-battle" },
    ];
    const data = layer(json, "decor")["data"] as number[];
    data[0] = 133;
    data[1] = 264;
    data[2] = 265 + 197;
    const parsed = parseGameMap(json);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value.tilesets.map((tileset) => tileset.name)).toEqual([
      "tiny-town",
      "tiny-farm",
      "tiny-battle",
    ]);
    expect(resolveTile(parsed.value, 0)).toEqual({ sheet: "tiny-town", index: 0 });
    expect(resolveTile(parsed.value, 131)).toEqual({ sheet: "tiny-town", index: 131 });
    expect(resolveTile(parsed.value, 132)).toEqual({ sheet: "tiny-farm", index: 0 });
    expect(resolveTile(parsed.value, 263)).toEqual({ sheet: "tiny-farm", index: 131 });
    expect(resolveTile(parsed.value, 264)).toEqual({ sheet: "tiny-battle", index: 0 });
  });

  it("rejects an unknown sheet, overlapping or repeated sheets and a gid outside every sheet", () => {
    expect(broken((json) => (json["tilesets"] = [{ firstgid: 1, name: "tiny-ocean" }]))).toContain(
      "tilesets",
    );
    expect(broken((json) => (json["tilesets"] = []))).toContain("tilesets");
    expect(
      broken(
        (json) =>
          (json["tilesets"] = [
            { firstgid: 1, name: "tiny-dungeon" },
            { firstgid: 100, name: "tiny-town" },
          ]),
      ),
    ).toContain("overlaps");
    expect(
      broken(
        (json) =>
          (json["tilesets"] = [
            { firstgid: 1, name: "tiny-dungeon" },
            { firstgid: 133, name: "tiny-dungeon" },
          ]),
      ),
    ).toContain("more than once");
    expect(broken((json) => ((layer(json, "floor")["data"] as number[])[0] = 133))).toContain(
      "outside every tileset",
    );
    expect(
      broken((json) => {
        json["tilesets"] = [
          { firstgid: 1, name: "tiny-dungeon" },
          { firstgid: 200, name: "tiny-town" },
        ];
        (layer(json, "floor")["data"] as number[])[0] = 150;
      }),
    ).toContain("outside every tileset");
  });

  it("reads the display names of a zone from its name_<language> properties", () => {
    const json = structuredClone(tiled(rooms)) as Record<string, unknown> & {
      layers: Record<string, unknown>[];
    };
    patch(json, "zones", 0, {
      properties: [
        { name: "name_es", type: "string", value: "Oeste" },
        { name: "other", value: 1 },
      ],
    });
    const parsed = parseGameMap(json);
    expect(parsed.ok && parsed.value.zones[0]?.names).toEqual({ es: "Oeste" });
    expect(
      broken((other) => patch(other, "zones", 0, { properties: [{ name: "name_es", value: "" }] })),
    ).toContain("name_<language>");
  });

  it("reads the display name of the map from its name and name_<language> properties", () => {
    const json: Record<string, unknown> = structuredClone(tiled(rooms));
    json["properties"] = [
      { name: "name", type: "string", value: "The Rooms" },
      { name: "name_es", type: "string", value: "Las Salas" },
    ];
    const parsed = parseGameMap(json);
    expect(parsed.ok && [parsed.value.name, parsed.value.names]).toEqual([
      "The Rooms",
      { es: "Las Salas" },
    ]);
    expect(gameMap(rooms)).toMatchObject({ names: {} });
    expect(gameMap(rooms).name).toBeUndefined();
    expect(
      broken((other) => Object.assign(other, { properties: [{ name: "name", value: "" }] })),
    ).toContain("name property");
  });

  it("rejects anything outside the supported Tiled subset", () => {
    expect(problemOf("not a map")).not.toBe("");
    expect(broken((json) => (json["orientation"] = "isometric"))).toContain("orientation");
    expect(broken((json) => (json["tilewidth"] = 32))).toContain("tilewidth");
    expect(broken((json) => (json["tilesets"] = [{ firstgid: 1, name: "other" }]))).toContain(
      "tilesets",
    );
    expect(broken((json) => (json["infinite"] = true))).toContain("infinite");
    expect(broken((json) => (json["width"] = 41))).toContain("width");
    expect(broken((json) => (json["height"] = 31))).toContain("height");
    expect(broken((json) => (layer(json, "floor")["data"] = [1, 2, -1]))).toContain("data");
    expect(broken((json) => (layer(json, "floor")["name"] = "ceiling"))).toContain("name");
  });

  it("reports layer problems", () => {
    expect(broken((json) => (layer(json, "floor")["data"] = [1, 1]))).toContain(
      'layer "floor" must be 9x5 cells',
    );
    expect(
      broken((json) => (json.layers = json.layers.filter((entry) => entry["name"] !== "walls"))),
    ).toContain('tile layer "walls" is missing');
    expect(broken((json) => json.layers.push(structuredClone(layer(json, "floor"))))).toContain(
      "appears more than once",
    );
    expect(
      broken((json) => (json.layers = json.layers.filter((entry) => entry["name"] !== "zones"))),
    ).toContain('object layer "zones" is missing');
  });

  it("reports zone problems", () => {
    expect(broken((json) => patch(json, "zones", 1, { name: "west" }))).toContain("is repeated");
    expect(broken((json) => patch(json, "zones", 0, { name: "" }))).toContain("has no name");
    expect(broken((json) => patch(json, "zones", 0, { width: 0 }))).toContain(
      "must be a rectangle",
    );
    expect(broken((json) => patch(json, "zones", 0, { width: 16 * 20 }))).toContain(
      "is outside the map",
    );
    expect(broken((json) => patch(json, "zones", 0, { x: 5 }))).toContain("16 px grid");
  });

  it("reports spawn problems", () => {
    expect(broken((json) => patch(json, "spawns", 0, { point: false }))).toContain(
      "must be a point",
    );
    expect(broken((json) => patch(json, "spawns", 2, { name: "Not An Id" }))).toContain(
      'must be "party" or a creature id',
    );
    expect(broken((json) => (layer(json, "spawns")["objects"] = []))).toContain(
      'at least one "party" point',
    );
    expect(broken((json) => patch(json, "spawns", 0, { x: 0, y: 0 }))).toContain(
      "a spawn at 0,0 is not on a walkable cell",
    );
  });

  it("reports a repeated object layer", () => {
    expect(broken((json) => json.layers.push(structuredClone(layer(json, "zones"))))).toContain(
      'layer "zones" appears more than once',
    );
  });

  it("requires every walkable cell and every wall next to one to be in a zone", () => {
    const message = broken((json) => {
      const zones = layer(json, "zones")["objects"] as unknown[];
      zones.pop();
    });
    expect(message).toContain("walkable cells outside every zone: 5,1 6,1 7,1 5,2 6,2 ...");
    expect(problemOf(tiled({ ...corridor, zones: [["Hall", 0, 0, 5, 3]] }))).toContain(
      "walkable cells outside every zone: 5,1 6,1 7,1 8,1 9,1 ...",
    );
    expect(problemOf(tiled({ ...corridor, zones: [["Hall", 0, 0, 10, 3]] }))).toContain(
      "outside every zone: 10,1 11,1 12,1",
    );
    expect(problemOf(tiled({ ...corridor, zones: [["Hall", 0, 1, 14, 1]] }))).toContain(
      "walls next to walkable cells outside every zone: 0,0 1,0 2,0 3,0 4,0 ...",
    );
  });

  it("lets a walkable cell lie in two zones only when it is a doorway", () => {
    expect(problemOf(tiled(rooms))).toBe("");
    const wideGap = {
      ...rooms,
      rows: ["#########", "#...#...#", "#.......#", "#.......#", "#########"],
    };
    expect(problemOf(tiled(wideGap))).toContain(
      "walkable cells in several zones that are not doorways: 4,2 4,3",
    );
    const vertical: MapSpec = {
      rows: ["###", "#.#", "#.#", "#.#", "###"],
      zones: [
        ["Top", 0, 0, 3, 3],
        ["Bottom", 0, 2, 3, 3],
      ],
      party: [[1, 1]],
    };
    expect(problemOf(tiled(vertical))).toBe("");
  });
});

describe("revealedMask", () => {
  it("marks the cells of the revealed zones", () => {
    const map = gameMap(rooms);
    const mask = revealedMask(map, ["East"]);
    expect(mask[1 * 9 + 5]).toBe(true);
    expect(mask[1 * 9 + 4]).toBe(true);
    expect(mask[1 * 9 + 3]).toBe(false);
    expect(revealedMask(map, []).some(Boolean)).toBe(false);
  });
});

describe("revealedWindow", () => {
  it("is the padded bounding box of the revealed cells, clamped to the map", () => {
    const map = gameMap(rooms);
    const mask = revealedMask(map, ["East"]);
    const window = revealedWindow(map, mask);
    expect(window.x).toBeGreaterThanOrEqual(0);
    expect(window.x + window.width).toBeLessThanOrEqual(map.width);
    expect(window.y + window.height).toBeLessThanOrEqual(map.height);
    mask.forEach((on, index) => {
      if (!on) return;
      const x = index % map.width;
      const y = Math.floor(index / map.width);
      expect(
        x >= window.x &&
          x < window.x + window.width &&
          y >= window.y &&
          y < window.y + window.height,
      ).toBe(true);
    });
  });

  it("is the whole map when nothing is revealed", () => {
    const map = gameMap(rooms);
    expect(revealedWindow(map, revealedMask(map, []))).toEqual({
      x: 0,
      y: 0,
      width: map.width,
      height: map.height,
    });
  });
});
