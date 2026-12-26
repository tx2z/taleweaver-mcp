import { describe, expect, it } from "vitest";
import {
  characterSheetSchema,
  derivedSheetSchema,
  type CharacterSheet,
  type DerivedSheet,
} from "../../src/index.js";
import { emptyFeatChoices, type FeatChoices } from "../../src/character/sheet.js";
import {
  cleric3,
  created,
  deriveFailure,
  derived,
  fighter,
  fighter3,
  fighterCreation,
  item,
  levelUp,
  rogue,
  rogue3,
  run,
  wizard,
  wizard3,
} from "./support.js";

/** Derives the sheet with some stored values replaced; the sheet must stay valid. */
function variant(sheet: CharacterSheet, patch: Partial<CharacterSheet>): DerivedSheet {
  const result = derived({ ...sheet, ...patch });
  expect(derivedSheetSchema.safeParse(result).success).toBe(true);
  return result;
}

/** A complete feat selection: every pick list present and empty unless overridden. */
function pick(feat: string, picks: Partial<FeatChoices> = {}) {
  return { ...emptyFeatChoices, feat, ...picks };
}

function skill(sheet: DerivedSheet, id: string) {
  const found = sheet.skills.find((entry) => entry.id === id);
  if (found === undefined) {
    throw new Error(`no skill ${id}`);
  }
  return found;
}

function attack(sheet: DerivedSheet, id: string) {
  const found = sheet.attacks.find((entry) => entry.id === id);
  if (found === undefined) {
    throw new Error(`no attack ${id}`);
  }
  return found;
}

describe("stored sheet schema", () => {
  it("fills defaults for play state", () => {
    expect(fighter.coins).toEqual({ cp: 0, sp: 0, ep: 0, gp: 18, pp: 0 });
    expect(fighter.deathSaves).toEqual({ successes: 0, failures: 0, stable: false });
    expect(fighter.hp).toEqual({ current: 13, temp: 0 });
    expect(fighter.inventory.find((entry) => entry.id === "javelin")).toMatchObject({
      quantity: 8,
      equipped: false,
      attuned: false,
    });
    expect(fighter.inventory.filter((entry) => entry.equipped).map((entry) => entry.id)).toEqual([
      "chain-mail",
    ]);
  });

  it("rejects bad values", () => {
    expect(characterSheetSchema.safeParse({ ...fighter, level: 4 }).success).toBe(false);
    expect(characterSheetSchema.safeParse({ ...fighter, conditions: ["exhaustion"] }).success).toBe(
      false,
    );
    expect(
      characterSheetSchema.safeParse({ ...fighter, deathSaves: { successes: 3 } }).success,
    ).toBe(false);
  });
});

describe("stored sheet invariants", () => {
  it.each([
    [
      "hp above the maximum",
      { hp: { current: 14, temp: 0 } },
      "hp.current 14 is above the Hit Point maximum 13.",
    ],
    [
      "more Hit Dice spent than the level",
      { hitDiceSpent: 2 },
      "hitDiceSpent 2 is more than the 1 Hit Dice.",
    ],
    [
      "dead with Hit Points",
      { deathSaves: { successes: 0, failures: 3, stable: false } },
      "deathSaves.failures is 3 (dead) but hp.current is above 0.",
    ],
    [
      "stable with Hit Points",
      { deathSaves: { successes: 0, failures: 0, stable: true } },
      "deathSaves.stable is only possible at 0 HP.",
    ],
  ] as [string, Partial<CharacterSheet>, string][])("rejects %s", (_name, patch, message) => {
    expect(deriveFailure({ ...fighter, ...patch })).toBe(`invalid_choice: ${message}`);
  });

  it("requires the XP of the current level", () => {
    expect(deriveFailure({ ...fighter3, xp: 899 })).toBe(
      "invalid_choice: xp 899 is below the 900 XP of level 3.",
    );
    expect(deriveFailure({ ...levelUp(fighter, {}), xp: 0 })).toBe(
      "invalid_choice: xp 0 is below the 300 XP of level 2.",
    );
    expect(derived({ ...fighter3, xp: 900 }).level).toBe(3);
  });

  it("accepts a dying and a stable character at 0 HP", () => {
    expect(
      derived({
        ...fighter,
        hp: { current: 0, temp: 0 },
        deathSaves: { successes: 1, failures: 2, stable: false },
      }).deathSaves,
    ).toMatchObject({ successes: 1, failures: 2 });
    expect(
      derived({
        ...fighter,
        hp: { current: 0, temp: 0 },
        deathSaves: { successes: 0, failures: 0, stable: true },
      }).deathSaves.stable,
    ).toBe(true);
  });
});

