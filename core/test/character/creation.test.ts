import { describe, expect, it } from "vitest";
import { createCharacter, deriveSheet } from "../../src/index.js";
import {
  clericCreation,
  created as create,
  fighterCreation,
  rogueCreation,
  wizardCreation,
} from "./support.js";

function problems(input: unknown): { code: string; message: string } {
  const result = createCharacter(input);
  if (result.ok) {
    throw new Error("expected an error");
  }
  return result.error;
}

function fail(input: unknown, fragment: string): void {
  expect(problems(input).message).toContain(fragment);
}

describe("createCharacter: valid characters", () => {
  it("creates a Dwarf Soldier Fighter with equipment, coins and full Hit Points", () => {
    const sheet = create(fighterCreation);
    expect(sheet).toMatchObject({
      level: 1,
      xp: 0,
      abilities: { str: 17, dex: 12, con: 15, int: 8, wis: 13, cha: 10 },
      coins: { gp: 18 },
      hp: { current: 13, temp: 0 },
      hitDiceSpent: 0,
      featureUses: {},
    });
    const ids = sheet.inventory.map((item) => item.id);
    expect(ids).toEqual(
      expect.arrayContaining([
        "chain-mail",
        "greatsword",
        "flail",
        "javelin",
        "backpack",
        "rations",
      ]),
    );
    expect(ids).toContain("dice-set");
    expect(ids).not.toContain("gaming-set");
    expect(sheet.inventory.find((item) => item.id === "dice-set")).toMatchObject({
      name: "Dice",
      quantity: 1,
    });
    expect(sheet.inventory.find((item) => item.id === "javelin")?.quantity).toBe(8);
    expect(sheet.inventory.find((item) => item.id === "chain-mail")?.equipped).toBe(true);
    expect(sheet.inventory.find((item) => item.id === "rope")?.equipped).toBe(false);
    const derived = deriveSheet(sheet);
    expect(derived.ok && derived.value.hitPoints.max).toBe(13);
    expect(derived.ok && derived.value.armorClass.total).toBe(17);
  });

  it("merges repeated items, expands packs and keeps details in the name", () => {
    const sheet = create(rogueCreation);
    expect(sheet.inventory.find((item) => item.id === "dagger")?.quantity).toBe(4);
    expect(sheet.inventory.find((item) => item.id === "thieves-tools")?.quantity).toBe(2);
    expect(sheet.inventory.find((item) => item.id === "leather-armor")?.equipped).toBe(true);
    const wizard = create(wizardCreation);
    expect(wizard.inventory.find((item) => item.id === "arcane-focus")?.name).toBe(
      "Arcane Focus (quarterstaff)",
    );
    expect(wizard.inventory.find((item) => item.id === "robe")?.quantity).toBe(2);
    expect(wizard.inventory.some((item) => item.id === "scholars-pack")).toBe(false);
  });

  it("creates a Gnome Sage Wizard and an Elf Acolyte Cleric", () => {
    const wizard = create(wizardCreation);
    expect(wizard.abilities.int).toBe(17);
    const wizardDerived = deriveSheet(wizard);
    expect(wizardDerived.ok && wizardDerived.value.spellcasting?.spellbook).toHaveLength(6);
    const cleric = create(clericCreation);
    const derived = deriveSheet(cleric);
    expect(derived.ok && derived.value.spellcasting?.cantripsKnown).toBe(3);
    const thaumaturge = create({
      ...clericCreation,
      featureChoices: { "divine-order": ["thaumaturge"] },
      spells: {
        ...clericCreation.spells,
        cantrips: ["sacred-flame", "guidance", "thaumaturgy", "light"],
      },
    });
    expect(thaumaturge.spells.cantrips).toHaveLength(4);
  });

  it("accepts the other species and backgrounds", () => {
    const orc = create({
      ...fighterCreation,
      species: { id: "orc" },
      background: {
        id: "soldier",
        tool: "playing-cards-set",
        abilityIncrease: { str: 1, dex: 1, con: 1 },
      },
    });
    expect(orc.species.id).toBe("orc");
    const tiefling = create({
      ...fighterCreation,
      species: { id: "tiefling", size: "medium", lineage: "infernal", spellcastingAbility: "cha" },
      background: { id: "criminal", abilityIncrease: { dex: 2, con: 1 } },
      skills: ["perception", "survival"],
    });
    expect(tiefling.coins.gp).toBe(4 + 16);
    expect(
      create({
        ...fighterCreation,
        species: { id: "dragonborn", lineage: "red-dragon" },
        background: {
          id: "acolyte",
          abilityIncrease: { wis: 2, cha: 1 },
          feat: clericCreation.background.feat,
        },
      }),
    ).toBeDefined();
  });
});

