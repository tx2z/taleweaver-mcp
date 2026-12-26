import { describe, expect, it } from "vitest";
import {
  backgrounds,
  classes,
  itemDetailsEs,
  itemName,
  itemNamesEs,
  localizedItemName,
  srdItemIds,
} from "../../src/srd/index.js";

describe("item names", () => {
  it("has a Spanish name for every SRD item and none for an unknown id", () => {
    expect(srdItemIds.length).toBeGreaterThan(100);
    expect(srdItemIds.filter((id) => itemNamesEs[id] === undefined)).toEqual([]);
    expect(Object.keys(itemNamesEs).filter((id) => !srdItemIds.includes(id))).toEqual([]);
  });

  it("names an item in the language and falls back to the given name", () => {
    expect(itemName("longsword", "es", "Longsword")).toBe("Espada larga");
    expect(itemName("longsword", "es-MX", "Longsword")).toBe("Espada larga");
    expect(itemName("longsword", "en", "Longsword")).toBe("Longsword");
    expect(itemName("longsword", "fr", "Longsword")).toBe("Longsword");
    expect(itemName("moon-blade", "es", "Moon Blade")).toBe("Moon Blade");
  });

  it("translates an SRD name and its variant, and keeps any other name", () => {
    expect(localizedItemName("Longsword", "es")).toBe("Espada larga");
    expect(localizedItemName("Arcane Focus (quarterstaff)", "es")).toBe("Foco arcano (bastón)");
    expect(localizedItemName("Arcane Focus (quarterstaff)", "en")).toBe(
      "Arcane Focus (quarterstaff)",
    );
    expect(localizedItemName("Cuerda", "es")).toBe("Cuerda");
    expect(localizedItemName("Mystery (box)", "es")).toBe("Mystery (box)");
  });

  it("has a Spanish word for every variant detail of the starting equipment", () => {
    const details = [...classes, ...backgrounds]
      .flatMap((entry) => entry.startingEquipment.items)
      .flatMap((stack) => (stack.detail === undefined ? [] : [stack.detail]));
    expect(details.length).toBeGreaterThan(0);
    expect(details.filter((detail) => itemDetailsEs[detail] === undefined)).toEqual([]);
  });
});
