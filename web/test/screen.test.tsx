import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { mapFor } from "../src/lib/maps";
import {
  mapLabels,
  partyZones,
  sceneWindow,
  screenMode,
  zoneLabel,
} from "../src/lib/screen";
import { caveMap } from "./fixtures";

it("is the scene mode when a map is in play, or fails to load, and the rest mode otherwise", () => {
  const map = mapFor(caveMap.packId, caveMap.mapId);
  if (map === undefined) throw new Error("the cave map is missing");
  expect(screenMode({ map, state: caveMap })).toBe("scene");
  expect(screenMode("error")).toBe("scene");
  expect(screenMode("none")).toBe("rest");
});

it("names the zones the party's characters stand in, not the creatures'", () => {
  const map = mapFor(caveMap.packId, caveMap.mapId);
  if (map === undefined) throw new Error("the cave map is missing");
  expect(partyZones({ map, state: caveMap }, "en")).toEqual(["Cave Mouth"]);
  expect(partyZones({ map, state: caveMap }, "es")).toEqual([
    "Boca de la Cueva",
  ]);
});

it("never forces uppercase on the text of a component, since the pixel font lacks accented capitals", () => {
  const dir = join(import.meta.dirname, "../src/components");
  const files = readdirSync(dir, { recursive: true, encoding: "utf8" }).filter(
    (file) => file.endsWith(".tsx"),
  );
  const offenders = files.filter((file) =>
    /\buppercase\b/.test(readFileSync(join(dir, file), "utf8")),
  );
  expect(files.length).toBeGreaterThan(0);
  expect(offenders).toEqual([]);
});

it("names a revealed zone in the language, and keeps a name the map does not know", () => {
  const map = mapFor(caveMap.packId, caveMap.mapId);
  if (map === undefined) throw new Error("the cave map is missing");
  expect(zoneLabel(map, "Cave Mouth", "es-MX")).toBe("Boca de la Cueva");
  expect(zoneLabel(map, "Cave Mouth", "en")).toBe("Cave Mouth");
  expect(zoneLabel(map, "Old Well", "es")).toBe("Old Well");
});

it("shows the scene around the zone the party is in, not around zones revealed elsewhere", () => {
  const map = mapFor("aethermoor", "whispering-woods");
  if (map === undefined) throw new Error("the woods map is missing");
  const state = {
    ...caveMap,
    mapId: "whispering-woods",
    tokens: [
      {
        id: "t1",
        kind: "character" as const,
        characterId: "k1",
        label: "Brunhild",
        x: 3,
        y: 22,
      },
    ],
    revealedZones: ["Goblin Camp", "Forest Road"],
  };
  expect(sceneWindow({ map, state })).toEqual({
    x: 0,
    y: 18,
    width: 30,
    height: 6,
  });
  expect(sceneWindow({ map, state: { ...state, tokens: [] } })).toEqual({
    x: 0,
    y: 0,
    width: 30,
    height: 24,
  });
});

it("names the maps and zones of map events by the event's own map, and the current map for old events", () => {
  const caves = mapFor("aethermoor", "crystal-caves");
  const labels = mapLabels("aethermoor", caves, "es");
  expect(labels.zone("Goblin Camp", "whispering-woods")).toBe(
    "Campamento Goblin",
  );
  expect(labels.zone("Cave Mouth", undefined)).toBe("Boca de la Cueva");
  expect(labels.zone("Unknown", "no-such-map")).toBe("Unknown");
  expect(labels.map("whispering-woods")).toBe("El Bosque de los Susurros");
  expect(mapLabels("aethermoor", undefined, "en").map("aethermoor-world")).toBe(
    "Aethermoor",
  );
  expect(labels.map("no-such-map")).toBe("no-such-map");
});
