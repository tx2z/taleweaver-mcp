import { describe, expect, it } from "vitest";
import {
  ESSENTIAL_RULE_IDS,
  MAX_MATCHES,
  MAX_MORE_IDS,
  checkPuzzleAnswer,
  getPuzzle,
  loadPack,
  loadRules,
  lookup,
  nextHint,
  rulesForLevel,
  type PackLibrary,
  type PuzzleDoc,
  type RulesLibrary,
} from "../../src/content/index.js";
import { doc, packFile, puzzleFile, rule } from "./fixtures.js";

function build(): { pack: PackLibrary; rules: RulesLibrary } {
  const rulesResult = loadRules([
    rule("basics", "d20-tests", 1, "# D20 Tests\n\nRoll a d20 to resolve uncertainty."),
    rule("basics", "advantage-and-disadvantage", 1),
    rule("basics", "ability-checks", 1),
    rule("basics", "travel", 1, "# Travel\n\nPace and distance."),
    rule("combat", "cleave", 3),
    doc("attribution.md", "attribution", { type: "rule", extra: "level: 1\n" }),
    rule("monsters", "goblin-warrior"),
  ]);
  if (!rulesResult.ok) throw new Error(rulesResult.error.message);
  const files = [
    packFile(),
    puzzleFile(),
    doc("locations/mill.md", "mill", {
      name: "Millbrook Village",
      body: "## Description\n\nA quiet village by a river.",
    }),
    doc("npcs/elder.md", "elder", {
      type: "npc",
      name: "Elder Bronwin",
      body: "## Details\n\nLives in Millbrook.",
    }),
    doc("creatures/gob.md", "gob", {
      type: "creature",
      name: "Goblins",
      extra: "srd: goblin-warrior\n",
    }),
    ...Array.from({ length: 6 }, (_, index) =>
      doc(`adventures/many-${String(index)}.md`, `many-${String(index)}`, {
        type: "adventure",
        body: "Beacon lore.",
      }),
    ),
  ];
  const packResult = loadPack("test", files, rulesResult.value);
  if (!packResult.ok) throw new Error(packResult.error.message);
  return { pack: packResult.value, rules: rulesResult.value };
}

const { pack, rules } = build();

describe("lookup", () => {
  it("returns an exact id match from the pack before rules", () => {
    const result = lookup(pack, rules, "mill");
    expect(result.kind === "entity" && result.entity).toMatchObject({
      source: "pack",
      name: "Millbrook Village",
    });
  });

  it("falls back to rules ids and exposes the rule level", () => {
    const result = lookup(pack, rules, "cleave");
    expect(result.kind === "entity" && result.entity).toMatchObject({
      source: "rules",
      type: "rule",
      level: 3,
    });
  });

  it("exposes the srd id of a creature without inlining it", () => {
    const result = lookup(pack, rules, "gob");
    expect(result.kind === "entity" && result.entity.srd).toBe("goblin-warrior");
  });

  it("never returns answers, hints or the resolution of a puzzle", () => {
    const result = lookup(pack, rules, "echo");
    const json = JSON.stringify(result);
    expect(json).toContain("I speak without a mouth");
    for (const secret of ["an echo", "Think of caves", "It repeats", "investigation", "fades"]) {
      expect(json).not.toContain(secret);
    }
  });

  it("does not match on puzzle resolution text", () => {
    expect(lookup(pack, rules, "fades")).toEqual({
      kind: "matches",
      matches: [],
      more: 0,
      moreIds: [],
    });
  });

  it("searches case and accent-insensitively, ranking name over tag over body", () => {
    const result = lookup(pack, rules, "MILLBRÓOK");
    expect(result.kind === "matches" && result.matches.map((match) => match.id)).toEqual([
      "mill",
      "elder",
    ]);
    const tag = lookup(pack, rules, "tag");
    expect(tag.kind === "matches" && tag.matches[0]?.excerpt).toBeTruthy();
  });

  it("requires every token and returns an excerpt around the hit", () => {
    const result = lookup(pack, rules, "river village");
    expect(result.kind === "matches" && result.matches[0]?.excerpt).toContain(
      "quiet village by a river",
    );
    expect(lookup(pack, rules, "river dragon")).toEqual({
      kind: "matches",
      matches: [],
      more: 0,
      moreIds: [],
    });
  });

  it("caps matches and counts the rest", () => {
    const result = lookup(pack, rules, "beacon");
    expect(result.kind === "matches" && result.matches).toHaveLength(MAX_MATCHES);
    expect(result.kind === "matches" && result.more).toBe(1);
    expect(result.kind === "matches" && result.moreIds).toHaveLength(1);
  });

  it("lists at most 20 ids of the matches beyond the shown ones", () => {
    const files = [
      packFile(),
      ...Array.from({ length: 30 }, (_, index) =>
        doc(`adventures/lots-${String(index)}.md`, `lots-${String(index)}`, {
          type: "adventure",
          body: "Zonk lore.",
        }),
      ),
    ];
    const loaded = loadPack("big", files, rules);
    if (!loaded.ok) throw new Error(loaded.error.message);
    const result = lookup(loaded.value, rules, "zonk");
    expect(result.kind === "matches" && result.more).toBe(30 - MAX_MATCHES);
    expect(result.kind === "matches" && result.moreIds).toHaveLength(MAX_MORE_IDS);
  });

  it("returns no matches for a blank query", () => {
    expect(lookup(pack, rules, "  ")).toEqual({
      kind: "matches",
      matches: [],
      more: 0,
      moreIds: [],
    });
  });

  it("truncates long bodies with ellipses", () => {
    const long = doc("locations/long.md", "long", {
      body: `${"x ".repeat(200)}needle ${"y ".repeat(200)}`,
    });
    const result = loadPack("t", [packFile(), long], rules);
    const found = result.ok ? lookup(result.value, rules, "needle") : undefined;
    expect(found?.kind === "matches" && found.matches[0]?.excerpt).toMatch(/^….*needle.*…$/);
  });
});

