import { describe, expect, it } from "vitest"
import {
  ESSENTIAL_RULE_IDS,
  MAX_MATCHES,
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
} from "../../src/content/index.js"
import { doc, packFile, puzzleFile, rule } from "./fixtures.js"

function build(): { pack: PackLibrary; rules: RulesLibrary } {
  const rulesResult = loadRules([
    rule("basics", "d20-tests", 1, "# D20 Tests\n\nRoll a d20 to resolve uncertainty."),
    rule("basics", "advantage-and-disadvantage", 1),
    rule("basics", "ability-checks", 1),
    rule("basics", "travel", 1, "# Travel\n\nPace and distance."),
    rule("combat", "cleave", 3),
    doc("attribution.md", "attribution", { type: "rule", extra: "level: 1\n" }),
    rule("monsters", "goblin-warrior"),
  ])
  if (!rulesResult.ok) throw new Error(rulesResult.error.message)
  const files = [
    packFile(),
    puzzleFile(),
    doc("locations/mill.md", "mill", {
      name: "Millbrook Village",
      body: "## Description\n\nA quiet village by a river.",
    }),
    doc("npcs/elder.md", "elder", { type: "npc", name: "Elder Bronwin", body: "## Details\n\nLives in Millbrook." }),
    doc("creatures/gob.md", "gob", { type: "creature", name: "Goblins", extra: "srd: goblin-warrior\n" }),
    ...Array.from({ length: 6 }, (_, index) =>
      doc(`adventures/many-${String(index)}.md`, `many-${String(index)}`, { type: "adventure", body: "Beacon lore." }),
    ),
  ]
  const packResult = loadPack("test", files, rulesResult.value)
  if (!packResult.ok) throw new Error(packResult.error.message)
  return { pack: packResult.value, rules: rulesResult.value }
}

const { pack, rules } = build()

describe("lookup", () => {
  it("returns an exact id match from the pack before rules", () => {
    const result = lookup(pack, rules, "mill")
    expect(result.kind === "entity" && result.entity).toMatchObject({ source: "pack", name: "Millbrook Village" })
  })

  it("falls back to rules ids and exposes the rule level", () => {
    const result = lookup(pack, rules, "cleave")
    expect(result.kind === "entity" && result.entity).toMatchObject({ source: "rules", type: "rule", level: 3 })
  })

  it("exposes the srd id of a creature without inlining it", () => {
    const result = lookup(pack, rules, "gob")
    expect(result.kind === "entity" && result.entity.srd).toBe("goblin-warrior")
  })

  it("never returns answers, hints or the resolution of a puzzle", () => {
    const result = lookup(pack, rules, "echo")
    const json = JSON.stringify(result)
    expect(json).toContain("I speak without a mouth")
    for (const secret of ["an echo", "Think of caves", "It repeats", "investigation", "fades"]) {
      expect(json).not.toContain(secret)
    }
  })

  it("does not match on puzzle resolution text", () => {
    expect(lookup(pack, rules, "fades")).toEqual({ kind: "matches", matches: [], more: 0 })
  })

  it("searches case and accent-insensitively, ranking name over tag over body", () => {
    const result = lookup(pack, rules, "MILLBRÓOK")
    expect(result.kind === "matches" && result.matches.map((match) => match.id)).toEqual(["mill", "elder"])
    const tag = lookup(pack, rules, "tag")
    expect(tag.kind === "matches" && tag.matches[0]?.excerpt).toBeTruthy()
  })

  it("requires every token and returns an excerpt around the hit", () => {
    const result = lookup(pack, rules, "river village")
    expect(result.kind === "matches" && result.matches[0]?.excerpt).toContain("quiet village by a river")
    expect(lookup(pack, rules, "river dragon")).toEqual({ kind: "matches", matches: [], more: 0 })
  })

  it("caps matches and counts the rest", () => {
    const result = lookup(pack, rules, "beacon")
    expect(result.kind === "matches" && result.matches).toHaveLength(MAX_MATCHES)
    expect(result.kind === "matches" && result.more).toBe(1)
  })

  it("returns no matches for a blank query", () => {
    expect(lookup(pack, rules, "  ")).toEqual({ kind: "matches", matches: [], more: 0 })
  })

  it("truncates long bodies with ellipses", () => {
    const long = doc("locations/long.md", "long", { body: `${"x ".repeat(200)}needle ${"y ".repeat(200)}` })
    const result = loadPack("t", [packFile(), long], rules)
    const found = result.ok ? lookup(result.value, rules, "needle") : undefined
    expect(found?.kind === "matches" && found.matches[0]?.excerpt).toMatch(/^….*needle.*…$/)
  })
})

describe("rulesForLevel", () => {
  it("returns essentials in full and the rest as an index, filtered by level", () => {
    const level1 = rulesForLevel(rules, 1)
    expect(level1.essential.map((entry) => entry.id)).toEqual(ESSENTIAL_RULE_IDS)
    expect(level1.essential[0]?.text).toContain("Roll a d20")
    expect(level1.index).toEqual([
      { category: "basics", rules: [{ id: "travel", name: "travel" }] },
      { category: "general", rules: [{ id: "attribution", name: "attribution" }] },
      { category: "monsters", rules: [{ id: "goblin-warrior", name: "goblin-warrior" }] },
    ])
    expect(rulesForLevel(rules, 3).index.some((group) => group.category === "combat")).toBe(true)
  })
})

describe("puzzles", () => {
  const found = getPuzzle(pack, "echo")
  if (!found) throw new Error("echo puzzle missing")
  const puzzle: PuzzleDoc = found

  it("finds puzzles only", () => {
    expect(getPuzzle(pack, "mill")).toBeUndefined()
    expect(getPuzzle(pack, "ghost")).toBeUndefined()
    expect(puzzle.meta.answers).toContain("echo")
  })

  it("checks answers after normalization and returns the resolution", () => {
    expect(checkPuzzleAnswer(puzzle, "An ECHO!")).toEqual({ correct: true, resolution: "The echo fades." })
    expect(checkPuzzleAnswer(puzzle, "shadow")).toEqual({ correct: false })
  })

  it("returns an empty resolution when the puzzle has none", () => {
    const bare = { ...puzzle, sections: [] }
    expect(checkPuzzleAnswer(bare, "echo")).toEqual({ correct: true, resolution: "" })
  })

  it("serves hints in order with their requirement, then none", () => {
    expect(nextHint(puzzle, 0)).toEqual({ kind: "hint", number: 1, total: 2, text: "Think of caves." })
    expect(nextHint(puzzle, 1)).toEqual({
      kind: "hint",
      number: 2,
      total: 2,
      text: "It repeats.",
      requires: { kind: "skill", name: "investigation", dc: 12 },
    })
    expect(nextHint(puzzle, 2)).toEqual({ kind: "none" })
  })
})
