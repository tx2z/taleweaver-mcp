import { describe, expect, it } from "vitest";
import {
  listByType,
  loadPack,
  loadRules,
  packSummary,
  type ContentFile,
  type RulesLibrary,
} from "../../src/content/index.js";
import { doc, packFile, puzzleFile, rule } from "./fixtures.js";

function rulesOf(files: ContentFile[]): RulesLibrary {
  const result = loadRules(files);
  if (!result.ok) throw new Error(result.error.message);
  return result.value;
}

const rules = rulesOf([rule("basics", "d20-tests"), rule("monsters", "goblin-warrior")]);

function problemsOf(files: ContentFile[], lib = rules): string[] {
  const result = loadPack("test", files, lib);
  return result.ok
    ? []
    : result.error.problems.map((problem) => `${problem.path}: ${problem.message}`);
}

describe("loadRules", () => {
  it("loads rules, using the folder as category", () => {
    expect(rules.byId.get("d20-tests")?.dir).toBe("basics");
  });

  it("reports duplicate ids, id/file mismatch, dangling related and wrong type at once", () => {
    const result = loadRules([
      rule("basics", "a"),
      rule("combat", "a"),
      doc("basics/b.md", "other", { type: "rule", extra: "level: 1\n" }),
      doc("basics/c.md", "c", { type: "rule", extra: "level: 1\n", related: "ghost" }),
      doc("basics/d.md", "d", { type: "location" }),
      { path: "basics/e.txt", content: "x" },
    ]);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("invalid_content");
      const messages = result.error.problems.map((problem) => problem.message);
      expect(messages).toEqual(
        expect.arrayContaining([
          expect.stringContaining('duplicate id "a"'),
          expect.stringContaining('id "other" must equal the file name "b"'),
          expect.stringContaining('related id "ghost" does not exist'),
          expect.stringContaining('type "location" does not match'),
          expect.stringContaining("unsupported path"),
        ]),
      );
      expect(result.error.message).toContain("basics/e.txt");
    }
  });

  it("allows rules at the root", () => {
    expect(
      loadRules([doc("attribution.md", "attribution", { type: "rule", extra: "level: 1\n" })]).ok,
    ).toBe(true);
  });
});

describe("loadPack: language", () => {
  it("requires a valid language code in the pack manifest", () => {
    const manifest = (extra: string) => doc("pack.md", "pack", { type: "pack", name: "P", extra });
    expect(problemsOf([manifest("")])[0]).toContain("language");
    expect(problemsOf([manifest("language: English\n")])[0]).toContain("language must look like");
    expect(problemsOf([manifest("language: pt-BR\n")])).toEqual([]);
    const result = loadPack("test", [manifest("language: es\n")], rules);
    expect(result.ok && result.value.language).toBe("es");
  });
});

describe("loadPack", () => {
  it("loads a valid pack and summarizes it", () => {
    const result = loadPack(
      "test",
      [packFile(), doc("locations/mill.md", "mill", { related: "pack" })],
      rules,
    );
    expect(result.ok && packSummary(result.value)).toEqual({
      id: "test",
      name: "Test Pack",
      language: "en",
      premise: "First para.",
    });
  });

  it("falls back to the first paragraph of the body for the premise", () => {
    const file = doc("pack.md", "pack", {
      type: "pack",
      name: "P",
      extra: "language: en\n",
      body: "# P\n\nTagline.",
    });
    const result = loadPack("test", [file], rules);
    expect(result.ok && packSummary(result.value).premise).toBe("# P");
  });

  it("requires pack.md", () => {
    expect(problemsOf([doc("locations/mill.md", "mill")])).toContain("pack.md: pack.md is missing");
  });

  it("rejects entities in unknown folders or a pack file elsewhere", () => {
    expect(
      problemsOf([
        packFile(),
        doc("misc/x.md", "x"),
        doc("locations/pack2.md", "pack2", { type: "pack", extra: "language: en\n" }),
      ]),
    ).toEqual([
      "misc/x.md: file is not in a recognized location",
      'locations/pack2.md: type "pack" does not match location (expected "location")',
    ]);
  });

  it("rejects ids reused across folders and dangling related", () => {
    const problems = problemsOf([
      packFile(),
      doc("locations/x.md", "x", { related: "ghost" }),
      doc("npcs/x.md", "x", { type: "npc" }),
    ]);
    expect(problems).toEqual([
      'npcs/x.md: duplicate id "x" (also in locations/x.md)',
      'locations/x.md: related id "ghost" does not exist',
    ]);
  });

  it("accepts legacy files and flags other legacy types", () => {
    expect(problemsOf([packFile(), doc("legacy/old.md", "old", { type: "legacy" })])).toEqual([]);
    expect(
      problemsOf([packFile(), doc("legacy/old.md", "old", { type: "location" })]),
    ).toHaveLength(1);
  });

  it("validates srd references", () => {
    const ok = [
      packFile(),
      doc("items/potion.md", "potion", { type: "item", extra: "srd: potion-of-healing\n" }),
      doc("items/sword.md", "sword", { type: "item", extra: "srd: longsword\n" }),
      doc("creatures/gob.md", "gob", { type: "creature", extra: "srd: goblin-warrior\n" }),
    ];
    expect(problemsOf(ok)).toEqual([]);
    expect(
      problemsOf([
        packFile(),
        doc("items/x.md", "x", { type: "item", extra: "srd: nope\n" }),
        doc("creatures/y.md", "y", { type: "creature", extra: "srd: potion-of-healing\n" }),
        doc("npcs/z.md", "z", { type: "npc", extra: "srd: nope\n" }),
      ]),
    ).toEqual([
      'items/x.md: srd "nope" is not an SRD magic item or equipment id',
      'creatures/y.md: srd "potion-of-healing" has no rules/monsters/potion-of-healing.md',
      'npcs/z.md: srd "nope" has no rules/monsters/nope.md',
    ]);
  });

  it("accepts a puzzle and reports a puzzle without answers", () => {
    expect(problemsOf([packFile(), puzzleFile()])).toEqual([]);
    const bad = doc("puzzles/p.md", "p", { type: "puzzle", extra: "answers: []\nhints: []\n" });
    expect(problemsOf([packFile(), bad])[0]).toContain("answers");
  });
});

describe("listByType", () => {
  it("lists the id and name of the entities of one type", () => {
    const rules = loadRules([rule("basics", "d20-tests")]);
    const pack = rules.ok
      ? loadPack("t", [packFile(), puzzleFile("echo")], rules.value)
      : undefined;
    expect(pack?.ok && listByType(pack.value, "puzzle")).toEqual([
      { id: "echo", name: "Echo Riddle" },
    ]);
    expect(pack?.ok && listByType(pack.value, "adventure")).toEqual([]);
  });
});
