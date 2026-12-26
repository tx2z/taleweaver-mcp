import { describe, expect, it } from "vitest";
import {
  buildD20Input,
  builtD20TestSchema,
  d20Test,
  type BuiltD20Test,
  type CharacterSheet,
  type DerivedSheet,
} from "../../src/index.js";
import { fixedRng } from "../fixed-rng.js";
import { cleric3, derived, fighter, fighter3, item, rogue3, wizard3 } from "./support.js";

const derive = (sheet: CharacterSheet, patch: Partial<CharacterSheet> = {}): DerivedSheet =>
  derived({ ...sheet, ...patch });

const cloak = item("cloak-of-elvenkind", { equipped: true, attuned: true });
const rogueBase = { ...rogue3, inventory: [...rogue3.inventory, cloak] };

function build(derived: DerivedSheet, request: unknown): BuiltD20Test {
  const result = buildD20Input(derived, request);
  if (!result.ok) {
    throw new Error(result.error.message);
  }
  expect(builtD20TestSchema.safeParse(result.value).success).toBe(true);
  return result.value;
}

function buildError(derived: DerivedSheet, request: unknown): string {
  const result = buildD20Input(derived, request);
  if (result.ok) {
    throw new Error("expected an error");
  }
  return `${result.error.code}: ${result.error.message}`;
}

const rogue = derive(rogueBase);

describe("buildD20Input: modifiers", () => {
  it("builds a skill check with labeled parts and Advantage from the cloak", () => {
    const built = build(rogue, { kind: "skill", name: "Stealth", dc: 15 });
    expect(built.label).toBe("Dexterity (Stealth) check");
    expect(built.input).toEqual({
      kind: "ability_check",
      modifiers: [
        { label: "DEX", value: 3 },
        { label: "expertise", value: 4 },
      ],
      mode: "advantage",
      dc: 15,
    });
    expect(built.advantageSources).toEqual(["Cloak of Elvenkind"]);
    const rolled = d20Test(built.input, fixedRng([10, 4]));
    expect(rolled.ok && rolled.value.total).toBe(17);
  });

  it("accepts skill names with spaces and ability names", () => {
    expect(build(rogue, { kind: "skill", name: "sleight of hand" }).input.modifiers[0]).toEqual({
      label: "DEX",
      value: 3,
    });
    expect(build(rogue, { kind: "ability", name: "Strength" }).input.modifiers).toEqual([
      { label: "STR", value: -1 },
    ]);
    expect(build(rogue, { kind: "ability", name: "dex" }).label).toBe("Dexterity check");
  });

  it("builds saves, initiative and a physical die", () => {
    const save = build(rogue, { kind: "save", name: "dex", dc: 12, dieValues: [14] });
    expect(save.input).toMatchObject({
      kind: "saving_throw",
      dieValues: [14],
      dc: 12,
      mode: "none",
    });
    expect(save.input.modifiers).toEqual([
      { label: "DEX", value: 3 },
      { label: "proficiency", value: 2 },
    ]);
    const initiative = build(rogue, { kind: "initiative" });
    expect(initiative.label).toBe("Initiative");
    expect(initiative.input.modifiers).toEqual([
      { label: "DEX", value: 3 },
      { label: "Alert", value: 2 },
    ]);
  });

  it("builds weapon attacks and spell attacks", () => {
    const sword = build(rogue, { kind: "attack", name: "shortsword", dc: 13 });
    expect(sword.input).toMatchObject({ kind: "attack_roll", dc: 13 });
    expect(sword.input.modifiers).toEqual([
      { label: "DEX", value: 3 },
      { label: "proficiency", value: 2 },
    ]);
    expect(build(rogue, { kind: "attack", name: "Unarmed Strike" }).label).toBe(
      "Unarmed Strike attack",
    );
    const wizard = derive(wizard3);
    const bolt = build(wizard, { kind: "attack", name: "fire-bolt" });
    expect(bolt.label).toBe("Fire Bolt spell attack");
    expect(bolt.input.modifiers).toEqual([
      { label: "INT", value: 3 },
      { label: "proficiency", value: 2 },
    ]);
  });
});

