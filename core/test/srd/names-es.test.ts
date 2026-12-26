import { describe, expect, it } from "vitest";
import {
  characterClassName,
  classes,
  classNamesEs,
  featureNamesEn,
  featureNamesEs,
  featureUseName,
  species,
  speciesName,
  speciesNamesEs,
  spellNamesEn,
  spellNamesEs,
} from "../../src/srd/index.js";
import { deriveSheet } from "../../src/index.js";
import { cleric3, fighter3, wizard3 } from "../character/support.js";

const missing = (ids: Iterable<string>, names: Readonly<Record<string, string>>): string[] =>
  [...ids].filter((id) => names[id] === undefined);

describe("Spanish names of the rules content", () => {
  it("covers every species, class, feature, trait, lineage option, feat and spell, and nothing else", () => {
    expect(
      missing(
        species.map((entry) => entry.id),
        speciesNamesEs,
      ),
    ).toEqual([]);
    expect(
      missing(
        classes.map((entry) => entry.id),
        classNamesEs,
      ),
    ).toEqual([]);
    expect(missing(featureNamesEn.keys(), featureNamesEs)).toEqual([]);
    expect(missing(spellNamesEn.keys(), spellNamesEs)).toEqual([]);
    expect(Object.keys(featureNamesEs).filter((id) => !featureNamesEn.has(id))).toEqual([]);
    expect(Object.keys(spellNamesEs).filter((id) => !spellNamesEn.has(id))).toEqual([]);
    expect(
      Object.keys(speciesNamesEs).filter((id) => !species.some((entry) => entry.id === id)),
    ).toEqual([]);
  });

  it("names species and classes in the language and falls back to the given name", () => {
    expect(speciesName("dwarf", "es-MX", "Dwarf")).toBe("Enano");
    expect(speciesName("dwarf", "en", "Dwarf")).toBe("Dwarf");
    expect(speciesName("moon-elf", "es", "Moon Elf")).toBe("Moon Elf");
    expect(characterClassName("rogue", "es", "Rogue")).toBe("Pícaro");
    expect(characterClassName("rogue", "fr", "Rogue")).toBe("Rogue");
  });

  it("names the keys of every limited use the sample characters can have", () => {
    for (const sheet of [fighter3, wizard3, cleric3]) {
      const result = deriveSheet(sheet);
      if (!result.ok) throw new Error(result.error.message);
      for (const use of result.value.featureUses) {
        expect(featureUseName(use.id, "en"), use.id).toBe(use.name);
        expect(featureUseName(use.id, "es"), use.id).toBeDefined();
      }
    }
  });

  it("names a feature, a spell use and an item use, and nothing for a key that is not in the rules", () => {
    expect(featureUseName("second-wind", "es")).toBe("Tomar aliento");
    expect(featureUseName("second-wind", "en")).toBe("Second Wind");
    expect(featureUseName("lineage:faerie-fire", "es")).toBe("Fuego feérico");
    expect(featureUseName("magic-initiate:cleric:healing-word", "es")).toBe("Palabra de curación");
    expect(featureUseName("item:potion-of-healing", "es")).toBe("Poción de curación");
    expect(featureUseName("item:moon-blade", "es")).toBeUndefined();
    expect(featureUseName("moon-dance", "es")).toBeUndefined();
  });
});
