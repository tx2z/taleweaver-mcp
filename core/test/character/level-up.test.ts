import { describe, expect, it } from "vitest";
import {
  cleric,
  derived,
  fighter,
  fighter3,
  levelUp,
  rejection,
  rogue,
  run,
  withHp,
  wizard,
} from "./support.js";

const toLevel2 = [{ type: "xp", amount: 300 }];
const toLevel3 = [{ type: "xp", amount: 600 }];

describe("level_up: Fighter", () => {
  it("levels to 2 and then to 3 with the Champion subclass", () => {
    const two = run(withHp(fighter, { current: 10 }), [...toLevel2, { type: "level_up" }]);
    expect(two.sheet).toMatchObject({ level: 2, hp: { current: 19 } });
    expect(two.applied[1]?.text).toBe("Brunhild: level 2 Fighter: Hit Point maximum +9 (now 22)");
    expect(derived(two.sheet).featureUses.find((use) => use.id === "action-surge")).toMatchObject({
      max: 1,
      remaining: 1,
    });
    const three = run(two.sheet, [...toLevel3, { type: "level_up", subclass: "champion" }]);
    expect(three.sheet).toMatchObject({ level: 3, subclass: "champion" });
    expect(derived(three.sheet).hitPoints.max).toBe(10 + 2 * 6 + 3 * 2 + 3);
    expect(three.applied[1]?.text).toContain("(Champion)");
  });

  it("explains what is missing", () => {
    expect(rejection(fighter, [{ type: "level_up" }])).toContain(
      "Level 2 needs 300 XP; Brunhild has 0",
    );
    const two = run(fighter, [...toLevel2, { type: "level_up" }]).sheet;
    expect(rejection({ ...two, xp: 900 }, [{ type: "level_up" }])).toContain(
      "subclass: level 3 needs a Fighter subclass: champion",
    );
    expect(
      rejection({ ...two, xp: 900 }, [{ type: "level_up", subclass: "battle-master" }]),
    ).toContain("needs a Fighter subclass");
    expect(
      rejection({ ...fighter, xp: 300 }, [{ type: "level_up", subclass: "champion" }]),
    ).toContain("chooses a subclass at level 3; remove it");
    expect(
      rejection({ ...fighter, xp: 300 }, [
        { type: "level_up", featureChoices: { "fighting-style": ["archery"] } },
      ]),
    ).toContain("featureChoices.fighting-style: no choice to make at level 2");
    expect(
      rejection(withHp({ ...fighter, xp: 300 }, { current: 0 }), [{ type: "level_up" }]),
    ).toContain("heal the character before leveling up");
  });

  it("stops at level 3", () => {
    expect(rejection({ ...fighter3, xp: 5000 }, [{ type: "level_up" }])).toContain(
      "highest level this rules set covers (level 3)",
    );
  });
});

describe("level_up: Rogue", () => {
  it("levels to 3 as a Thief", () => {
    const two = run(rogue, [...toLevel2, { type: "level_up" }]);
    expect(derived(two.sheet).hitPoints.max).toBe(17);
    expect(two.sheet.hp.current).toBe(17);
    const three = run(two.sheet, [...toLevel3, { type: "level_up", subclass: "thief" }]);
    expect(derived(three.sheet).hitPoints.max).toBe(24);
    expect(three.sheet.subclass).toBe("thief");
    expect(derived(three.sheet).speed).toEqual({ walk: 35, climb: 35 });
  });
});

