import { describe, expect, it } from "vitest"
import { itemName, itemNamesEs, srdItemIds } from "../../src/srd/index.js"

describe("item names", () => {
  it("has a Spanish name for every SRD item and none for an unknown id", () => {
    expect(srdItemIds.length).toBeGreaterThan(100)
    expect(srdItemIds.filter((id) => itemNamesEs[id] === undefined)).toEqual([])
    expect(Object.keys(itemNamesEs).filter((id) => !srdItemIds.includes(id))).toEqual([])
  })

  it("names an item in the language and falls back to the given name", () => {
    expect(itemName("longsword", "es", "Longsword")).toBe("Espada larga")
    expect(itemName("longsword", "es-MX", "Longsword")).toBe("Espada larga")
    expect(itemName("longsword", "en", "Longsword")).toBe("Longsword")
    expect(itemName("longsword", "fr", "Longsword")).toBe("Longsword")
    expect(itemName("moon-blade", "es", "Moon Blade")).toBe("Moon Blade")
  })
})
