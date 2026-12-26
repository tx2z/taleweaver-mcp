import { describe, expect, it } from "vitest";
import { isProblem, packThemes, parseDocument, splitSections } from "../../src/content/index.js";
import { doc, packFile, puzzleFile } from "./fixtures.js";

describe("splitSections", () => {
  it("keeps preamble and ## sections in order, leaving ### inside", () => {
    expect(
      splitSections("# Title\n\nIntro\n\n## Description\n\nA\n\n### Sub\n\nB\n\n## Secrets\n\nC"),
    ).toEqual([
      { heading: "", text: "# Title\n\nIntro" },
      { heading: "Description", text: "A\n\n### Sub\n\nB" },
      { heading: "Secrets", text: "C" },
    ]);
  });

  it("returns nothing for an empty body", () => {
    expect(splitSections("")).toEqual([]);
  });
});

describe("parseDocument", () => {
  it("parses a valid document", () => {
    const result = parseDocument(doc("locations/mill.md", "mill"));
    expect(isProblem(result)).toBe(false);
    if (!isProblem(result)) {
      expect(result.dir).toBe("locations");
      expect(result.meta.name).toBe("mill");
      expect(result.sections).toEqual([{ heading: "Description", text: "Text." }]);
      expect(result.body).toBe("## Description\n\nText.");
    }
  });

  it("parses a puzzle with answers and hints", () => {
    const result = parseDocument(puzzleFile());
    expect(!isProblem(result) && result.meta.type === "puzzle" && result.meta.hints).toHaveLength(
      2,
    );
  });

  it("accepts CRLF line endings", () => {
    const file = doc("locations/mill.md", "mill");
    expect(
      isProblem(parseDocument({ ...file, content: file.content.replaceAll("\n", "\r\n") })),
    ).toBe(false);
  });

  it.each([
    ["no frontmatter", "just text", "missing YAML frontmatter"],
    ["broken YAML", "---\nid: [unclosed\n---\nbody", "invalid YAML frontmatter"],
    [
      "unknown type",
      "---\nid: a\ntype: monster\nname: A\ntags: []\nrelated: []\n---\n",
      "invalid frontmatter",
    ],
    ["missing field", "---\nid: a\ntype: location\nname: A\nrelated: []\n---\n", "tags"],
    [
      "unknown field",
      "---\nid: a\ntype: location\nname: A\ntags: []\nrelated: []\nsrd: x\n---\n",
      "srd",
    ],
    [
      "bad id",
      "---\nid: Bad_Id\ntype: location\nname: A\ntags: []\nrelated: []\n---\n",
      "kebab-case",
    ],
    [
      "rule without level",
      "---\nid: a\ntype: rule\nname: A\ntags: []\nrelated: []\n---\n",
      "level",
    ],
  ])("rejects %s", (_label, content, message) => {
    const result = parseDocument({ path: "x/a.md", content });
    expect(isProblem(result) && result.message).toContain(message);
  });

  it("rejects puzzles without answers", () => {
    const content =
      "---\nid: a\ntype: puzzle\nname: A\ntags: []\nrelated: []\nanswers: []\nhints: []\n---\n";
    const result = parseDocument({ path: "puzzles/a.md", content });
    expect(isProblem(result) && result.message).toContain("answers");
  });

  it("rejects a hint requirement with an unknown kind", () => {
    const content = `---\nid: a\ntype: puzzle\nname: A\ntags: []\nrelated: []\nanswers: [x]\nhints:\n  - text: t\n    requires: { kind: luck, name: n, dc: 5 }\n---\n`;
    expect(isProblem(parseDocument({ path: "puzzles/a.md", content }))).toBe(true);
  });
});

describe("pack theme", () => {
  const withTheme = (theme: string) => {
    const file = packFile();
    return {
      ...file,
      content: file.content.replace("language: en\n", `language: en\ntheme: ${theme}\n`),
    };
  };

  it("is optional", () => {
    const result = parseDocument(packFile());
    expect(!isProblem(result) && result.meta.type === "pack" && result.meta.theme).toBeUndefined();
  });

  it.each(packThemes)("accepts the shipped theme %s", (theme) => {
    const result = parseDocument(withTheme(theme));
    expect(!isProblem(result) && result.meta.type === "pack" && result.meta.theme).toBe(theme);
  });

  it("rejects a theme that is not shipped", () => {
    const result = parseDocument(withTheme("neon-city"));
    expect(isProblem(result) && result.message).toMatch(/theme/);
  });
});

describe("pack cover", () => {
  const withCover = (cover: string) => {
    const file = packFile();
    return {
      ...file,
      content: file.content.replace("language: en\n", `language: en\ncover: ${cover}\n`),
    };
  };

  it.each(["cover.svg", "banner-1.png", "art.webp"])("accepts %s", (cover) => {
    const result = parseDocument(withCover(cover));
    expect(!isProblem(result) && result.meta.type === "pack" && result.meta.cover).toBe(cover);
  });

  it.each(["cover.gif", "../cover.svg", "art/cover.png", "cover"])("rejects %s", (cover) => {
    expect(isProblem(parseDocument(withCover(cover)))).toBe(true);
  });
});