describe("buildD20Input: roll mode", () => {
  const fighterSheet = derive(fighter);

  it("combines the request with sheet sources and cancels Advantage against Disadvantage", () => {
    expect(build(fighterSheet, { kind: "skill", name: "stealth" }).input.mode).toBe("disadvantage");
    expect(
      build(fighterSheet, { kind: "skill", name: "stealth", advantage: "advantage" }).input.mode,
    ).toBe("none");
    expect(
      build(fighterSheet, { kind: "skill", name: "athletics", advantage: "disadvantage" }),
    ).toMatchObject({
      input: { mode: "disadvantage" },
      disadvantageSources: ["DM"],
    });
    expect(
      build(fighterSheet, { kind: "skill", name: "athletics", advantage: "advantage" })
        .advantageSources,
    ).toEqual(["DM"]);
  });

  it("lets the Cloak apply only while equipped and attuned", () => {
    const bare = derive(rogue3, {
      inventory: [...rogue3.inventory, item("cloak-of-elvenkind", { equipped: true })],
    });
    expect(build(bare, { kind: "skill", name: "stealth" }).input.mode).toBe("none");
  });

  it("applies the dwarf's poison save Advantage only against that condition", () => {
    expect(build(fighterSheet, { kind: "save", name: "con", against: "poisoned" }).input.mode).toBe(
      "advantage",
    );
    expect(build(fighterSheet, { kind: "save", name: "con" }).input.mode).toBe("none");
  });

  it("applies the gnome's mental save Advantage", () => {
    const wizard = derive(wizard3);
    expect(build(wizard, { kind: "save", name: "wis" }).advantageSources).toEqual([
      "Gnomish Cunning",
    ]);
    expect(build(wizard, { kind: "save", name: "dex" }).input.mode).toBe("none");
  });

  it("applies condition Disadvantage to the matching tests", () => {
    const poisoned = derive(rogueBase, { conditions: ["poisoned"] });
    expect(build(poisoned, { kind: "skill", name: "stealth" }).input.mode).toBe("none");
    expect(build(poisoned, { kind: "skill", name: "acrobatics" })).toMatchObject({
      input: { mode: "disadvantage" },
      disadvantageSources: ["Poisoned"],
    });
    expect(build(poisoned, { kind: "attack", name: "shortsword" }).input.mode).toBe("disadvantage");
    expect(build(poisoned, { kind: "initiative" }).input.mode).toBe("disadvantage");
    expect(build(poisoned, { kind: "save", name: "dex" }).input.mode).toBe("none");
    const restrained = derive(rogue3, { conditions: ["restrained"] });
    expect(build(restrained, { kind: "save", name: "dex" }).input.mode).toBe("disadvantage");
    expect(build(restrained, { kind: "save", name: "wis" }).input.mode).toBe("none");
  });

  it("applies Exhaustion as a penalty", () => {
    const tired = derive(rogue3, { exhaustion: 2 });
    const built = build(tired, { kind: "save", name: "dex" });
    expect(built.input.modifiers).toContainEqual({ label: "exhaustion", value: -4 });
  });

  it("reports automatic failures on Strength and Dexterity saves", () => {
    const stunned = derive(rogue3, { conditions: ["stunned"] });
    expect(build(stunned, { kind: "save", name: "dex" }).autoFail).toContain("Stunned");
    expect(build(stunned, { kind: "save", name: "wis" }).autoFail).toBeUndefined();
    expect(build(stunned, { kind: "initiative" }).input.mode).toBe("disadvantage");
  });

  it("applies armor without training and heavy armor stealth to the right tests", () => {
    const unarmored = rogue3.inventory.map((entry) =>
      entry.id === "leather-armor" ? { ...entry, equipped: false } : entry,
    );
    const heavy = derive(rogue3, {
      inventory: [...unarmored, item("chain-mail", { equipped: true })],
    });
    expect(build(heavy, { kind: "save", name: "str" }).disadvantageSources).toEqual([
      "Chain Mail without training",
    ]);
    expect(build(heavy, { kind: "save", name: "wis" }).input.mode).toBe("none");
    expect(build(heavy, { kind: "attack", name: "unarmed-strike" }).input.mode).toBe(
      "disadvantage",
    );
    expect(build(heavy, { kind: "skill", name: "stealth" }).disadvantageSources).toEqual([
      "Chain Mail (stealth)",
      "Chain Mail without training",
    ]);
    expect(build(heavy, { kind: "initiative" }).notes.join(" ")).toContain(
      "without heavy armor training",
    );
    const cleric = derive(cleric3, { inventory: [item("chain-mail", { equipped: true })] });
    expect(build(cleric, { kind: "skill", name: "stealth" }).disadvantageSources).toEqual([
      "Chain Mail (stealth)",
    ]);
  });

  it("applies the Champion's Advantage", () => {
    const champion = derive(fighter3);
    expect(build(champion, { kind: "initiative" }).input.mode).toBe("advantage");
    expect(build(champion, { kind: "skill", name: "athletics" }).input.mode).toBe("advantage");
  });

  it("passes the Champion's critical range to weapon attacks only", () => {
    const champion = derive(fighter3);
    expect(build(champion, { kind: "attack", name: "greatsword" }).input.criticalRange).toBe(19);
    expect(build(champion, { kind: "attack", name: "unarmed-strike" }).input.criticalRange).toBe(
      19,
    );
    expect(
      build(fighterSheet, { kind: "attack", name: "greatsword" }).input.criticalRange,
    ).toBeUndefined();
    const built = build(champion, { kind: "attack", name: "greatsword", dieValues: [19], dc: 30 });
    const rolled = d20Test(built.input, fixedRng([]));
    expect(rolled.ok && rolled.value.critical).toBe("hit");
    expect(
      build(champion, { kind: "skill", name: "athletics" }).input.criticalRange,
    ).toBeUndefined();
  });

  it("passes the Champion's critical range to weapon attacks but not to spell attacks", () => {
    const caster = derive(fighter3, {
      species: { id: "tiefling", lineage: "infernal", size: "small", spellcastingAbility: "cha" },
      hp: { current: 1, temp: 0 },
    });
    const bolt = build(caster, { kind: "attack", name: "fire-bolt" });
    expect(bolt.label).toBe("Fire Bolt spell attack");
    expect(bolt.input.criticalRange).toBeUndefined();
    expect(build(caster, { kind: "attack", name: "greatsword" }).input.criticalRange).toBe(19);
  });

  it("applies Exhaustion to spell attack rolls", () => {
    const tired = derive(wizard3, { exhaustion: 1 });
    const bolt = build(tired, { kind: "attack", name: "fire-bolt" });
    expect(bolt.input.modifiers).toEqual([
      { label: "INT", value: 3 },
      { label: "proficiency", value: 2 },
      { label: "exhaustion", value: -2 },
    ]);
  });

  it("passes Halfling Luck to every d20 test", () => {
    const halfling = derive(fighter, { species: { id: "halfling" }, hp: { current: 1, temp: 0 } });
    expect(halfling.rerollNaturalOne).toBe(true);
    for (const request of [
      { kind: "skill", name: "stealth" },
      { kind: "save", name: "dex" },
      { kind: "attack", name: "greatsword" },
      { kind: "initiative" },
    ]) {
      expect(build(halfling, request).input.rerollNaturalOne).toBe(true);
    }
    expect(build(fighterSheet, { kind: "initiative" }).input.rerollNaturalOne).toBeUndefined();
    const built = build(halfling, { kind: "ability", name: "int" });
    const rolled = d20Test(built.input, fixedRng([1, 11]));
    expect(rolled.ok && rolled.value).toMatchObject({ die: 11, rerolledOnes: 1 });
    expect(d20Test({ ...built.input, dieValues: [1] }, fixedRng([])).ok).toBe(false);
  });
});

