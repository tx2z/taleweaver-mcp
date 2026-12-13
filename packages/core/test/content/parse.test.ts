import { describe, expect, it } from "vitest"
import { isProblem, parseDocument, splitSections } from "../../src/content/index.js"
import { doc, puzzleFile } from "./fixtures.js"

describe("splitSections", () => {
  it("keeps preamble and ## sections in order, leaving ### inside", () => {
    expect(splitSections("# Title\n\nIntro\n\n## Description\n\nA\n\n### Sub\n\nB\n\n## Secrets\n\nC")).toEqual([
      { heading: "", text: "# Title\n\nIntro" },
      { heading: "Description", text: "A\n\n### Sub\n\nB" },
      { heading: "Secrets", text: "C" },
    ])
  })

  it("returns nothing for an empty body", () => {
    expect(splitSections("")).toEqual([])
  })
})

describe("parseDocument", () => {
  it("parses a valid document", () => {
    const result = parseDocument(doc("locations/mill.md", "mill"))
    expect(isProblem(result)).toBe(false)
    if (!isProblem(result)) {
      expect(result.dir).toBe("locations")
      expect(result.meta.name).toBe("mill")
      expect(result.sections).toEqual([{ heading: "Description", text: "Text." }])
      expect(result.body).toBe("## Description\n\nText.")
    }
  })

  it("parses a puzzle with answers and hints", () => {
    const result = parseDocument(puzzleFile())
    expect(!isProblem(result) && result.meta.type === "puzzle" && result.meta.hints).toHaveLength(2)
  })

  it("accepts CRLF line endings", () => {
    const file = doc("locations/mill.md", "mill")
    expect(isProblem(parseDocument({ ...file, content: file.content.replaceAll("\n", "\r\n") }))).toBe(false)
  })

  it.each([
    ["no frontmatter", "just text", "missing YAML frontmatter"],
    ["broken YAML", "---\nid: [unclosed\n---\nbody", "invalid YAML frontmatter"],
    ["unknown type", "---\nid: a\ntype: monster\nname: A\ntags: []\nrelated: []\n---\n", "invalid frontmatter"],
    ["missing field", "---\nid: a\ntype: location\nname: A\nrelated: []\n---\n", "tags"],
    ["unknown field", "---\nid: a\ntype: location\nname: A\ntags: []\nrelated: []\nsrd: x\n---\n", "srd"],
    ["bad id", "---\nid: Bad_Id\ntype: location\nname: A\ntags: []\nrelated: []\n---\n", "kebab-case"],
    ["rule without level", "---\nid: a\ntype: rule\nname: A\ntags: []\nrelated: []\n---\n", "level"],
  ])("rejects %s", (_label, content, message) => {
    const result = parseDocument({ path: "x/a.md", content })
    expect(isProblem(result) && result.message).toContain(message)
  })

  it("rejects puzzles without answers", () => {
    const content = "---\nid: a\ntype: puzzle\nname: A\ntags: []\nrelated: []\nanswers: []\nhints: []\n---\n"
    const result = parseDocument({ path: "puzzles/a.md", content })
    expect(isProblem(result) && result.message).toContain("answers")
  })

  it("rejects a hint requirement with an unknown kind", () => {
    const content = `---\nid: a\ntype: puzzle\nname: A\ntags: []\nrelated: []\nanswers: [x]\nhints:\n  - text: t\n    requires: { kind: luck, name: n, dc: 5 }\n---\n`
    expect(isProblem(parseDocument({ path: "puzzles/a.md", content }))).toBe(true)
  })
})