describe("lookup: long documents and sections", () => {
  const longBody = `Intro line of the scene collection.\n\n## Scene One\n\n${"one ".repeat(400)}\n\n## Scene Two\n\n${"two ".repeat(400)}`;
  const long = doc("adventures/long.md", "long", { type: "adventure", body: longBody });
  const result = loadPack("t", [packFile(), puzzleFile(), long], rules);
  if (!result.ok) throw new Error(result.error.message);
  const longPack = result.value;

  it("returns an intro and the section headings for a long document", () => {
    const outline = lookup(longPack, rules, "long");
    expect(outline.kind).toBe("outline");
    if (outline.kind !== "outline") return;
    expect(outline.headings.map((entry) => entry.heading)).toEqual(["Scene One", "Scene Two"]);
    expect(JSON.stringify(outline.entity.sections).length).toBeLessThan(600);
    expect(JSON.stringify(outline.entity.sections)).toContain("Intro line");
  });

  it("returns one section, matched case-insensitively, and lists the headings when it is unknown", () => {
    const one = lookup(longPack, rules, "long", "scene TWO");
    expect(one.kind === "entity" && one.entity.sections).toEqual([
      { heading: "Scene Two", text: "two ".repeat(400).trim() },
    ]);
    const missing = lookup(longPack, rules, "long", "Scene Three");
    expect(missing).toMatchObject({ kind: "no_section", id: "long" });
  });

  it("finds a ### subsection by its heading and lists it under its parent", () => {
    const scenes = doc("adventures/scenes.md", "scenes", {
      type: "adventure",
      body: `## Details\n\nIntro.\n\n### Old Mill\n\n${"mill ".repeat(400)}\n\n### Dark Cave\n\n${"cave ".repeat(400)}\n\n## Hooks\n\nA hook.`,
    });
    const loaded = loadPack("t", [packFile(), scenes], rules);
    if (!loaded.ok) throw new Error(loaded.error.message);
    const outline = lookup(loaded.value, rules, "scenes");
    expect(
      outline.kind === "outline" && outline.headings.map((entry) => [entry.heading, entry.parent]),
    ).toEqual([
      ["Details", undefined],
      ["Old Mill", "Details"],
      ["Dark Cave", "Details"],
      ["Hooks", undefined],
    ]);
    const cave = lookup(loaded.value, rules, "scenes", "dark cave");
    expect(cave.kind === "entity" && cave.entity.sections).toEqual([
      { heading: "Details > Dark Cave", text: "cave ".repeat(400).trim() },
    ]);
  });

  it("makes a long preamble addressable as Intro and returns heading-less documents whole", () => {
    const table = `| a | b |\n${"| row | row |\n".repeat(60)}`;
    const withTable = doc("adventures/table.md", "table", {
      type: "adventure",
      body: `${table}\n## Notes\n\nA note.\n\n## More\n\n${"filler ".repeat(500)}`,
    });
    const flat = doc("adventures/flat.md", "flat", { type: "adventure", body: `${table}${table}` });
    const loaded = loadPack("t", [packFile(), withTable, flat], rules);
    if (!loaded.ok) throw new Error(loaded.error.message);
    const outline = lookup(loaded.value, rules, "table");
    expect(outline.kind === "outline" && outline.headings[0]?.heading).toBe("Intro");
    const intro = lookup(loaded.value, rules, "table", "intro");
    expect(intro.kind === "entity" && intro.entity.sections[0]?.text).toBe(table.trim());
    expect(lookup(loaded.value, rules, "flat").kind).toBe("entity");
  });

  it("keeps the parent of a ### subsection and accepts Parent > Heading to pick between equal headings", () => {
    const body = `## One\n\n### Shared\n\n${"a ".repeat(900)}\n\n## Two\n\n### Shared\n\n${"b ".repeat(900)}`;
    const dup = doc("adventures/dup.md", "dup", { type: "adventure", body });
    const loaded = loadPack("t", [packFile(), dup], rules);
    if (!loaded.ok) throw new Error(loaded.error.message);
    const both = lookup(loaded.value, rules, "dup", "shared");
    expect(both.kind === "entity" && both.entity.sections.map((entry) => entry.heading)).toEqual([
      "One > Shared",
      "Two > Shared",
    ]);
    const two = lookup(loaded.value, rules, "dup", "two > shared");
    expect(two.kind === "entity" && two.entity.sections.map((entry) => entry.heading)).toEqual([
      "Two > Shared",
    ]);
  });

  it("returns short documents whole and keeps a puzzle resolution hidden even when asked", () => {
    expect(lookup(longPack, rules, "echo").kind).toBe("entity");
    expect(lookup(longPack, rules, "echo", "Resolution").kind).toBe("no_section");
    expect(lookup(longPack, rules, "echo", "Description").kind).toBe("entity");
  });

  it("lists compact matches without bodies for a text search", () => {
    const found = lookup(longPack, rules, "scene");
    expect(found.kind === "matches" && JSON.stringify(found).length).toBeLessThan(900);
  });
});