describe("createCharacter: errors", () => {
  it("rejects malformed input", () => {
    expect(problems({}).code).toBe("invalid_input");
    expect(
      problems({ ...fighterCreation, abilityScores: { method: "dice", scores: {} } }).message,
    ).toContain("abilityScores");
  });

  it("checks the standard array", () => {
    fail(
      {
        ...fighterCreation,
        abilityScores: {
          method: "standard-array",
          scores: { str: 15, dex: 15, con: 14, int: 8, wis: 13, cha: 10 },
        },
      },
      "each of 15, 14, 13, 12, 10, 8 exactly once",
    );
  });

  it("checks point buy range and budget", () => {
    const scores = { str: 15, dex: 15, con: 15, int: 8, wis: 8, cha: 8 };
    expect(
      create({ ...fighterCreation, abilityScores: { method: "point-buy", scores } }).abilities.str,
    ).toBe(17);
    const tooMuch = { str: 15, dex: 15, con: 15, int: 10, wis: 8, cha: 8 };
    fail(
      { ...fighterCreation, abilityScores: { method: "point-buy", scores: tooMuch } },
      "costs 29 points, the budget is 27",
    );
    fail(
      {
        ...fighterCreation,
        abilityScores: { method: "point-buy", scores: { ...scores, str: 16 } },
      },
      "abilityScores.scores.str: point-buy scores go from 8 to 15",
    );
  });

  it("checks the background ability increase", () => {
    const withIncrease = (abilityIncrease: Record<string, number>) => ({
      ...fighterCreation,
      background: { ...fighterCreation.background, abilityIncrease },
    });
    fail(withIncrease({ int: 2, con: 1 }), "Soldier only raises str, dex, con; remove int");
    fail(withIncrease({ str: 2, dex: 2 }), "give +2 to one of str, dex, con and +1 to another");
    fail(withIncrease({}), "got nothing");
    fail(withIncrease({ str: 1, dex: 1 }), "or +1 to each of the three");
  });

  it("rejects unknown ids with the valid ones", () => {
    fail(
      { ...fighterCreation, class: "bard" },
      "Unknown class 'bard'. Valid ids: fighter, rogue, wizard, cleric",
    );
    fail({ ...fighterCreation, species: { id: "kobold" } }, "Unknown species 'kobold'");
    fail(
      { ...fighterCreation, background: { id: "hermit", abilityIncrease: {} } },
      "Unknown background 'hermit'",
    );
  });

  it("checks class skills", () => {
    fail({ ...fighterCreation, skills: ["perception"] }, "Fighter picks exactly 2 skills, got 1");
    fail(
      { ...fighterCreation, skills: ["perception", "arcana"] },
      "arcana not on the Fighter list",
    );
    fail(
      { ...fighterCreation, skills: ["perception", "perception"] },
      "perception picked more than once",
    );
  });

  it("lets classes, backgrounds, species and feats grant the same proficiency", () => {
    const overlapping = create({ ...fighterCreation, skills: ["athletics", "survival"] });
    expect(overlapping.skills).toEqual(["athletics", "survival"]);
    const rogue = create({
      ...rogueCreation,
      skills: ["stealth", "perception", "investigation", "deception"],
      species: {
        id: "human",
        size: "medium",
        skill: "stealth",
        feat: { feat: "skilled", skills: ["stealth", "arcana", "history"], tools: [] },
      },
    });
    expect(rogue.species.skill).toBe("stealth");
    const tools = create({
      ...rogueCreation,
      species: {
        id: "human",
        size: "medium",
        skill: "insight",
        feat: { feat: "skilled", tools: ["thieves-tools", "dice-set", "dragonchess-set"] },
      },
    });
    expect(tools.species.feat?.tools).toEqual(["thieves-tools", "dice-set", "dragonchess-set"]);
  });

  it("requires species picks", () => {
    const human = { ...rogueCreation, species: { id: "human", size: "medium" as const } };
    const message = problems(human).message;
    expect(message).toContain("species.skill: Skillful needs a skill");
    expect(message).toContain("species.feat: Versatile needs an origin feat");
    fail(
      {
        ...clericCreation,
        species: { id: "elf", lineage: "wood-elf", spellcastingAbility: "wis" },
      },
      "Keen Senses needs a skill from insight, perception, survival",
    );
    fail(
      {
        ...rogueCreation,
        species: {
          id: "human",
          size: "medium",
          skill: "insight",
          feat: { feat: "skilled", skills: ["arcana"] },
        },
      },
      "Skilled needs exactly 3 skills or tools in total, got 1",
    );
  });

  it("checks feats", () => {
    fail(
      {
        ...wizardCreation,
        background: {
          ...wizardCreation.background,
          feat: { spellcastingAbility: "int", cantrips: ["mage-hand"], spells: [] },
        },
      },
      "background.feat.cantrips: Magic Initiate needs exactly 2, got 1",
    );
    fail(
      {
        ...wizardCreation,
        background: {
          ...wizardCreation.background,
          feat: { ...wizardCreation.background.feat, skills: ["arcana"] },
        },
      },
      "background.feat: Magic Initiate grants no proficiencies",
    );
    fail(
      {
        ...rogueCreation,
        background: { ...rogueCreation.background, feat: { spells: ["bless"] } },
      },
      "Alert grants no spells",
    );
    fail(
      {
        ...rogueCreation,
        species: { id: "human", size: "medium", skill: "insight", feat: { feat: "alert" } },
      },
      "Alert is already the Criminal feat",
    );
    fail(
      {
        ...rogueCreation,
        species: {
          id: "human",
          size: "medium",
          skill: "insight",
          feat: { feat: "skilled", skills: ["stealth", "arcana", "arcana"] },
        },
      },
      "species.feat.skills: arcana picked more than once; every pick must be different.",
    );
    fail(
      {
        ...rogueCreation,
        species: {
          id: "human",
          size: "medium",
          skill: "insight",
          feat: { feat: "skilled", skills: ["stealth"], tools: ["dice-set", "dice-set"] },
        },
      },
      "species.feat.tools: dice-set picked more than once",
    );
    fail(
      {
        ...clericCreation,
        species: {
          id: "human",
          size: "medium",
          skill: "perception",
          feat: {
            feat: "magic-initiate",
            spellList: "cleric",
            spellcastingAbility: "wis",
            cantrips: ["guidance", "resistance"],
            spells: ["bane"],
          },
        },
      },
      "Magic Initiate is already the Acolyte feat",
    );
    fail(
      {
        ...rogueCreation,
        species: {
          id: "human",
          size: "medium",
          skill: "insight",
          feat: { feat: "skilled", tools: ["greatsword", "a", "b"] },
        },
      },
      "species.feat.tools: Unknown Skilled tool 'greatsword'",
    );
  });

  it("lets a Human take Magic Initiate with a different list", () => {
    const sheet = create({
      ...wizardCreation,
      species: {
        id: "human",
        size: "medium",
        skill: "perception",
        feat: {
          feat: "magic-initiate",
          spellList: "cleric",
          spellcastingAbility: "wis",
          cantrips: ["guidance", "resistance"],
          spells: ["bane"],
        },
      },
    });
    expect(sheet.species.feat?.feat).toBe("magic-initiate");
  });

  it("checks feature choices", () => {
    fail(
      { ...fighterCreation, featureChoices: {} },
      "featureChoices.fighting-style: Fighting Style needs exactly 1 pick (one of archery",
    );
    fail(
      { ...rogueCreation, featureChoices: { expertise: ["stealth"] } },
      "Expertise needs exactly 2 picks",
    );
    fail(
      { ...rogueCreation, featureChoices: { expertise: ["stealth", "stealth"] } },
      "stealth picked more than once",
    );
    fail(
      {
        ...fighterCreation,
        featureChoices: { "fighting-style": ["defense"], expertise: ["stealth"] },
      },
      "featureChoices.expertise: no choice to make by level 1; choices by level 1: fighting-style. Remove it.",
    );
    fail(
      { ...wizardCreation, featureChoices: { scholar: ["arcana"] } },
      "featureChoices.scholar: no choice to make by level 1",
    );
    fail(
      { ...clericCreation, featureChoices: { "divine-order": ["warrior"] } },
      "featureChoices.divine-order: Unknown Divine Order option 'warrior'. Valid ids: protector, thaumaturge.",
    );
    fail(
      { ...rogueCreation, featureChoices: { expertise: ["stealth", "arcana"] } },
      "Expertise needs proficiency: arcana",
    );
  });

  it("checks weapon masteries", () => {
    fail(
      { ...fighterCreation, weaponMasteries: ["greatsword"] },
      "Fighter masters exactly 3 kinds of weapon, got 1",
    );
    fail(
      { ...fighterCreation, weaponMasteries: ["greatsword", "greatsword", "flail"] },
      "greatsword picked more than once",
    );
    fail(
      { ...rogueCreation, weaponMasteries: ["dagger", "longsword"] },
      "longsword not a weapon Rogue is proficient with",
    );
    fail(
      { ...clericCreation, weaponMasteries: ["mace"] },
      "Cleric has no Weapon Mastery at this level",
    );
  });

  it("checks spells", () => {
    const spells = wizardCreation.spells;
    const withSpells = (patch: Record<string, string[]>) => ({
      ...wizardCreation,
      spells: { ...spells, ...patch },
    });
    fail(withSpells({ cantrips: ["fire-bolt"] }), "Wizard knows exactly 3 cantrips, got 1");
    fail(
      withSpells({ cantrips: ["fire-bolt", "light", "sacred-flame"] }),
      "sacred-flame not on the wizard cantrip list",
    );
    fail(
      withSpells({ cantrips: ["fire-bolt", "light", "light"] }),
      "spells.cantrips: light picked more than once",
    );
    fail(
      withSpells({ prepared: ["magic-missile"] }),
      "Wizard prepares exactly 4 level 1+ spells at level 1, got 1; send the full list",
    );
    fail(
      withSpells({ prepared: ["magic-missile", "shield", "mage-armor", "burning-hands"] }),
      "burning-hands not among the spells in the spellbook",
    );
    fail(
      withSpells({ spellbook: ["magic-missile"] }),
      "spells.spellbook: The spellbook starts with exactly 6 level 1 spells, got 1",
    );
    fail(
      withSpells({
        spellbook: [
          "magic-missile",
          "shield",
          "mage-armor",
          "sleep",
          "thunderwave",
          "scorching-ray",
        ],
      }),
      "scorching-ray not wizard spells of level 1.",
    );
    fail(
      { ...fighterCreation, spells: { cantrips: ["light"], prepared: [], spellbook: [] } },
      "Fighter doesn't cast spells",
    );
    fail(
      { ...clericCreation, spells: { ...clericCreation.spells, spellbook: ["bless"] } },
      "Cleric has no spellbook",
    );
    fail(
      {
        ...clericCreation,
        spells: {
          ...clericCreation.spells,
          prepared: ["healing-word", "guiding-bolt", "shield-of-faith", "aid"],
        },
      },
      "aid not among the cleric spells of level 1.",
    );
    fail(
      {
        ...clericCreation,
        featureChoices: { "divine-order": ["thaumaturge"] },
        spells: { ...clericCreation.spells, cantrips: ["sacred-flame", "guidance", "thaumaturgy"] },
      },
      "Cleric knows exactly 4 cantrips, got 3",
    );
  });

  it("reports every problem at once with numbers", () => {
    const error = problems({
      ...fighterCreation,
      abilityScores: {
        method: "standard-array",
        scores: { str: 18, dex: 12, con: 14, int: 8, wis: 13, cha: 10 },
      },
      skills: ["perception"],
      featureChoices: {},
      weaponMasteries: [],
    });
    expect(error.code).toBe("invalid_character");
    expect(error.message).toContain("4 problems");
    for (const fragment of [
      "1. abilityScores",
      "2. skills",
      "3. featureChoices.fighting-style",
      "4. weaponMasteries",
    ]) {
      expect(error.message).toContain(fragment);
    }
    expect(error.message).toContain("Fix all of them and send the character again.");
    expect(problems({ ...fighterCreation, class: "bard", skills: [] }).message).toContain(
      "1 problem",
    );
  });

  it("surfaces rule errors found while deriving the sheet", () => {
    fail(
      { ...fighterCreation, background: { ...fighterCreation.background, tool: undefined } },
      "background.tool: Soldier needs a gaming-set id: one of",
    );
    for (const tool of ["thieves-tools", "greatsword"]) {
      fail(
        { ...fighterCreation, background: { ...fighterCreation.background, tool } },
        "background.tool: Soldier needs a gaming-set id: one of",
      );
    }
    fail({ ...fighterCreation, species: { id: "gnome" } }, "Gnome needs a lineage");
  });
});

