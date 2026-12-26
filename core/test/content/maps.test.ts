import { describe, expect, it } from "vitest";
import {
  loadPack,
  loadRules,
  type ContentFile,
  type RulesLibrary,
} from "../../src/content/index.js";
import { rooms, tiled, type MapSpec } from "../map/fixtures.js";
import { doc, packFile, rule } from "./fixtures.js";

function rulesOf(rulesFiles: ContentFile[]): RulesLibrary {
  const result = loadRules(rulesFiles);
  if (!result.ok) throw new Error(result.error.message);
  return result.value;
}

const rules = rulesOf([rule("basics", "d20-tests")]);

const files: ContentFile[] = [
  packFile(),
  doc("creatures/goblin-scouts.md", "goblin-scouts", { type: "creature" }),
];
const mapFile = (path: string, spec: MapSpec = rooms): ContentFile => ({
  path,
  content: JSON.stringify(tiled(spec)),
});

function problemsOf(maps: ContentFile[]): string[] {
  const result = loadPack("test", [...files, ...maps], rules);
  return result.ok
    ? []
    : result.error.problems.map((problem) => `${problem.path}: ${problem.message}`);
}

describe("pack maps", () => {
  it("loads valid maps by id and has none without map files", () => {
    const result = loadPack("test", [...files, mapFile("maps/two-rooms.json")], rules);
    expect(result.ok && [...result.value.maps.keys()]).toEqual(["two-rooms"]);
    const bare = loadPack("test", files, rules);
    expect(bare.ok && bare.value.maps.size).toBe(0);
  });

  it("reports a bad path, bad JSON, an invalid map and a spawn that is not a creature of the pack", () => {
    const problems = problemsOf([
      mapFile("maps/Bad Name.json"),
      mapFile("notes/map.json"),
      { path: "maps/broken.json", content: "{" },
      { path: "maps/empty.json", content: "{}" },
      mapFile("maps/dragon-lair.json", { ...rooms, creatures: [["red-dragon", 6, 1]] }),
    ]);
    expect(problems).toEqual([
      expect.stringContaining("notes/map.json: unsupported path"),
      expect.stringContaining("maps/Bad Name.json: the map id"),
      expect.stringContaining("maps/broken.json: invalid JSON"),
      expect.stringContaining("maps/empty.json:"),
      'maps/dragon-lair.json: spawn "red-dragon" is not a creature of the pack',
    ]);
  });
});
