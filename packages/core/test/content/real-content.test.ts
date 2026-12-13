import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import {
  ESSENTIAL_RULE_IDS,
  loadPack,
  loadRules,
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
        for (const doc of result.value.docs.filter((candidate) => candidate.meta.type === "puzzle")) {
          expect((doc as PuzzleDoc).meta.answers.length).toBeGreaterThan(0)
        }
      }
    }
  })
})