describe("level_up: Wizard", () => {
  const level2Spells = {
    prepared: [...wizard.spells.prepared, "thunderwave"],
    spellbook: [...wizard.spells.spellbook, "alarm", "grease"],
  };
  const wizardLevel2 = { featureChoices: { scholar: ["arcana"] }, spells: level2Spells };

  it("levels to 2 with Scholar, a sixth spell and two more spellbook spells", () => {
    const { sheet } = run(wizard, [
      ...toLevel2,
      { type: "level_up", featureChoices: { scholar: ["arcana"] }, spells: level2Spells },
    ]);
    expect(sheet.level).toBe(2);
    expect(derived(sheet).skills.find((skill) => skill.id === "arcana")?.proficiency).toBe(
      "expertise",
    );
    expect(sheet.spells.spellbook).toHaveLength(8);
  });

  it("levels to 3 as an Evoker with two extra spellbook spells and level 2 spells", () => {
    const two = run(wizard, [
      ...toLevel2,
      { type: "level_up", featureChoices: { scholar: ["arcana"] }, spells: level2Spells },
    ]).sheet;
    const { sheet } = run(two, [
      ...toLevel3,
      {
        type: "level_up",
        subclass: "evoker",
        featureChoices: { "evocation-savant": ["scorching-ray", "shatter"] },
        spells: {
          prepared: [...level2Spells.prepared, "scorching-ray"],
          spellbook: [...level2Spells.spellbook, "misty-step", "mirror-image"],
        },
      },
    ]);
    const sheetDerived = derived(sheet);
    expect(sheetDerived.spellcasting?.slots.map((slot) => slot.max)).toEqual([4, 2]);
    expect(sheetDerived.spellcasting?.spellbook).toHaveLength(12);
    expect(sheetDerived.spellcasting?.preparedLimit).toBe(6);
  });

  it("tells the caller which lists to send", () => {
    const missing = rejection({ ...wizard, xp: 300 }, [
      { type: "level_up", featureChoices: { scholar: ["arcana"] } },
    ]);
    expect(missing).toContain(
      "spells.prepared: Wizard prepares exactly 5 level 1+ spells at level 2, got 4; send the full list",
    );
    expect(missing).toContain(
      "spells.spellbook: the spellbook gains exactly 2 level 1 spells at level 2, got 0.",
    );
    expect(
      rejection({ ...wizard, xp: 300 }, [{ type: "level_up", spells: level2Spells }]),
    ).toContain("featureChoices.scholar: Scholar needs exactly 1 pick");
    expect(
      rejection({ ...wizard, xp: 300 }, [
        { type: "level_up", featureChoices: { scholar: ["stealth"] }, spells: level2Spells },
      ]),
    ).toContain(
      "featureChoices.scholar: Expertise must be one of arcana, history, investigation, medicine, nature, religion",
    );
  });

  it("adds exactly the free spells at each level and never removes one", () => {
    const choices = { featureChoices: { scholar: ["arcana"] } };
    const book = wizard.spells.spellbook;
    const levelTwo = (spellbook: string[]) =>
      rejection({ ...wizard, xp: 300 }, [
        { type: "level_up", ...choices, spells: { prepared: level2Spells.prepared, spellbook } },
      ]);
    expect(levelTwo([...book, "alarm"])).toContain(
      "gains exactly 2 level 1 spells at level 2, got 1",
    );
    expect(levelTwo([...book, "alarm", "grease", "jump"])).toContain(
      "gains exactly 2 level 1 spells at level 2, got 3",
    );
    expect(levelTwo([...book.slice(1), "alarm", "grease"])).toContain(
      "spells only enter the spellbook; magic-missile can't be removed",
    );
  });

  it("counts the free spells added at level 3 even when the spellbook already grew", () => {
    const copied = run(wizard, [
      { type: "set_spells", spellbook: [...wizard.spells.spellbook, "jump"] },
    ]).sheet;
    const two = levelUp(copied, {
      featureChoices: { scholar: ["arcana"] },
      spells: {
        prepared: level2Spells.prepared,
        spellbook: [...copied.spells.spellbook, "alarm", "grease"],
      },
    });
    expect(two.spells.spellbook).toHaveLength(9);
    const three = {
      subclass: "evoker",
      featureChoices: { "evocation-savant": ["scorching-ray", "shatter"] },
    };
    const prepared = [...level2Spells.prepared, "scorching-ray"];
    expect(
      rejection({ ...two, xp: 900 }, [
        {
          type: "level_up",
          ...three,
          spells: { prepared, spellbook: [...two.spells.spellbook, "misty-step"] },
        },
      ]),
    ).toContain("the spellbook gains exactly 2 level 1-2 spells at level 3, got 1");
    const ok = run(two, [
      { type: "xp", amount: 900 - two.xp },
      {
        type: "level_up",
        ...three,
        spells: { prepared, spellbook: [...two.spells.spellbook, "misty-step", "mirror-image"] },
      },
    ]);
    expect(ok.sheet.spells.spellbook).toHaveLength(11);
  });

  it("accepts only Wizard Evocation spells of level 2 or lower for Evocation Savant", () => {
    const two = levelUp(wizard, wizardLevel2);
    const savant = (picks: string[]) =>
      rejection({ ...two, xp: 900 }, [
        {
          type: "level_up",
          subclass: "evoker",
          featureChoices: { "evocation-savant": picks },
          spells: {
            prepared: [...level2Spells.prepared, "scorching-ray"],
            spellbook: [...level2Spells.spellbook, "misty-step", "mirror-image"],
          },
        },
      ]);
    const wrong =
      "featureChoices.evocation-savant: sacred-flame must be a wizard spell of the evocation school and level 1-2.";
    expect(savant(["scorching-ray", "sacred-flame"])).toContain(wrong);
    expect(savant(["scorching-ray", "bless"])).toContain(
      "bless must be a wizard spell of the evocation school",
    );
    expect(savant(["scorching-ray", "sleep"])).toContain(
      "sleep must be a wizard spell of the evocation school",
    );
    expect(savant(["scorching-ray", "fireball"])).toContain("fireball must be a wizard spell");
    expect(savant(["scorching-ray", "scorching-ray"])).toContain(
      "scorching-ray picked more than once",
    );
    expect(savant(["scorching-ray"])).toContain("Evocation Savant needs exactly 2 picks");
  });
});