describe("Fighter (Dwarf, Soldier, level 1)", () => {
  const sheet = derived(fighter);

  it("computes core numbers", () => {
    expect(sheet.proficiencyBonus).toBe(2);
    expect(sheet.abilities.str).toEqual({ score: 17, modifier: 3 });
    expect(sheet.hitPoints).toEqual({ max: 13, current: 13, temp: 0 });
    expect(sheet.hitDice).toEqual({ die: 10, total: 1, remaining: 1 });
    expect(sheet.armorClass.total).toBe(17);
    expect(sheet.initiative.modifier).toBe(1);
    expect(sheet.speed).toEqual({ walk: 30 });
    expect(sheet.darkvision).toBe(120);
    expect(sheet.resistances).toEqual(["poison"]);
  });

  it("computes saves, skills and passive Perception", () => {
    expect(sheet.savingThrows.str).toMatchObject({ proficient: true, modifier: 5 });
    expect(sheet.savingThrows.con).toMatchObject({ proficient: true, modifier: 4 });
    expect(sheet.savingThrows.dex).toMatchObject({ proficient: false, modifier: 1 });
    expect(skill(sheet, "athletics")).toMatchObject({ proficiency: "proficient", modifier: 5 });
    expect(skill(sheet, "perception").modifier).toBe(3);
    expect(sheet.passivePerception).toBe(13);
    expect(skill(sheet, "stealth").modifier).toBe(1);
    expect(sheet.skills).toHaveLength(18);
    expect(sheet.proficiencies.tools).toEqual(["dice-set"]);
  });

  it("lists weapons that are carried without being equipped and a flat unarmed strike", () => {
    const carried = variant(fighter, { inventory: [item("dagger")] });
    expect(carried.attacks.map((entry) => entry.id)).toEqual(["unarmed-strike", "dagger"]);
    const weak = variant(fighter, { abilities: { ...fighter.abilities, str: 8 } });
    expect(attack(weak, "unarmed-strike").damage).toEqual({
      dice: "0",
      modifier: 0,
      type: "bludgeoning",
    });
  });

  it("flags a ranged weapon whose ammunition is not carried and adds no modifier to fixed damage", () => {
    const bow = variant(fighter, { inventory: [item("shortbow")] });
    expect(attack(bow, "shortbow").missingAmmunition).toBe("needs Arrows; none carried");
    const stocked = variant(fighter, {
      inventory: [item("shortbow"), item("arrows", { quantity: 20 })],
    });
    expect(attack(stocked, "shortbow").missingAmmunition).toBeUndefined();
    const sling = variant(fighter, { inventory: [item("sling")] });
    expect(attack(sling, "sling").missingAmmunition).toContain(
      "needs Bullets, Firearm or Bullets, Sling",
    );
    const blowgun = variant(fighter, {
      inventory: [item("blowgun"), item("needles", { quantity: 5 })],
    });
    expect(attack(blowgun, "blowgun").damage).toEqual({ dice: "1", modifier: 0, type: "piercing" });
  });

  it("lists every carried weapon plus the unarmed strike", () => {
    expect(sheet.attacks.map((entry) => entry.id)).toEqual([
      "unarmed-strike",
      "greatsword",
      "flail",
      "javelin",
      "spear",
      "shortbow",
    ]);
    expect(attack(sheet, "greatsword")).toMatchObject({
      ability: "str",
      proficient: true,
      modifier: 5,
      damage: { dice: "2d6", modifier: 3, type: "slashing" },
      mastery: "graze",
      criticalRange: 20,
    });
    expect(attack(sheet, "javelin").mastery).toBe("slow");
    expect(attack(sheet, "unarmed-strike")).toMatchObject({
      modifier: 5,
      damage: { dice: "4", modifier: 0 },
    });
  });

  it("derives feature uses and heavy armor stealth disadvantage", () => {
    expect(sheet.featureUses).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "second-wind",
          max: 2,
          used: 0,
          recovery: "short-rest-one-long-rest-all",
        }),
        expect.objectContaining({ id: "stonecunning", max: 2 }),
      ]),
    );
    expect(sheet.features.find((feature) => feature.id === "second-wind")?.healing).toEqual({
      dice: "1d10",
      bonus: 1,
    });
    expect(sheet.rollEffects).toContainEqual(
      expect.objectContaining({ tests: ["skill"], skill: "stealth" }),
    );
    expect(sheet.spellcasting).toBeUndefined();
  });

  it("applies the Great Weapon Fighting floor and Archery to the matching weapons", () => {
    const inventory = [item("greatsword", { equipped: true }), item("longbow", { equipped: true })];
    const gwf = variant(fighter, {
      featureChoices: { "fighting-style": ["great-weapon-fighting"] },
      inventory,
    });
    expect(attack(gwf, "greatsword").damageDieFloor).toBe(3);
    expect(attack(gwf, "longbow").damageDieFloor).toBeUndefined();
    expect(gwf.armorClass.total).toBe(11);
    const archery = variant(fighter, {
      featureChoices: { "fighting-style": ["archery"] },
      inventory,
    });
    expect(attack(archery, "greatsword").modifier).toBe(5);
    expect(attack(archery, "longbow")).toMatchObject({
      ability: "dex",
      modifier: 5,
      damage: { dice: "1d8", modifier: 1 },
    });
  });

  it("reduces Speed for armor without the Strength and for Exhaustion", () => {
    const weak = variant(fighter, { abilities: { ...fighter.abilities, str: 12 } });
    expect(weak.speed.walk).toBe(20);
    expect(weak.notes.join(" ")).toContain("Strength 13");
    expect(variant(fighter, { exhaustion: 2 }).speed.walk).toBe(20);
  });

  it("adds the Champion features at level 3", () => {
    const champion = derived(fighter3);
    expect(attack(champion, "greatsword").criticalRange).toBe(19);
    expect(champion.hitPoints.max).toBe(10 + 2 * 6 + 3 * 3);
    expect(champion.rollEffects).toContainEqual(expect.objectContaining({ tests: ["initiative"] }));
    expect(champion.rollEffects).toContainEqual(expect.objectContaining({ skill: "athletics" }));
  });
});