describe("createCharacter: all problems at once", () => {
  const broken = {
    ...wizardCreation,
    species: {
      id: "human",
      skill: "perception",
      feat: { feat: "skilled", skills: ["athletics", "history", "stealth"] },
    },
    background: {
      ...wizardCreation.background,
      feat: {
        spellcastingAbility: "int",
        cantrips: ["sacred-flame", "guidance"],
        spells: ["bless"],
      },
    },
    spells: {
      ...wizardCreation.spells,
      cantrips: ["sacred-flame", "light", "fire-bolt"],
      prepared: ["bless"],
    },
  };

  it("reports the size, the Magic Initiate picks and the spell lists in one response", () => {
    const { message } = problems(broken);
    expect(message).toContain("set species.size");
    expect(message).toContain(
      "background.feat.cantrips: sacred-flame, guidance not on the wizard level 0 spell list",
    );
    expect(message).toContain("Sage fixes the Magic Initiate spell list to wizard");
    expect(message).toContain("spells.cantrips: sacred-flame not on the wizard cantrip list");
    expect(message).toContain("spells.prepared: Wizard prepares exactly 4");
    expect(message).not.toContain("weapon mastery and spell checks run once these are fixed");
  });

  it("lists the valid options for counts and choices", () => {
    expect(problems({ ...fighterCreation, skills: ["perception"] }).message).toContain(
      "picks exactly 2 skills, got 1. Options: acrobatics, animal-handling, athletics",
    );
    expect(problems({ ...fighterCreation, weaponMasteries: ["greatsword"] }).message).toMatch(
      /masters exactly 3 kinds of weapon, got 1\. Options: .*flail.*greatsword/,
    );
    expect(
      problems({
        ...fighterCreation,
        background: { ...fighterCreation.background, tool: undefined },
      }).message,
    ).toContain("one of dice-set, dragonchess-set, playing-cards-set, three-dragon-ante-set");
    expect(
      problems({ ...wizardCreation, spells: { ...wizardCreation.spells, cantrips: ["light"] } })
        .message,
    ).toContain("knows exactly 3 cantrips, got 1. Options: ");
  });

  it("says more checks follow when an unknown id stops the later ones", () => {
    expect(problems({ ...fighterCreation, class: "bard" }).message).toContain(
      "weapon mastery and spell checks run once these are fixed",
    );
  });

  it("stores the extra spellbook spells and derives them apart from the prepared ones", () => {
    const sheet = create(wizardCreation);
    expect(sheet.spells.spellbook).toEqual(wizardCreation.spells?.spellbook);
    const derived = deriveSheet(sheet);
    expect(derived.ok && derived.value.spellcasting?.spellbook).toEqual(
      expect.arrayContaining(["thunderwave", "detect-magic"]),
    );
  });

  it("equips only the armor and the shield at creation", () => {
    const cleric = create(clericCreation);
    expect(cleric.inventory.find((entry) => entry.id === "shield")?.equipped).toBe(true);
    expect(cleric.inventory.find((entry) => entry.id === "mace")?.equipped).toBe(false);
  });
});

describe("createCharacter: size limits", () => {
  it.each([
    ["name", "x".repeat(61), "at most 60 characters"],
    ["name", "two\nlines", "one line without '#'"],
    ["playerName", "# Heading", "one line without '#'"],
    ["playerName", "   ", "Invalid character"],
  ])("rejects a %s of %j", (field, value, fragment) => {
    fail({ ...fighterCreation, [field]: value }, fragment);
  });

  it("bounds the lists of choices", () => {
    fail(
      { ...fighterCreation, weaponMasteries: Array.from({ length: 21 }, () => "dagger") },
      "weaponMasteries",
    );
    fail({ ...fighterCreation, skills: Array.from({ length: 21 }, () => "stealth") }, "skills");
  });
});
