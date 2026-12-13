import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import {
  ESSENTIAL_RULE_IDS,
  loadPack,
  loadRules,
  lookup,
  packSummary,
  type ContentFile,
  type PuzzleDoc,
  type RulesLibrary,
} from "../../src/content/index.js"

const repoRoot = join(import.meta.dirname, "../../../..")

function readTree(root: string): ContentFile[] {
  return readdirSync(root, { recursive: true, encoding: "utf8" })
    .map((entry) => entry.split("\\").join("/"))
    .filter((entry) => entry.endsWith(".md"))
    .sort()
    .map((path) => ({ path, content: readFileSync(join(root, path), "utf8") }))
}

function loadRealRules(): RulesLibrary {
  const result = loadRules(readTree(join(repoRoot, "rules")))
  if (!result.ok) throw new Error(result.error.message)
  return result.value
}

describe("real content", () => {
  it("rules pass validation and contain the essential rules", () => {
    const rules = loadRealRules()
    for (const id of ESSENTIAL_RULE_IDS) expect(rules.byId.get(id)?.meta.type).toBe("rule")
  })

  it("every pack passes validation with zero problems", () => {
    const rules = loadRealRules()
    const packsDir = join(repoRoot, "packs")
    const packIds = readdirSync(packsDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
    expect(packIds).toContain("aethermoor")

    for (const packId of packIds) {
      const result = loadPack(packId, readTree(join(packsDir, packId)), rules)
      expect(result.ok ? [] : result.error.problems).toEqual([])
      if (result.ok) {
        const summary = packSummary(result.value)
        expect(summary.premise).not.toBe("")
        expect(summary.language).toBe(packId === "aethermoor" ? "en" : summary.language)
        for (const doc of result.value.docs.filter((candidate) => candidate.meta.type === "puzzle")) {
          expect((doc as PuzzleDoc).meta.answers.length).toBeGreaterThan(0)
          const hintLine = doc.body.split("\n").find((line) => line.includes("second hint")) ?? ""
          expect(hintLine).toContain("(see `puzzle_hint`)")
          expect(hintLine).not.toMatch(/DC|`check`/)
        }
      }
    }
  })

  it("every outlined document is fully reachable through its intro and its sections", () => {
    const rules = loadRealRules()
    const loaded = loadPack("aethermoor", readTree(join(repoRoot, "packs/aethermoor")), rules)
    if (!loaded.ok) throw new Error(loaded.error.message)
    const pack = loaded.value
    const docs = [...pack.docs, ...rules.docs.filter((doc) => !pack.byId.has(doc.meta.id))]
    let outlined = 0
    for (const doc of docs) {
      const id = doc.meta.id
      const outline = lookup(pack, rules, id)
      if (outline.kind !== "outline") continue
      outlined += 1
      const intro = outline.entity.sections[0]?.text ?? ""
      const visible = doc.sections.filter(
        (section) => !(doc.meta.type === "puzzle" && section.heading === "Resolution"),
      )
      for (const section of visible) {
        if (section.heading === "") {
          const asked = lookup(pack, rules, id, "Intro")
          const reachable = intro === section.text.replaceAll(/\s+/g, " ").trim() || asked.kind === "entity"
          expect(reachable, `${id}: preamble`).toBe(true)
          if (asked.kind === "entity") expect(asked.entity.sections[0]?.text).toBe(section.text)
        } else {
          const asked = lookup(pack, rules, id, section.heading)
          expect(
            asked.kind === "entity" && asked.entity.sections.map((entry) => entry.text),
            `${id}: ${section.heading}`,
          ).toContain(section.text)
        }
      }
    }
    expect(outlined).toBeGreaterThan(0)
  })

  it("never leaves the content of a preamble-heavy document unreadable", () => {
    const rules = loadRealRules()
    const loaded = loadPack("aethermoor", readTree(join(repoRoot, "packs/aethermoor")), rules)
    if (!loaded.ok) throw new Error(loaded.error.message)
    for (const id of ["adventuring-gear", "weapons", "feather-token", "actions", "wand-of-wonder"]) {
      const found = lookup(loaded.value, rules, id)
      const readable =
        found.kind === "entity" ||
        (found.kind === "outline" && found.headings.some((entry) => entry.heading === "Intro"))
      expect(readable, id).toBe(true)
    }
  })
})
