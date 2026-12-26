import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  abilityScoreGeneration,
  abilityScoreGenerationSchema,
  armor,
  armorSchema,
  backgroundAbilityIncrease,
  backgroundAbilityIncreaseSchema,
  backgroundSchema,
  backgrounds,
  classSchema,
  classes,
  conditionSchema,
  conditions,
  effectSchema,
  equipmentGear,
  featSchema,
  feats,
  gearSchema,
  idSchema,
  levelXpThresholdSchema,
  levelXpThresholds,
  magicItemSchema,
  magicItems,
  skillSchema,
  skills,
  speciesSchema,
  species,
  spellListSchema,
  spellLists,
  spellSchema,
  spells,
  weaponSchema,
  weapons,
  type Effect,
} from "../../src/srd/index.js";

function expectUniqueIds(items: readonly { id: string }[]): void {
  const ids = items.map((item) => item.id);
  expect(new Set(ids).size).toBe(ids.length);
  for (const id of ids) {
    expect(idSchema.safeParse(id).success, id).toBe(true);
  }
}

function find<T extends { id: string }>(items: readonly T[], id: string): T {
  const found = items.find((item) => item.id === id);
  if (found === undefined) {
    throw new Error(`missing id ${id}`);
  }
  return found;
}

const equipmentIds = new Set([...weapons, ...armor, ...equipmentGear].map((item) => item.id));
const spellIds = new Set(spells.map((spell) => spell.id));
const featIds = new Set(feats.map((feat) => feat.id));
const toolIds = new Set(
  equipmentGear.filter((item) => item.category === "tool").map((item) => item.id),
);

describe("schemas validate the constants", () => {
  it.each([
    ["skills", z.array(skillSchema), skills],
    ["conditions", z.array(conditionSchema), conditions],
    ["levelXpThresholds", z.array(levelXpThresholdSchema), levelXpThresholds],
    ["abilityScoreGeneration", abilityScoreGenerationSchema, abilityScoreGeneration],
    ["backgroundAbilityIncrease", backgroundAbilityIncreaseSchema, backgroundAbilityIncrease],
    ["weapons", z.array(weaponSchema), weapons],
    ["armor", z.array(armorSchema), armor],
    ["gear", z.array(gearSchema), equipmentGear],
    ["spells", z.array(spellSchema), spells],
    ["spellLists", z.array(spellListSchema), spellLists],
    ["feats", z.array(featSchema), feats],
    ["classes", z.array(classSchema), classes],
    ["species", z.array(speciesSchema), species],
    ["backgrounds", z.array(backgroundSchema), backgrounds],
    ["magicItems", z.array(magicItemSchema), magicItems],
  ])("%s", (_name, schema, value) => {
    expect(schema.safeParse(value).error).toBeUndefined();
  });

  it("rejects malformed ids and effects", () => {
    expect(idSchema.safeParse("Not Kebab").success).toBe(false);
    expect(effectSchema.safeParse({ type: "bonus", to: "nothing", amount: 1 }).success).toBe(false);
  });
});

describe("ids are unique and kebab-case", () => {
  it.each([
    ["skills", skills],
    ["conditions", conditions],
    ["weapons", weapons],
    ["armor", armor],
    ["gear", equipmentGear],
    ["spells", spells],
    ["spellLists", spellLists],
    ["feats", feats],
    ["classes", classes],
    ["species", species],
    ["backgrounds", backgrounds],
    ["magicItems", magicItems],
  ])("%s", (_name, items) => {
    expectUniqueIds(items);
  });

  it("keeps ids unique across weapons, armor and gear", () => {
    expect(equipmentIds.size).toBe(weapons.length + armor.length + equipmentGear.length);
  });
});

