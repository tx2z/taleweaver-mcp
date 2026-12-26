import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  ESSENTIAL_RULE_IDS,
  isProblem,
  loadPack,
  loadRules,
  lookup,
  packSummary,
  parseDocument,
  type ContentFile,
  type PuzzleDoc,
  type RulesLibrary,
} from "../../src/content/index.js";

import { MAP_PATH_PATTERN } from "../../src/map/index.js";

const repoRoot = join(import.meta.dirname, "../../..");

function readTree(root: string): ContentFile[] {
  return readdirSync(root, { recursive: true, encoding: "utf8" })
    .map((entry) => entry.split("\\").join("/"))
    .filter((entry) => entry.endsWith(".md") || MAP_PATH_PATTERN.test(entry))
    .sort()
    .map((path) => ({ path, content: readFileSync(join(root, path), "utf8") }));
}

function loadRealRules(): RulesLibrary {
  const result = loadRules(readTree(join(repoRoot, "rules")));
  if (!result.ok) throw new Error(result.error.message);
  return result.value;
}

describe("real content", () => {
  it("pack images contain no active content", () => {
    const active = /<script|\son[a-z]+\s*=|<foreignObject|javascript:/i;
    const packsDir = join(repoRoot, "packs");
    const images = readdirSync(packsDir, { recursive: true, encoding: "utf8" }).filter((entry) =>
      entry.endsWith(".svg"),
    );
    expect(images.length).toBeGreaterThan(0);
    for (const image of images)
      expect(readFileSync(join(packsDir, image), "utf8")).not.toMatch(active);
  });

  it("loads the Aethermoor maps with their zones and Spanish names", () => {
    const loaded = loadPack(
      "aethermoor",
      readTree(join(repoRoot, "packs/aethermoor")),
      loadRealRules(),
    );
    if (!loaded.ok) throw new Error(loaded.error.message);
    const zones = (mapId: string) => loaded.value.maps.get(mapId)?.zones.map((zone) => zone.name);
    expect(zones("aethermoor-world")).toHaveLength(10);
    expect(zones("whispering-woods")).toEqual([
      "Standing Stones",
      "Goblin Camp",
      "Mossy Trail",
      "Fairy Clearing",
      "Forest Road",
    ]);
    expect(zones("millbrook")).toEqual(["Mill and Pond", "Houses", "Farm", "Village Square"]);
    for (const mapId of ["aethermoor-world", "whispering-woods", "millbrook"]) {
      const map = loaded.value.maps.get(mapId);
      expect(map?.tilesets.map((tileset) => tileset.name)).toEqual([
        "tiny-town",
        "tiny-farm",
        "tiny-battle",
      ]);
    }
    for (const map of loaded.value.maps.values()) {
      for (const zone of map.zones) expect(zone.names["es"], zone.name).toBeTruthy();
    }
    expect(loaded.value.byId.get("millbrook-village")?.meta.names).toEqual({
      es: "Aldea de Millbrook",
    });
  });

  it("every pack cover is a file in the pack folder", () => {
    const packsDir = join(repoRoot, "packs");
    for (const entry of readdirSync(packsDir, { withFileTypes: true }).filter((e) =>
      e.isDirectory(),
    )) {
      const manifest = parseDocument({
        path: "pack.md",
        content: readFileSync(join(packsDir, entry.name, "pack.md"), "utf8"),
      });
      const cover =
        !isProblem(manifest) && manifest.meta.type === "pack" ? manifest.meta.cover : undefined;
      if (cover !== undefined) expect(existsSync(join(packsDir, entry.name, cover))).toBe(true);
    }
  });

  it("rules pass validation and contain the essential rules", () => {
    const rules = loadRealRules();
    for (const id of ESSENTIAL_RULE_IDS) expect(rules.byId.get(id)?.meta.type).toBe("rule");
  });

  it("every pack passes validation with zero problems", () => {
    const rules = loadRealRules();
    const packsDir = join(repoRoot, "packs");
    const packIds = readdirSync(packsDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);
    expect(packIds).toContain("aethermoor");

    for (const packId of packIds) {
      const result = loadPack(packId, readTree(join(packsDir, packId)), rules);
      expect(result.ok ? [] : result.error.problems).toEqual([]);
      if (result.ok) {
        const summary = packSummary(result.value);
        expect(summary.premise).not.toBe("");
        expect(summary.language).toBe(packId === "aethermoor" ? "en" : summary.language);
        for (const doc of result.value.docs.filter(
          (candidate) => candidate.meta.type === "puzzle",
        )) {
          expect((doc as PuzzleDoc).meta.answers.length).toBeGreaterThan(0);
          const hintLine = doc.body.split("\n").find((line) => line.includes("second hint")) ?? "";
          expect(hintLine).toContain("(see `puzzle_hint`)");
          expect(hintLine).not.toMatch(/DC|`check`/);
        }
      }
    }
  });

  it("every outlined document is fully reachable through its intro and its sections", () => {
    const rules = loadRealRules();
    const loaded = loadPack("aethermoor", readTree(join(repoRoot, "packs/aethermoor")), rules);
    if (!loaded.ok) throw new Error(loaded.error.message);
    const pack = loaded.value;
    const docs = [...pack.docs, ...rules.docs.filter((doc) => !pack.byId.has(doc.meta.id))];
    let outlined = 0;
    for (const doc of docs) {
      const id = doc.meta.id;
      const outline = lookup(pack, rules, id);
      if (outline.kind !== "outline") continue;
      outlined += 1;
      const intro = outline.entity.sections[0]?.text ?? "";
      const visible = doc.sections.filter(
        (section) => !(doc.meta.type === "puzzle" && section.heading === "Resolution"),
      );
      for (const section of visible) {
        if (section.heading === "") {
          const asked = lookup(pack, rules, id, "Intro");
          const reachable =
            intro === section.text.replaceAll(/\s+/g, " ").trim() || asked.kind === "entity";
          expect(reachable, `${id}: preamble`).toBe(true);
          if (asked.kind === "entity") expect(asked.entity.sections[0]?.text).toBe(section.text);
        } else {
          const asked = lookup(pack, rules, id, section.heading);
          expect(
            asked.kind === "entity" && asked.entity.sections.map((entry) => entry.text),
            `${id}: ${section.heading}`,
          ).toContain(section.text);
        }
      }
    }
    expect(outlined).toBeGreaterThan(0);
  });

  it("never leaves the content of a preamble-heavy document unreadable", () => {
    const rules = loadRealRules();
    const loaded = loadPack("aethermoor", readTree(join(repoRoot, "packs/aethermoor")), rules);
    if (!loaded.ok) throw new Error(loaded.error.message);
    for (const id of [
      "adventuring-gear",
      "weapons",
      "feather-token",
      "actions",
      "wand-of-wonder",
    ]) {
      const found = lookup(loaded.value, rules, id);
      const readable =
        found.kind === "entity" ||
        (found.kind === "outline" && found.headings.some((entry) => entry.heading === "Intro"));
      expect(readable, id).toBe(true);
    }
  });
});