describe("two-handed weapons and shields", () => {
  const shield = item("shield", { equipped: true });

  it("can't use a two-handed weapon while a shield is equipped", () => {
    const sheet = variant(fighter, {
      inventory: [
        item("greatsword", { equipped: true }),
        item("flail", { equipped: true }),
        shield,
      ],
    });
    expect(sheet.attacks.map((entry) => entry.id)).toEqual(["unarmed-strike", "flail"]);
    expect(sheet.notes).toContain(
      "greatsword needs two hands, so it can't be used while a shield is equipped.",
    );
    expect(sheet.armorClass.total).toBe(13);
  });

  it("wields a versatile weapon with one hand next to a shield: one-handed damage and no Great Weapon Fighting floor", () => {
    const style = { featureChoices: { "fighting-style": ["great-weapon-fighting"] } };
    const twoHanded = variant(fighter, {
      ...style,
      inventory: [item("longsword", { equipped: true })],
    });
    expect(attack(twoHanded, "longsword")).toMatchObject({
      versatileDice: "1d10",
      damageDieFloor: 3,
    });
    const withShield = variant(fighter, {
      ...style,
      inventory: [item("longsword", { equipped: true }), shield],
    });
    const longsword = attack(withShield, "longsword");
    expect(longsword.versatileDice).toBeUndefined();
    expect(longsword.damageDieFloor).toBeUndefined();
    expect(longsword.damage.dice).toBe("1d8");
  });

  it("still uses a Lance next to a shield because it is one-handed while mounted", () => {
    const sheet = variant(fighter, { inventory: [item("lance", { equipped: true }), shield] });
    expect(sheet.attacks.map((entry) => entry.id)).toEqual(["unarmed-strike", "lance"]);
    expect(sheet.notes.join(" ")).not.toContain("two hands");
  });
});

describe("finesse and ranged weapons", () => {
  it("lets a finesse ranged weapon (Dart) use the better of Strength and Dexterity", () => {
    const strong = variant(fighter, { inventory: [item("dart", { equipped: true })] });
    expect(attack(strong, "dart")).toMatchObject({
      ability: "str",
      modifier: 5,
      damage: { modifier: 3 },
    });
    const agile = variant(rogue3, { inventory: [item("dart", { equipped: true })] });
    expect(attack(agile, "dart")).toMatchObject({
      ability: "dex",
      modifier: 5,
      damage: { modifier: 3 },
    });
  });
});

describe("Rogue (Wood Elf, Criminal, level 3)", () => {
  const sheet = derived(rogue3);

  it("computes core numbers", () => {
    expect(sheet.proficiencyBonus).toBe(2);
    expect(sheet.hitPoints.max).toBe(8 + 2 * 5 + 3 * 2);
    expect(sheet.armorClass.total).toBe(14);
    expect(sheet.initiative).toMatchObject({
      modifier: 5,
      parts: [
        { label: "DEX", value: 3 },
        { label: "Alert", value: 2 },
      ],
    });
    expect(sheet.speed).toEqual({ walk: 35, climb: 35 });
    expect(sheet.darkvision).toBe(60);
    expect(sheet.savingThrows.dex.modifier).toBe(5);
    expect(sheet.savingThrows.int.modifier).toBe(3);
  });

  it("applies Expertise, the species skill and background skills", () => {
    expect(skill(sheet, "stealth")).toMatchObject({ proficiency: "expertise", modifier: 7 });
    expect(skill(sheet, "perception")).toMatchObject({ proficiency: "expertise", modifier: 6 });
    expect(sheet.passivePerception).toBe(16);
    expect(skill(sheet, "insight")).toMatchObject({ proficiency: "proficient", modifier: 4 });
    expect(skill(sheet, "sleight-of-hand").modifier).toBe(5);
    expect(skill(sheet, "athletics").modifier).toBe(-1);
    expect(sheet.proficiencies.tools).toEqual(["thieves-tools"]);
  });

  it("lets finesse and ranged weapons use Dexterity and trains martial finesse weapons", () => {
    expect(attack(sheet, "shortsword")).toMatchObject({
      ability: "dex",
      proficient: true,
      modifier: 5,
      mastery: "vex",
    });
    expect(attack(sheet, "dagger")).toMatchObject({ ability: "dex", mastery: "nick" });
    expect(attack(sheet, "shortbow")).toMatchObject({ ability: "dex", modifier: 5 });
    const martialHeavy = variant(rogue3, { inventory: [item("greatsword", { equipped: true })] });
    expect(attack(martialHeavy, "greatsword")).toMatchObject({ proficient: false, modifier: -1 });
  });

  it("grants the lineage spells with a free cast", () => {
    expect(sheet.spells.map((spell) => spell.id)).toEqual(["druidcraft", "longstrider"]);
    expect(sheet.spells[1]).toMatchObject({
      saveDc: 12,
      usesId: "lineage:longstrider",
      origin: "Wood Elf",
    });
    expect(sheet.featureUses).toContainEqual(
      expect.objectContaining({ id: "lineage:longstrider", max: 1, recovery: "long-rest" }),
    );
    expect(derived(levelUp(rogue, {})).spells.map((spell) => spell.id)).toEqual(["druidcraft"]);
  });

  it("gives the Cloak of Elvenkind Advantage only while equipped and attuned", () => {
    const cloak = (flags: { equipped?: boolean; attuned?: boolean }) =>
      variant(rogue3, { inventory: [item("cloak-of-elvenkind", flags)] }).rollEffects.some(
        (effect) =>
          effect.source === "Cloak of Elvenkind" &&
          effect.mode === "advantage" &&
          effect.skill === "stealth",
      );
    expect(cloak({ equipped: true, attuned: true })).toBe(true);
    for (const flags of [{ equipped: true }, { attuned: true }, {}]) {
      expect(cloak(flags)).toBe(false);
    }
  });
});