describe("referential integrity", () => {
  it("spell lists only reference known spells of the matching level", () => {
    for (const list of spellLists) {
      for (const [level, ids] of Object.entries(list.spells)) {
        for (const id of ids) {
          expect(find(spells, id).level, `${list.id} ${id}`).toBe(Number(level));
        }
      }
    }
  });

  it("every spell is on a list or granted by a species or magic item", () => {
    const listed = new Set(spellLists.flatMap((list) => Object.values(list.spells).flat()));
    const granted = new Set(
      species.flatMap((entry) =>
        (entry.lineage?.options ?? []).flatMap((option) => [
          ...(option.cantrips ?? []),
          ...(option.spells ?? []).map((spell) => spell.spell),
        ]),
      ),
    );
    for (const item of magicItems) {
      for (const effect of item.effects) {
        if (effect.type === "grants-spell") {
          granted.add(effect.spell);
        }
      }
    }
    for (const spell of spells) {
      expect(listed.has(spell.id) || granted.has(spell.id), spell.id).toBe(true);
    }
  });

  it("species reference known spells", () => {
    for (const entry of species) {
      for (const trait of entry.traits) {
        for (const id of trait.cantrips ?? []) {
          expect(spellIds.has(id), id).toBe(true);
        }
      }
      expect(
        entry.lineage === undefined ||
          entry.traits.some((trait) => trait.id === entry.lineage?.traitId),
      ).toBe(true);
      for (const option of entry.lineage?.options ?? []) {
        for (const id of [
          ...(option.cantrips ?? []),
          ...(option.spells ?? []).map((spell) => spell.spell),
        ]) {
          expect(spellIds.has(id), id).toBe(true);
        }
      }
    }
  });

  it("starting equipment, pack contents and tools reference known items", () => {
    for (const entry of [...classes, ...backgrounds]) {
      for (const stack of entry.startingEquipment.items) {
        expect(equipmentIds.has(stack.item), `${entry.id} ${stack.item}`).toBe(true);
      }
    }
    for (const entry of equipmentGear) {
      for (const content of entry.contents ?? []) {
        expect(equipmentIds.has(content.item), `${entry.id} ${content.item}`).toBe(true);
      }
    }
    for (const entry of classes) {
      for (const tool of entry.toolProficiencies) {
        expect(toolIds.has(tool), tool).toBe(true);
      }
    }
    for (const entry of backgrounds) {
      if (entry.tool.kind === "fixed") {
        expect(toolIds.has(entry.tool.tool), entry.tool.tool).toBe(true);
      }
    }
  });

  it("backgrounds grant existing origin feats", () => {
    for (const entry of backgrounds) {
      const feat = find(feats, entry.originFeat.feat);
      expect(feat.category).toBe("origin");
      expect(entry.originFeat.spellList === undefined || feat.choice?.kind === "spell-list").toBe(
        true,
      );
    }
    expect(featIds.has("skilled")).toBe(true);
  });

  it("class levels reference the class's own features at their level", () => {
    for (const entry of classes) {
      const level1 = entry.levels.map((row) => row.level);
      expect(level1).toEqual([1, 2, 3]);
      for (const row of entry.levels) {
        for (const id of row.features) {
          expect(find(entry.features, id).level, `${entry.id} ${id}`).toBe(row.level);
        }
      }
      const rowFeatures = entry.levels.flatMap((row) => row.features).sort();
      expect(rowFeatures).toEqual(entry.features.map((feature) => feature.id).sort());
    }
  });

  it("subclasses and class spell choices reference known ids", () => {
    const cleric = find(classes, "cleric");
    const clericSpells = Object.values(find(spellLists, "cleric").spells).flat();
    for (const entry of classes) {
      expect(entry.subclasses.length).toBeGreaterThan(0);
      for (const subclass of entry.subclasses) {
        for (const feature of subclass.features) {
          expect(feature.level).toBe(entry.subclassLevel);
        }
        for (const prepared of subclass.alwaysPreparedSpells ?? []) {
          for (const id of prepared.spells) {
            expect(clericSpells.includes(id), id).toBe(entry.id === "cleric");
          }
        }
      }
    }
    expect(cleric.subclasses[0]?.alwaysPreparedSpells?.[0]?.spells).toHaveLength(4);
  });

  it("class skill options and expertise options are known skills", () => {
    const skillIds = new Set(skills.map((skill) => skill.id));
    for (const entry of classes) {
      for (const id of entry.skillChoices.from) {
        expect(skillIds.has(id)).toBe(true);
      }
      expect(new Set(entry.skillChoices.from).size).toBe(entry.skillChoices.from.length);
    }
    const expertise = classes.flatMap((entry) =>
      entry.features.flatMap((feature) =>
        feature.choice?.kind === "expertise" ? [feature.choice] : [],
      ),
    );
    const limited = expertise.filter((choice) => choice.from !== undefined);
    expect(limited).toHaveLength(1);
    for (const id of limited[0]?.from ?? []) {
      expect(skillIds.has(id), id).toBe(true);
    }
    expect(limited[0]?.from?.length).toBeGreaterThan(0);
  });

  it("Divine Order options carry their effects", () => {
    const order = find(classes, "cleric").features.find((feature) => feature.id === "divine-order");
    expect(order?.choice?.kind).toBe("options");
    const options = order?.choice?.kind === "options" ? order.choice.options : [];
    expect(find(options, "protector").effects).toEqual([
      { type: "weapon-training", training: "martial" },
      { type: "armor-training", training: "heavy" },
    ]);
    expect(find(options, "thaumaturge").effects).toEqual([
      { type: "cantrips-known", amount: 1 },
      { type: "skill-ability-bonus", skills: ["arcana", "religion"], ability: "wis", minimum: 1 },
    ]);
  });

  it("Arcane Recovery restores slots of level 5 or lower and the Wand of Wonder needs a spellcaster", () => {
    const recovery = find(classes, "wizard").features.find(
      (feature) => feature.id === "arcane-recovery",
    );
    expect(recovery?.effects).toEqual([{ type: "slot-recovery", maxSlotLevel: 5 }]);
    expect(find(magicItems, "wand-of-wonder").attunementRestriction).toBe("spellcaster");
    expect(magicItems.filter((item) => item.attunementRestriction !== undefined)).toHaveLength(1);
  });

  it("magic item spell grants reference known spells", () => {
    const grants = magicItems.flatMap((item) =>
      item.effects.filter((effect) => effect.type === "grants-spell"),
    );
    expect(grants.map((effect) => effect.spell).sort()).toEqual([
      "comprehend-languages",
      "sending",
    ]);
    for (const grant of grants) {
      expect(spellIds.has(grant.spell), grant.spell).toBe(true);
    }
    expect(find(spells, "sending")).toMatchObject({ level: 3, school: "divination" });
  });

  it("SRD data corrections", () => {
    expect(find(weapons, "lance").twoHandedUnlessMounted).toBe(true);
    expect(find(spells, "flaming-sphere").school).toBe("evocation");
    expect(find(spells, "detect-thoughts").save).toBe("wis");
    expect(find(spells, "enlarge-reduce").save).toBe("con");
    expect(find(spells, "levitate").save).toBe("con");
    expect(find(classes, "fighter").features.find((f) => f.id === "second-wind")?.effects).toEqual([
      { type: "healing", dice: "1d10", addsClassLevel: true },
    ]);
    expect(find(equipmentGear, "arrows")).toMatchObject({ costCp: 5, weightLb: 0.05 });
    expect(find(equipmentGear, "sling-bullets").costCp).toBeCloseTo(0.2);
    expect(find(equipmentGear, "needles").costCp).toBe(2);
  });
});