describe("buildD20Input: errors", () => {
  it.each([
    [{ kind: "chat", name: "x" }, "invalid_request: Invalid check: kind"],
    [{ kind: "skill" }, "invalid_request: Check kind 'skill' needs a name."],
    [
      { kind: "ability", name: "luck" },
      "unknown_target: Unknown ability 'luck'. Use one of: str, dex",
    ],
    [
      { kind: "skill", name: "juggling" },
      "unknown_target: Unknown skill 'juggling'. Use one of: acrobatics",
    ],
    [
      { kind: "attack", name: "greatsword" },
      "unknown_target: 'greatsword' is not an attack this character can make. Use a weapon the character carries, or one of: unarmed-strike, dagger, shortsword, shortbow.",
    ],
    [{ kind: "attack", name: "shield-of-faith" }, "unknown_target"],
    [
      { kind: "save", name: "dex", dieValues: [25] },
      "invalid_request: Invalid check: dieValues.0: each d20 must show 1 to 20",
    ],
    [{ kind: "save", name: "dex", dc: 1.5 }, "invalid_request"],
  ])("%j", (request, message) => {
    expect(buildError(rogue, request)).toContain(message);
  });
});

describe("buildD20Input: ammunition", () => {
  it("rejects an attack with a weapon whose ammunition is not carried", () => {
    const bare = derive(rogueBase, { inventory: [item("shortbow", { equipped: true })] });
    expect(buildError(bare, { kind: "attack", name: "shortbow" })).toBe(
      "unknown_target: shortbow needs Arrows; none carried.",
    );
    const stocked = derive(rogueBase, {
      inventory: [item("shortbow"), item("arrows", { quantity: 3 })],
    });
    expect(build(stocked, { kind: "attack", name: "shortbow" }).label).toBe("shortbow attack");
  });
});