describe("Wizard (Forest Gnome, Sage, level 3)", () => {
  const sheet = derived(wizard3);

  it("computes core numbers", () => {
    expect(sheet.hitPoints.max).toBe(6 + 2 * 4 + 3 * 2);
    expect(sheet.hitDice).toEqual({ die: 6, total: 3, remaining: 3 });
    expect(sheet.armorClass.total).toBe(12);
    expect(sheet.species.size).toBe("small");
    expect(sheet.proficiencies).toEqual({
      weapons: ["simple"],
      armor: [],
      tools: ["calligraphers-supplies"],
    });
    expect(skill(sheet, "arcana")).toMatchObject({ proficiency: "expertise", modifier: 7 });
    expect(skill(sheet, "history")).toMatchObject({ modifier: 5 });
  });

  it("computes spellcasting", () => {
    expect(sheet.spellcasting).toMatchObject({
      ability: "int",
      saveDc: 13,
      attackModifier: 5,
      cantripsKnown: 3,
      preparedLimit: 6,
      slots: [
        { level: 1, max: 4, used: 0, remaining: 4 },
        { level: 2, max: 2, used: 0, remaining: 2 },
      ],
    });
    expect(sheet.spellcasting?.spellbook).toEqual(
      expect.arrayContaining(["magic-missile", "scorching-ray", "shatter", "misty-step"]),
    );
    expect(sheet.spellcasting?.spellbook).toHaveLength(12);
    const fireBolt = sheet.spells.find((spell) => spell.id === "fire-bolt");
    expect(fireBolt?.attack).toMatchObject({ type: "ranged", modifier: 5 });
    const origins = new Set(sheet.spells.map((spell) => spell.origin));
    expect(origins).toEqual(new Set(["Wizard", "Forest Gnome", "Magic Initiate (wizard)"]));
    expect(sheet.spells.filter((spell) => spell.id === "sleep")).toEqual([
      expect.objectContaining({ origin: "Wizard", usesId: "magic-initiate:wizard:sleep" }),
    ]);
    const ids = sheet.spells.map((spell) => spell.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("subtracts the Exhaustion penalty from spell attack rolls but not from the save DC", () => {
    const tired = variant(wizard3, { exhaustion: 2 });
    expect(tired.spellcasting).toMatchObject({ saveDc: 13, attackModifier: 1 });
    expect(tired.spells.find((spell) => spell.id === "fire-bolt")?.attack).toMatchObject({
      modifier: 1,
      parts: [
        { label: "INT", value: 3 },
        { label: "proficiency", value: 2 },
        { label: "exhaustion", value: -4 },
      ],
    });
    expect(tired.spells.find((spell) => spell.id === "fire-bolt")?.saveDc).toBe(13);
  });

  it("tracks feature uses", () => {
    const spent = run(wizard3, [{ type: "use_feature", key: "arcane-recovery" }]).sheet;
    expect(derived(spent).featureUses).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: "arcane-recovery", max: 1, used: 1, remaining: 0 }),
        expect.objectContaining({ id: "lineage:speak-with-animals", max: 2 }),
        expect.objectContaining({ id: "magic-initiate:wizard:sleep", max: 1 }),
      ]),
    );
    expect(sheet.featureUses).toContainEqual(
      expect.objectContaining({ id: "arcane-recovery", used: 0, remaining: 1 }),
    );
  });

  it("gives the gnome Advantage on Intelligence, Wisdom and Charisma saves", () => {
    expect(sheet.rollEffects).toContainEqual(
      expect.objectContaining({ source: "Gnomish Cunning", abilities: ["int", "wis", "cha"] }),
    );
  });

  it("uses a versatile staff", () => {
    expect(attack(sheet, "quarterstaff")).toMatchObject({
      modifier: 1,
      versatileDice: "1d8",
      damage: { modifier: -1 },
    });
  });
});