describe("rulesForLevel", () => {
  it("returns essentials in full and the rest as an index, filtered by level", () => {
    const level1 = rulesForLevel(rules, 1);
    expect(level1.essential.map((entry) => entry.id)).toEqual(ESSENTIAL_RULE_IDS);
    expect(level1.essential[0]?.text).toContain("Roll a d20");
    expect(level1.essential[0]?.text.startsWith("# ")).toBe(false);
    expect(level1.index).toEqual([
      { category: "basics", rules: [{ id: "travel", name: "travel" }] },
      { category: "general", rules: [{ id: "attribution", name: "attribution" }] },
      { category: "monsters", rules: [{ id: "goblin-warrior", name: "goblin-warrior" }] },
    ]);
    expect(rulesForLevel(rules, 3).index.some((group) => group.category === "combat")).toBe(true);
  });
});

describe("puzzles", () => {
  const found = getPuzzle(pack, "echo");
  if (!found) throw new Error("echo puzzle missing");
  const puzzle: PuzzleDoc = found;

  it("finds puzzles only", () => {
    expect(getPuzzle(pack, "mill")).toBeUndefined();
    expect(getPuzzle(pack, "ghost")).toBeUndefined();
    expect(puzzle.meta.answers).toContain("echo");
  });

  it("checks answers after normalization and returns the resolution", () => {
    expect(checkPuzzleAnswer(puzzle, "An ECHO!")).toEqual({
      correct: true,
      resolution: "The echo fades.",
    });
    expect(checkPuzzleAnswer(puzzle, "shadow")).toEqual({ correct: false });
  });

  it("returns an empty resolution when the puzzle has none", () => {
    const bare = { ...puzzle, sections: [] };
    expect(checkPuzzleAnswer(bare, "echo")).toEqual({ correct: true, resolution: "" });
  });

  it("serves hints in order with their requirement, then none", () => {
    expect(nextHint(puzzle, 0)).toEqual({
      kind: "hint",
      number: 1,
      total: 2,
      text: "Think of caves.",
    });
    expect(nextHint(puzzle, 1)).toEqual({
      kind: "hint",
      number: 2,
      total: 2,
      text: "It repeats.",
      requires: { kind: "skill", name: "investigation", dc: 12 },
    });
    expect(nextHint(puzzle, 2)).toEqual({ kind: "none" });
  });
});
