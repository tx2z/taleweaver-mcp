import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { expect, it } from "vitest"
import { mapFor } from "../src/lib/maps"
import { partyZones, screenMode, zoneLabel } from "../src/lib/screen"
import { caveMap } from "./fixtures"

it("is the scene mode when a map is in play, or fails to load, and the rest mode otherwise", () => {
  const map = mapFor(caveMap.packId, caveMap.mapId)
  if (map === undefined) throw new Error("the cave map is missing")
  expect(screenMode({ map, state: caveMap })).toBe("scene")
  expect(screenMode("error")).toBe("scene")
  expect(screenMode("none")).toBe("rest")
})

it("names the zones the party's characters stand in, not the creatures'", () => {
  const map = mapFor(caveMap.packId, caveMap.mapId)
  if (map === undefined) throw new Error("the cave map is missing")
  expect(partyZones({ map, state: caveMap }, "en")).toEqual(["Cave Mouth"])
  expect(partyZones({ map, state: caveMap }, "es")).toEqual(["Boca de la Cueva"])
})

it("never forces uppercase on the text of a component, since the pixel font lacks accented capitals", () => {
  const dir = join(import.meta.dirname, "../src/components")
  const files = readdirSync(dir, { recursive: true, encoding: "utf8" }).filter((file) => file.endsWith(".tsx"))
  const offenders = files.filter((file) => /\buppercase\b/.test(readFileSync(join(dir, file), "utf8")))
  expect(files.length).toBeGreaterThan(0)
  expect(offenders).toEqual([])
})

it("names a revealed zone in the language, and keeps a name the map does not know", () => {
  const map = mapFor(caveMap.packId, caveMap.mapId)
  if (map === undefined) throw new Error("the cave map is missing")
  expect(zoneLabel(map, "Cave Mouth", "es-MX")).toBe("Boca de la Cueva")
  expect(zoneLabel(map, "Cave Mouth", "en")).toBe("Cave Mouth")
  expect(zoneLabel(map, "Old Well", "es")).toBe("Old Well")
})