describe("Cleric (Human, Acolyte, level 3)", () => {
  const sheet = derived(cleric3);

  it("computes core numbers", () => {
    expect(sheet.hitPoints).toEqual({ max: 8 + 2 * 5 + 3 * 2, current: 24, temp: 0 });
    expect(sheet.armorClass.total).toBe(13 - 1 + 2);
    expect(sheet.proficiencies.weapons).toEqual(["simple", "martial"]);
    expect(sheet.proficiencies.armor).toEqual(["light", "medium", "shield", "heavy"]);
    expect(attack(sheet, "mace")).toMatchObject({
      modifier: 3,
      damage: { dice: "1d6", modifier: 1 },
    });
    expect(sheet.passivePerception).toBe(15);
    expect(skill(sheet, "history").modifier).toBe(2);
    expect(skill(sheet, "athletics").modifier).toBe(3);
    expect(sheet.proficiencies.tools).toEqual(["calligraphers-supplies"]);
  });

  it("computes spellcasting with always-prepared domain spells", () => {
    expect(sheet.spellcasting).toMatchObject({
      ability: "wis",
      saveDc: 13,
      attackModifier: 5,
      cantripsKnown: 3,
      preparedLimit: 6,
    });
    const always = sheet.spells.filter(
      (spell) => spell.alwaysPrepared && spell.origin === "Cleric",
    );
    expect(always.map((spell) => spell.id)).toEqual([
      "aid",
      "bless",
      "cure-wounds",
      "lesser-restoration",
    ]);
    expect(sheet.spells.filter((spell) => spell.id === "bless")).toEqual([
      expect.objectContaining({ origin: "Cleric", usesId: "magic-initiate:cleric:bless" }),
    ]);
    expect(sheet.featureUses).toContainEqual(
      expect.objectContaining({ id: "channel-divinity", max: 2 }),
    );
  });

  it("lists a prepared spell that the domain always prepares only once", () => {
    const duplicated = variant(cleric3, {
      spells: { ...cleric3.spells, prepared: [...cleric3.spells.prepared.slice(1), "cure-wounds"] },
    });
    const cureWounds = duplicated.spells.filter((spell) => spell.id === "cure-wounds");
    expect(cureWounds).toHaveLength(1);
    expect(cureWounds[0]).toMatchObject({ origin: "Cleric", alwaysPrepared: true });
  });

  it("applies the Thaumaturge order instead of the Protector", () => {
    const chainMail = item("chain-mail", { equipped: true });
    const thaumaturge = variant(cleric3, {
      featureChoices: { "divine-order": ["thaumaturge"] },
      inventory: [chainMail],
    });
    expect(thaumaturge.spellcasting?.cantripsKnown).toBe(4);
    expect(skill(thaumaturge, "religion").modifier).toBe(0 + 2 + 3);
    expect(skill(thaumaturge, "arcana").parts).toContainEqual({ label: "Thaumaturge", value: 3 });
    expect(skill(thaumaturge, "history").parts.map((part) => part.label)).not.toContain(
      "Thaumaturge",
    );
    expect(thaumaturge.proficiencies.weapons).toEqual(["simple"]);
    expect(thaumaturge.proficiencies.armor).not.toContain("heavy");
    expect(thaumaturge.notes.join(" ")).toContain("without heavy armor training");
    expect(thaumaturge.rollEffects).toContainEqual(
      expect.objectContaining({ abilities: ["str", "dex"] }),
    );
    expect(variant(cleric3, { inventory: [chainMail] }).notes.join(" ")).not.toContain(
      "without heavy armor training",
    );
  });

  it("never lowers the Thaumaturge bonus below +1", () => {
    const low = variant(cleric3, {
      featureChoices: { "divine-order": ["thaumaturge"] },
      abilities: { ...cleric3.abilities, wis: 9 },
    });
    expect(skill(low, "arcana").parts).toContainEqual({ label: "Thaumaturge", value: 1 });
  });
});

describe("species", () => {
  const species = (choice: CharacterSheet["species"]) =>
    variant(fighter, { species: choice, hp: { current: 1, temp: 0 } });

  it.each([
    [{ id: "dragonborn", lineage: "blue-dragon" }, 30, 60, ["lightning"]],
    [{ id: "dragonborn", lineage: "red-dragon" }, 30, 60, ["fire"]],
    [{ id: "goliath", lineage: "stones-endurance" }, 35, 0, []],
    [{ id: "halfling" }, 30, 0, []],
    [{ id: "orc" }, 30, 120, []],
    [{ id: "elf", lineage: "drow", spellcastingAbility: "cha", skill: "insight" }, 30, 120, []],
    [
      { id: "tiefling", lineage: "infernal", size: "small", spellcastingAbility: "cha" },
      30,
      60,
      ["fire"],
    ],
  ] as const)("%j", (choice, walk, darkvision, resistances) => {
    const sheet = species(choice);
    expect(sheet.speed.walk).toBe(walk);
    expect(sheet.darkvision).toBe(darkvision);
    expect(sheet.resistances).toEqual(resistances);
  });

  it("grants tiefling cantrips and the level 3 spell", () => {
    const tiefling = derived(
      levelUp(
        created({
          ...fighterCreation,
          species: {
            id: "tiefling",
            lineage: "infernal",
            size: "small",
            spellcastingAbility: "cha",
          },
        }),
        {},
        { subclass: "champion" },
      ),
    );
    expect(tiefling.spells.map((spell) => spell.id)).toEqual([
      "fire-bolt",
      "thaumaturgy",
      "hellish-rebuke",
    ]);
    expect(tiefling.spells[0]?.attack?.modifier).toBe(2);
  });

  it("lets a High Elf swap the lineage cantrip", () => {
    const elf = species({
      id: "elf",
      lineage: "high-elf",
      spellcastingAbility: "int",
      lineageCantrip: "fire-bolt",
      skill: "insight",
    });
    expect(elf.spells.map((spell) => spell.id)).toEqual(["fire-bolt"]);
  });

  it("gives a Human the Versatile feat's Alert bonus", () => {
    const human = species({ id: "human", size: "small", skill: "stealth", feat: pick("alert") });
    expect(human.initiative.modifier).toBe(3);
    expect(skill(human, "stealth").proficiency).toBe("proficient");
  });
});