describe("level_up: Cleric", () => {
  it("levels to 3 in the Life Domain with level 2 spells", () => {
    const two = run(cleric, [
      ...toLevel2,
      { type: "level_up", spells: { prepared: [...cleric.spells.prepared, "bane"] } },
    ]);
    expect(two.sheet.level).toBe(2);
    const three = run(two.sheet, [
      ...toLevel3,
      {
        type: "level_up",
        subclass: "life-domain",
        spells: { prepared: [...two.sheet.spells.prepared, "hold-person"] },
      },
    ]);
    const derivedThree = derived(three.sheet);
    expect(
      derivedThree.spells
        .filter((spell) => spell.alwaysPrepared && spell.origin === "Cleric")
        .map((spell) => spell.id),
    ).toEqual(["aid", "bless", "cure-wounds", "lesser-restoration"]);
    expect(derivedThree.spellcasting?.slots.map((slot) => slot.max)).toEqual([4, 2]);
    expect(
      rejection({ ...two.sheet, xp: 900 }, [{ type: "level_up", subclass: "life-domain" }]),
    ).toContain("prepares exactly 6 level 1+ spells at level 3, got 5");
  });

  it("rejects preparing a spell the Life Domain always prepares", () => {
    const two = levelUp(cleric, { spells: { prepared: [...cleric.spells.prepared, "bane"] } });
    expect(
      rejection({ ...two, xp: 900 }, [
        {
          type: "level_up",
          subclass: "life-domain",
          spells: { prepared: [...two.spells.prepared, "bless"] },
        },
      ]),
    ).toContain("spells.prepared: bless already always prepared by the subclass");
  });

  it("rejects cantrip lists that no longer match", () => {
    expect(
      rejection({ ...cleric, xp: 300 }, [
        {
          type: "level_up",
          spells: { cantrips: ["light"], prepared: [...cleric.spells.prepared, "bane"] },
        },
      ]),
    ).toContain("knows exactly 3 cantrips, got 1");
  });
});