describe("SRD spot checks", () => {
  it("skills and conditions", () => {
    expect(skills).toHaveLength(18);
    expect(find(skills, "sleight-of-hand").ability).toBe("dex");
    expect(find(skills, "animal-handling").ability).toBe("wis");
    expect(conditions).toHaveLength(15);
  });

  it("character creation constants", () => {
    expect(levelXpThresholds).toEqual([
      { level: 2, xp: 300 },
      { level: 3, xp: 900 },
    ]);
    expect(abilityScoreGeneration.standardArray).toEqual([15, 14, 13, 12, 10, 8]);
    expect(abilityScoreGeneration.pointBuy.budget).toBe(27);
    expect(abilityScoreGeneration.pointBuy.costs.find((entry) => entry.score === 14)?.cost).toBe(7);
    expect(abilityScoreGeneration.pointBuy.costs.find((entry) => entry.score === 15)?.cost).toBe(9);
    expect(backgroundAbilityIncrease).toEqual({
      distributions: [
        [2, 1],
        [1, 1, 1],
      ],
      maxScore: 20,
    });
  });

  it("weapons", () => {
    const longsword = find(weapons, "longsword");
    expect(longsword).toMatchObject({
      category: "martial",
      damage: { dice: "1d8", type: "slashing" },
      versatileDice: "1d10",
      mastery: "sap",
      weightLb: 3,
      costCp: 1500,
    });
    expect(find(weapons, "shortbow")).toMatchObject({
      range: { normal: 80, long: 320 },
      ammunition: "arrow",
    });
    expect(find(weapons, "dagger")).toMatchObject({
      range: { normal: 20, long: 60 },
      mastery: "nick",
      costCp: 200,
    });
    expect(find(weapons, "greatsword").damage.dice).toBe("2d6");
    expect(weapons.filter((weapon) => weapon.category === "simple")).toHaveLength(14);
    expect(weapons.filter((weapon) => weapon.category === "martial")).toHaveLength(24);
  });

  it("armor", () => {
    expect(find(armor, "chain-mail")).toMatchObject({
      baseAc: 16,
      dex: { kind: "none" },
      strengthRequirement: 13,
      stealthDisadvantage: true,
    });
    expect(find(armor, "chain-shirt")).toMatchObject({
      baseAc: 13,
      dex: { kind: "capped", max: 2 },
    });
    expect(find(armor, "leather-armor")).toMatchObject({ baseAc: 11, dex: { kind: "full" } });
    expect(find(armor, "shield")).toMatchObject({ category: "shield", acBonus: 2 });
  });

  it("classes", () => {
    const fighter = find(classes, "fighter");
    const rogue = find(classes, "rogue");
    const wizard = find(classes, "wizard");
    const cleric = find(classes, "cleric");
    expect(fighter).toMatchObject({
      hitDie: 10,
      hp: { level1: 10, perLevel: 6 },
      primaryAbility: ["str", "dex"],
    });
    expect(rogue).toMatchObject({
      hitDie: 8,
      hp: { level1: 8, perLevel: 5 },
      savingThrows: ["dex", "int"],
    });
    expect(wizard).toMatchObject({
      hitDie: 6,
      hp: { level1: 6, perLevel: 4 },
      savingThrows: ["int", "wis"],
    });
    expect(cleric).toMatchObject({
      hitDie: 8,
      hp: { level1: 8, perLevel: 5 },
      savingThrows: ["wis", "cha"],
    });
    expect(fighter.startingEquipment.gp).toBe(4);
    expect(rogue.skillChoices.count).toBe(4);
    expect(wizard.levels.map((row) => row.spellSlots)).toEqual([[2], [3], [4, 2]]);
    expect(cleric.levels.map((row) => row.spellSlots)).toEqual([[2], [3], [4, 2]]);
    expect(cleric.levels.map((row) => row.preparedSpells)).toEqual([4, 5, 6]);
    expect(wizard.levels.map((row) => row.preparedSpells)).toEqual([4, 5, 6]);
    expect(rogue.levels.map((row) => row.sneakAttackDice)).toEqual(["1d6", "1d6", "2d6"]);
    expect(fighter.levels.map((row) => row.weaponMasteryCount)).toEqual([3, 3, 3]);
    expect(find(fighter.features, "second-wind").uses).toEqual({
      count: 2,
      recovery: "short-rest-one-long-rest-all",
    });
    expect(find(fighter.features, "action-surge").uses).toEqual({
      count: 1,
      recovery: "short-or-long-rest",
    });
    expect(find(cleric.features, "channel-divinity").uses?.count).toBe(2);
    expect(find(wizard.features, "arcane-recovery").uses).toEqual({
      count: 1,
      recovery: "long-rest",
    });
    expect(wizard.spellcasting?.spellbook).toEqual({ startingSpells: 6, spellsPerLevel: 2 });
    expect(find(fighter.subclasses, "champion").features[0]?.effects).toEqual([
      { type: "critical-range", min: 19 },
    ]);
  });

  it("spells and lists", () => {
    expect(find(spells, "magic-missile")).toMatchObject({ level: 1, school: "evocation" });
    expect(find(spells, "fire-bolt")).toMatchObject({
      attack: "ranged",
      effects: [{ dice: "1d10", damageType: "fire" }],
    });
    expect(find(spells, "sacred-flame")).toMatchObject({ save: "dex" });
    expect(find(spells, "cure-wounds").effects).toEqual([
      { kind: "healing", dice: "2d8", addsSpellcastingModifier: true },
    ]);
    const counts = (id: string) =>
      Object.values(find(spellLists, id).spells).map((ids) => ids.length);
    expect(counts("wizard")).toEqual([15, 30, 35]);
    expect(counts("cleric")).toEqual([7, 15, 17]);
    expect(counts("druid")).toEqual([11, 18]);
  });

  it("feats", () => {
    expect(find(feats, "alert").effects).toEqual([
      { type: "bonus", to: "initiative", amount: "proficiency-bonus" },
    ]);
    expect(find(feats, "defense").effects).toEqual([
      { type: "bonus", to: "armor-class-while-armored", amount: 1 },
    ]);
    expect(find(feats, "archery").effects).toEqual([
      { type: "bonus", to: "ranged-attack-rolls", amount: 2 },
    ]);
    expect(find(feats, "magic-initiate").choice).toMatchObject({
      lists: ["cleric", "druid", "wizard"],
      cantrips: 2,
    });
  });

  it("species", () => {
    expect(species.map((entry) => entry.id)).toEqual([
      "dragonborn",
      "dwarf",
      "elf",
      "gnome",
      "goliath",
      "halfling",
      "human",
      "orc",
      "tiefling",
    ]);
    expect(find(species, "goliath").speed).toBe(35);
    expect(find(species, "dwarf").darkvision).toBe(120);
    expect(find(species, "human").sizes).toEqual(["small", "medium"]);
    const wood = find(find(species, "elf").lineage?.options ?? [], "wood-elf");
    expect(wood.effects).toEqual([{ type: "speed-bonus", feet: 5 }]);
    expect(wood.spells?.[0]).toMatchObject({ spell: "longstrider", characterLevel: 3 });
    const infernal = find(find(species, "tiefling").lineage?.options ?? [], "infernal");
    expect(infernal.cantrips).toEqual(["fire-bolt"]);
    expect(find(find(species, "dragonborn").lineage?.options ?? [], "gold-dragon").effects).toEqual(
      [{ type: "resistance", damageType: "fire" }],
    );
    expect(find(species, "dragonborn").darkvision).toBe(60);
    expect(find(species, "orc").darkvision).toBe(120);
    expect(find(classes, "rogue").hp).toEqual({ level1: 8, perLevel: 5 });
    expect(find(species, "dragonborn").lineage?.options).toHaveLength(10);
    expect(find(species, "goliath").lineage?.options).toHaveLength(6);
  });

  it("backgrounds", () => {
    expect(find(backgrounds, "sage")).toMatchObject({
      abilities: ["con", "int", "wis"],
      originFeat: { feat: "magic-initiate", spellList: "wizard" },
      skills: ["arcana", "history"],
    });
    expect(find(backgrounds, "soldier").tool).toEqual({ kind: "choice", group: "gaming-set" });
    expect(find(backgrounds, "criminal").startingEquipment.gp).toBe(16);
  });

  it("magic items", () => {
    const effectsOf = (id: string): Effect[] => find(magicItems, id).effects;
    expect(effectsOf("potion-of-healing")).toEqual([{ type: "healing", dice: "2d4+2" }]);
    expect(effectsOf("potion-of-healing-supreme")).toEqual([{ type: "healing", dice: "10d4+20" }]);
    expect(find(magicItems, "cloak-of-elvenkind")).toMatchObject({
      rarity: "uncommon",
      requiresAttunement: true,
    });
    expect(effectsOf("stone-of-good-luck")).toHaveLength(2);
    expect(effectsOf("wand-of-wonder")).toEqual([
      { type: "charges", max: 7, regain: "1d6+1", recovery: "dawn" },
    ]);
    expect(find(magicItems, "sending-stones").requiresAttunement).toBe(false);
    expect(magicItems).toHaveLength(13);
  });
});