describe("conditions", () => {
  it("collects Advantage and Disadvantage sources and automatic failures", () => {
    const sheet = variant(fighter, {
      conditions: ["poisoned", "restrained", "stunned", "blinded", "prone", "grappled"],
    });
    const sources = sheet.rollEffects.map((effect) => effect.source);
    expect(sources).toEqual(
      expect.arrayContaining(["Poisoned", "Restrained", "Stunned", "Blinded", "Prone"]),
    );
    expect(sheet.autoFailSaves).toEqual([{ source: "Stunned", abilities: ["str", "dex"] }]);
    expect(sheet.speed.walk).toBe(0);
    expect(sheet.conditions).toHaveLength(6);
    expect(sheet.notes.join(" ")).toContain("other than the grappler");
  });

  it("covers the remaining conditions", () => {
    const sheet = variant(fighter, {
      conditions: [
        "charmed",
        "deafened",
        "frightened",
        "incapacitated",
        "invisible",
        "paralyzed",
        "petrified",
        "unconscious",
        "poisoned",
      ],
    });
    expect(sheet.autoFailSaves.map((fail) => fail.source)).toEqual([
      "Paralyzed",
      "Petrified",
      "Unconscious",
    ]);
    expect(sheet.rollEffects.some((effect) => effect.source.startsWith("Frightened"))).toBe(true);
    expect(sheet.rollEffects).toContainEqual(
      expect.objectContaining({ source: "Invisible", mode: "advantage" }),
    );
  });

  it("gives a Petrified character Resistance to all damage", () => {
    const stone = variant(fighter, { conditions: ["petrified"] });
    expect(stone.resistances).toHaveLength(13);
    expect(stone.resistances).toEqual(
      expect.arrayContaining(["bludgeoning", "force", "psychic", "poison"]),
    );
    expect(variant(fighter, { conditions: ["paralyzed"] }).resistances).toEqual(["poison"]);
  });

  it("lowers passive Perception with Disadvantage and applies Exhaustion to d20 Tests only", () => {
    const sheet = variant(fighter, { conditions: ["poisoned"], exhaustion: 1 });
    expect(sheet.passivePerception).toBe(10 + 3 - 5);
    expect(skill(sheet, "perception").modifier).toBe(3 - 2);
    expect(sheet.initiative.parts).toContainEqual({ label: "exhaustion", value: -2 });
  });

  it("keeps the Exhaustion penalty out of passive Perception, which is not a roll", () => {
    const sheet = variant(fighter, { exhaustion: 3 });
    expect(sheet.passivePerception).toBe(13);
    expect(skill(sheet, "perception")).toMatchObject({
      modifier: 3 - 6,
      parts: [
        { label: "WIS", value: 1 },
        { label: "proficiency", value: 2 },
        { label: "exhaustion", value: -6 },
      ],
    });
  });
});

describe("magic items and inventory", () => {
  it("applies the Stone of Good Luck only when equipped and attuned", () => {
    const stone = (flags: { equipped?: boolean; attuned?: boolean }) =>
      variant(fighter, { inventory: [item("stone-of-good-luck", flags)] });
    const active = stone({ equipped: true, attuned: true });
    expect(active.savingThrows.str.modifier).toBe(6);
    expect(active.abilityChecks.dex.modifier).toBe(2);
    expect(active.initiative.modifier).toBe(2);
    expect(skill(active, "athletics").modifier).toBe(6);
    expect(active.deathSaves.parts).toEqual([
      { label: "Stone of Good Luck (Luckstone)", value: 1 },
    ]);
    expect(stone({ equipped: true }).savingThrows.str.modifier).toBe(5);
    expect(stone({ attuned: true }).savingThrows.str.modifier).toBe(5);
    expect(stone({}).deathSaves).toMatchObject({ modifier: 0, parts: [] });
  });

  it("applies Boots of Striding and Springing to the Speed of a character in heavy armor without the Strength", () => {
    const sheet = variant(fighter, {
      abilities: { ...fighter.abilities, str: 8 },
      inventory: [
        item("boots-of-striding-and-springing", { equipped: true, attuned: true }),
        item("chain-mail", { equipped: true }),
      ],
    });
    expect(sheet.speed.walk).toBe(30);
    expect(variant(fighter, { abilities: { ...fighter.abilities, str: 8 } }).speed.walk).toBe(20);
  });

  it("tracks the charges of an attuned item whether or not it is equipped, and of an item that needs no attunement", () => {
    const sheet = variant(wizard3, {
      featureUses: { "item:wand": 3 },
      inventory: [
        item("wand", { srd: "wand-of-wonder", name: "Wand", attuned: true }),
        item("sending-stones"),
        item("wand-2", { srd: "wand-of-wonder", name: "Unattuned Wand" }),
      ],
    });
    expect(sheet.featureUses).toContainEqual(
      expect.objectContaining({ id: "item:wand", max: 7, used: 3, remaining: 4, recovery: "dawn" }),
    );
    expect(sheet.featureUses).toContainEqual(
      expect.objectContaining({ id: "item:sending-stones", max: 1 }),
    );
    expect(sheet.featureUses.some((use) => use.id === "item:wand-2")).toBe(false);
  });

  it("treats pack items without SRD mechanics as plain inventory", () => {
    const sheet = variant(fighter, {
      inventory: [item("lucky-coin", { name: "Lucky Coin" }), item("rope")],
    });
    expect(sheet.armorClass.total).toBe(11);
  });

  it("ignores a shield without training", () => {
    expect(
      variant(rogue3, { inventory: [item("shield", { equipped: true })] }).armorClass.total,
    ).toBe(13);
  });
});