describe("buildD20Input: physical dice and roll modes", () => {
  it("names the source of Disadvantage when the dice count is wrong", () => {
    const poisoned = derive(rogueBase, { conditions: ["poisoned"] });
    expect(buildError(poisoned, { kind: "ability", name: "dex", dieValues: [10] })).toBe(
      "invalid_request: This roll has Disadvantage (Poisoned): ask the player to roll two d20 and send both in die_values.",
    );
    expect(
      build(poisoned, { kind: "ability", name: "dex", dieValues: [10, 4] }).input.dieValues,
    ).toEqual([10, 4]);
  });

  it("names the DM as the source of requested Advantage and the sources that cancel out", () => {
    expect(
      buildError(rogue, { kind: "save", name: "dex", advantage: "advantage", dieValues: [4] }),
    ).toContain("Advantage (DM)");
    const poisoned = derive(rogueBase, { conditions: ["poisoned"] });
    expect(
      buildError(poisoned, {
        kind: "ability",
        name: "dex",
        advantage: "advantage",
        dieValues: [4, 5],
      }),
    ).toContain("no Advantage or Disadvantage (DM cancels Poisoned)");
  });

  it("asks for a single die when nothing changes the roll", () => {
    expect(buildError(rogue, { kind: "save", name: "dex", dieValues: [4, 5] })).toContain(
      "ask the player to roll one d20",
    );
  });
});

describe("buildD20Input: tool checks", () => {
  it("adds the proficiency bonus when the character is proficient with the tool", () => {
    const built = build(rogue, { kind: "ability", name: "dex", tool: "thieves-tools" });
    expect(built.label).toBe("Dexterity (Thieves' Tools) check");
    expect(built.input.modifiers).toEqual([
      { label: "DEX", value: 3 },
      { label: "proficiency", value: 2 },
    ]);
  });

  it("adds nothing without the proficiency", () => {
    const built = build(derive(fighter), { kind: "ability", name: "dex", tool: "thieves-tools" });
    expect(built.input.modifiers.map((part) => part.label)).toEqual(["DEX"]);
  });

  it("rejects unknown tools and tools on other kinds of check", () => {
    expect(buildError(rogue, { kind: "ability", name: "dex", tool: "rope" })).toContain(
      "unknown_target: Unknown tool 'rope'. Use one of: ",
    );
    expect(buildError(rogue, { kind: "skill", name: "stealth", tool: "thieves-tools" })).toContain(
      "invalid_request: A tool applies only to ability checks",
    );
  });
});