describe("errors", () => {
  const stored = (patch: Partial<CharacterSheet>): CharacterSheet => ({ ...fighter, ...patch });

  it.each([
    ["class", stored({ class: "bard" }), "unknown_id", "Unknown class 'bard'"],
    ["species", stored({ species: { id: "ent" } }), "unknown_id", "Unknown species 'ent'"],
    [
      "background",
      stored({ background: { ...fighter.background, id: "pirate" } }),
      "unknown_id",
      "Unknown background 'pirate'",
    ],
    [
      "subclass",
      stored({ level: 3, subclass: "thief" }),
      "unknown_id",
      "Unknown Fighter subclass 'thief'",
    ],
    [
      "SRD item",
      stored({ inventory: [item("x", { srd: "excalibur" })] }),
      "unknown_id",
      "Unknown SRD item 'excalibur'",
    ],
    [
      "spell",
      { ...wizard3, spells: { ...wizard3.spells, cantrips: ["zap"] } },
      "unknown_id",
      "Unknown spell 'zap'",
    ],
    [
      "weapon mastery",
      stored({ weaponMasteries: ["greatsword", "flail", "lightsaber"] }),
      "invalid_choice",
      "weaponMasteries: lightsaber not a weapon Fighter is proficient with",
    ],
    [
      "feature use",
      stored({ featureUses: { nothing: 1 } }),
      "unknown_id",
      "Unknown feature use 'nothing'",
    ],
    [
      "item use of an unattuned item",
      {
        ...wizard,
        inventory: [item("wand", { srd: "wand-of-wonder" })],
        featureUses: { "item:wand": 1 },
      },
      "unknown_id",
      "Unknown feature use 'item:wand'",
    ],
    [
      "fighting style",
      stored({ featureChoices: { "fighting-style": ["alert"] } }),
      "invalid_choice",
      "featureChoices.fighting-style: Alert is not a fighting style.",
    ],
    [
      "style id",
      stored({ featureChoices: { "fighting-style": ["boxing"] } }),
      "invalid_choice",
      "featureChoices.fighting-style: Unknown Fighting Style 'boxing'. Valid ids: archery, defense, great-weapon-fighting, two-weapon-fighting.",
    ],
    [
      "choice key",
      stored({ featureChoices: { "fighting-style": ["defense"], "action-surge": ["x"] } }),
      "invalid_choice",
      "featureChoices.action-surge: no choice to make by level 1; choices by level 1: fighting-style. Remove it.",
    ],
    [
      "divine order",
      { ...cleric3, featureChoices: { "divine-order": ["bard"] } },
      "invalid_choice",
      "featureChoices.divine-order: Unknown Divine Order option 'bard'. Valid ids: protector, thaumaturge.",
    ],
    [
      "expertise skill",
      { ...rogue3, featureChoices: { expertise: ["stealth", "underwater"] } },
      "invalid_choice",
      "featureChoices.expertise: Unknown skill 'underwater'.",
    ],
    [
      "expertise proficiency",
      { ...rogue3, featureChoices: { expertise: ["stealth", "arcana"] } },
      "invalid_choice",
      "featureChoices.expertise: Expertise needs proficiency: arcana is not a proficient skill.",
    ],
    [
      "scholar list",
      { ...wizard3, featureChoices: { ...wizard3.featureChoices, scholar: ["stealth"] } },
      "invalid_choice",
      "featureChoices.scholar: Expertise must be one of arcana, history, investigation, medicine, nature, religion, got stealth.",
    ],
    [
      "missing pick",
      { ...wizard3, featureChoices: { scholar: ["arcana"] } },
      "invalid_choice",
      "featureChoices.evocation-savant: Evocation Savant needs exactly 2 picks",
    ],
    [
      "evocation school",
      {
        ...wizard3,
        featureChoices: { ...wizard3.featureChoices, "evocation-savant": ["sleep", "shatter"] },
      },
      "invalid_choice",
      "featureChoices.evocation-savant: sleep must be a wizard spell of the evocation school and level 1-2.",
    ],
    [
      "evocation list",
      {
        ...wizard3,
        featureChoices: {
          ...wizard3.featureChoices,
          "evocation-savant": ["sacred-flame", "shatter"],
        },
      },
      "invalid_choice",
      "featureChoices.evocation-savant: sacred-flame must be a wizard spell of the evocation school and level 1-2.",
    ],
    [
      "evocation id",
      {
        ...wizard3,
        featureChoices: { ...wizard3.featureChoices, "evocation-savant": ["boom", "shatter"] },
      },
      "invalid_choice",
      "featureChoices.evocation-savant: boom must be a wizard spell",
    ],
    [
      "lineage missing",
      { ...rogue3, species: { id: "elf", spellcastingAbility: "wis" } },
      "invalid_choice",
      "Elf needs a lineage",
    ],
    [
      "lineage unknown",
      { ...rogue3, species: { id: "elf", lineage: "dark", spellcastingAbility: "wis" } },
      "invalid_choice",
      "lineage 'dark'",
    ],
    [
      "lineage ability",
      { ...rogue3, species: { id: "elf", lineage: "drow" } },
      "invalid_choice",
      "spellcastingAbility",
    ],
    [
      "lineage on species without",
      stored({ species: { id: "dwarf", lineage: "x" } }),
      "invalid_choice",
      "no lineage options",
    ],
    [
      "lineage cantrip",
      { ...rogue3, species: { ...rogue3.species, lineageCantrip: "fire-bolt" } },
      "invalid_choice",
      "can't be replaced",
    ],
    [
      "lineage cantrip id",
      {
        ...rogue3,
        species: {
          id: "elf",
          lineage: "high-elf",
          spellcastingAbility: "int",
          lineageCantrip: "zap",
        },
      },
      "invalid_choice",
      "zap is not a wizard cantrip.",
    ],
    [
      "lineage cantrip list",
      {
        ...rogue3,
        species: {
          id: "elf",
          lineage: "high-elf",
          spellcastingAbility: "int",
          lineageCantrip: "cure-wounds",
        },
      },
      "invalid_choice",
      "cure-wounds is not a wizard cantrip.",
    ],
    [
      "size",
      { ...cleric3, species: { ...cleric3.species, size: undefined } },
      "invalid_choice",
      "can be small or medium",
    ],
    [
      "size invalid",
      stored({ species: { id: "dwarf", size: "small" } }),
      "invalid_choice",
      "can't be small",
    ],
    [
      "species skill",
      stored({ species: { id: "dwarf", skill: "stealth" } }),
      "invalid_choice",
      "species.skill: Dwarf has no skill choice; remove species.skill.",
    ],
    [
      "species skill list",
      { ...rogue3, species: { ...rogue3.species, skill: "stealth" } },
      "invalid_choice",
      "species.skill: Keen Senses skill must be one of insight, perception, survival.",
    ],
    [
      "species skill missing",
      { ...rogue3, species: { ...rogue3.species, skill: undefined } },
      "invalid_choice",
      "species.skill: Keen Senses needs a skill from insight, perception, survival.",
    ],
    [
      "species feat",
      stored({ species: { id: "dwarf", feat: pick("alert") } }),
      "invalid_choice",
      "species.feat: Dwarf has no origin feat choice; remove species.feat.",
    ],
    [
      "species feat id",
      {
        ...cleric3,
        species: { id: "human", size: "small", skill: "perception", feat: pick("nope") },
      },
      "invalid_choice",
      "species.feat: Unknown feat 'nope'.",
    ],
    [
      "species feat category",
      {
        ...cleric3,
        species: { id: "human", size: "small", skill: "perception", feat: pick("archery") },
      },
      "invalid_choice",
      "species.feat: Archery is not an origin feat.",
    ],
    [
      "gaming set",
      stored({ background: { ...fighter.background, tool: undefined } }),
      "invalid_choice",
      "background.tool: Soldier needs a gaming-set id: one of",
    ],
    [
      "gaming set of another group",
      stored({ background: { ...fighter.background, tool: "thieves-tools" } }),
      "invalid_choice",
      "background.tool: Soldier needs a gaming-set id: one of",
    ],
    [
      "magic initiate ability",
      {
        ...cleric3,
        background: {
          ...cleric3.background,
          feat: { ...cleric3.background.feat, spellcastingAbility: undefined },
        },
      },
      "invalid_choice",
      "background.feat.spellcastingAbility: Magic Initiate needs int, wis or cha.",
    ],
    [
      "magic initiate list",
      {
        ...cleric3,
        species: {
          id: "human",
          size: "small",
          skill: "perception",
          feat: pick("magic-initiate", { spellcastingAbility: "int" }),
        },
      },
      "invalid_choice",
      "species.feat.spellList: Magic Initiate needs a spell list: cleric, druid, wizard.",
    ],
    [
      "magic initiate spell id",
      {
        ...cleric3,
        background: {
          ...cleric3.background,
          feat: { ...cleric3.background.feat, spells: ["zap"] },
        },
      },
      "invalid_choice",
      "background.feat.spells: zap not on the cleric level 1 spell list.",
    ],
    [
      "magic initiate spell list",
      {
        ...cleric3,
        background: {
          ...cleric3.background,
          feat: { ...cleric3.background.feat, spells: ["sleep"] },
        },
      },
      "invalid_choice",
      "background.feat.spells: sleep not on the cleric level 1 spell list.",
    ],
    [
      "skilled tool",
      {
        ...cleric3,
        species: {
          ...cleric3.species,
          feat: pick("skilled", { skills: ["athletics", "history"], tools: ["greatsword"] }),
        },
      },
      "invalid_choice",
      "species.feat.tools: Unknown Skilled tool 'greatsword'.",
    ],
    [
      "skilled duplicates",
      {
        ...cleric3,
        species: {
          ...cleric3.species,
          feat: pick("skilled", { skills: ["athletics", "athletics", "history"] }),
        },
      },
      "invalid_choice",
      "species.feat.skills: athletics picked more than once; every pick must be different.",
    ],
    [
      "two armors",
      stored({
        inventory: [
          item("chain-mail", { equipped: true }),
          item("leather-armor", { equipped: true }),
        ],
      }),
      "invalid_choice",
      "Only one suit of armor can be equipped at a time.",
    ],
    [
      "two shields",
      stored({
        inventory: [
          item("shield", { equipped: true }),
          item("shield-2", { srd: "shield", equipped: true }),
        ],
      }),
      "invalid_choice",
      "Only one shield can be equipped at a time.",
    ],
    [
      "attunement",
      stored({
        inventory: ["a", "b", "c", "d"].map((id) =>
          item(`stone-${id}`, { srd: "stone-of-good-luck", attuned: true }),
        ),
      }),
      "invalid_choice",
      "A character can be attuned to at most 3 items.",
    ],
    [
      "duplicate id",
      stored({ inventory: [item("rope"), item("rope")] }),
      "invalid_choice",
      "Inventory has two entries with id 'rope'",
    ],
    [
      "fighter spells",
      stored({ spells: { cantrips: ["light"], prepared: [], spellbook: [] } }),
      "invalid_choice",
      "spells: Fighter doesn't cast spells; leave spells empty.",
    ],
    [
      "too many masteries",
      stored({ weaponMasteries: ["greatsword", "flail", "javelin", "spear"] }),
      "invalid_choice",
      "weaponMasteries: Fighter masters exactly 3 kinds of weapon, got 4.",
    ],
  ] as [string, CharacterSheet, string, string][])("%s", (_name, sheet, code, message) => {
    const text = deriveFailure(sheet);
    expect(text.startsWith(`${code}: `)).toBe(true);
    expect(text).toContain(message);
  });

  it("truncates long id lists", () => {
    expect(deriveFailure(stored({ inventory: [item("x", { srd: "nothing" })] }))).toContain(
      ", ...",
    );
  });

  it("reports every problem on its own line", () => {
    const lines = deriveFailure(stored({ featureChoices: {}, weaponMasteries: [] })).split("\n");
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatch(
      /^invalid_choice: featureChoices\.fighting-style: Fighting Style needs exactly 1 pick/,
    );
    expect(lines[1]).toMatch(/^weaponMasteries: Fighter masters exactly 3 kinds of weapon, got 0/);
  });
});
