import { describe, expect, it } from "vitest";
import { changeSchema, isDead, type CharacterSheet } from "../../src/index.js";
import {
  cleric3,
  created,
  fighter,
  fighterCreation,
  rejection,
  run,
  withHp,
  wizard3,
} from "./support.js";

const orc = created({
  ...fighterCreation,
  species: { id: "orc" },
  background: { id: "soldier", tool: "dice-set", abilityIncrease: { str: 2, con: 1 } },
});

describe("damage and heal with dice", () => {
  it("rolls a dice expression with the server dice and shows the breakdown", () => {
    const hit = run(fighter, [{ type: "damage", dice: "2d6+1", damageType: "fire" }], [3, 4]);
    expect(hit.sheet.hp.current).toBe(5);
    expect(hit.applied[0]?.text).toBe("Brunhild: 2d6 (3, 4) + 1 = 8 fire damage: HP 5/13");
    const potion = run(withHp(fighter, { current: 3 }), [{ type: "heal", dice: "2d4+2" }], [2, 3]);
    expect(potion.sheet.hp.current).toBe(10);
    expect(potion.applied[0]?.text).toBe("Brunhild: 2d4 (2, 3) + 2 = 7: healed 7 (HP 10/13)");
  });

  it("doubles the dice on a critical hit, applies resistance to the rolled total and takes physical dice", () => {
    expect(
      run(fighter, [{ type: "damage", dice: "1d6", critical: true }], [2, 3]).sheet.hp.current,
    ).toBe(8);
    const poison = run(fighter, [{ type: "damage", dice: "2d6", damageType: "poison" }], [3, 4]);
    expect(poison.applied[0]?.text).toContain("halved to 3 by resistance");
    expect(run(fighter, [{ type: "damage", dice: "1d8", dieValues: [6] }]).sheet.hp.current).toBe(
      7,
    );
  });

  it("sends exactly one of amount and dice", () => {
    for (const type of ["damage", "heal"]) {
      expect(changeSchema.safeParse({ type, amount: 3, dice: "1d4" }).success).toBe(false);
      expect(changeSchema.safeParse({ type }).success).toBe(false);
      expect(changeSchema.safeParse({ type, dice: "1d4" }).success).toBe(true);
      expect(changeSchema.safeParse({ type, amount: 3 }).success).toBe(true);
    }
    expect(JSON.stringify(changeSchema.safeParse({ type: "heal" }).error?.issues)).toContain(
      "send either amount (a fixed number) or dice",
    );
  });

  it("rejects a bad dice expression without applying anything", () => {
    expect(rejection(fighter, [{ type: "heal", dice: "banana" }])).toContain("Cannot read");
    expect(
      rejection(fighter, [{ type: "damage", dice: "2d6kh1", critical: true }], [3, 4]),
    ).toContain("kh/kl");
  });
});

describe("damage", () => {
  it("lowers Hit Points and describes the result", () => {
    const { sheet, applied } = run(fighter, [
      { type: "damage", amount: 5, damageType: "slashing" },
    ]);
    expect(sheet.hp).toEqual({ current: 8, temp: 0 });
    expect(applied).toEqual([
      { type: "damage", amount: -5, text: "Brunhild: 5 slashing damage: HP 8/13" },
    ]);
  });

  it("halves damage the character resists, rounding down", () => {
    const { sheet, applied } = run(fighter, [{ type: "damage", amount: 5, damageType: "poison" }]);
    expect(sheet.hp.current).toBe(11);
    expect(applied[0]?.text).toContain("halved to 2 by resistance");
    expect(run(fighter, [{ type: "damage", amount: 5, damageType: "fire" }]).sheet.hp.current).toBe(
      8,
    );
  });

  it("is absorbed by temporary HP first", () => {
    const { sheet, applied } = run(withHp(fighter, { temp: 5 }), [{ type: "damage", amount: 7 }]);
    expect(sheet.hp).toEqual({ current: 11, temp: 0 });
    expect(applied[0]?.text).toContain("5 absorbed by temporary HP");
    const partial = run(withHp(fighter, { temp: 5 }), [{ type: "damage", amount: 3 }]);
    expect(partial.sheet.hp).toEqual({ current: 13, temp: 2 });
    expect(partial.applied[0]?.text).toContain("no Hit Points lost");
  });

  it("knocks the character Unconscious at 0 HP", () => {
    const { sheet, applied } = run(fighter, [{ type: "damage", amount: 13 }]);
    expect(sheet.hp.current).toBe(0);
    expect(sheet.conditions).toEqual(["unconscious"]);
    expect(sheet.deathSaves).toEqual({ successes: 0, failures: 0, stable: false });
    expect(applied[0]?.text).toContain("Unconscious, making death saves");
  });

  it("kills instantly when the damage left after reaching 0 equals the maximum", () => {
    const { sheet, applied } = run(withHp(fighter, { current: 6 }), [
      { type: "damage", amount: 19 },
    ]);
    expect(sheet.deathSaves.failures).toBe(3);
    expect(isDead(sheet)).toBe(true);
    expect(applied[0]?.text).toContain("massive damage");
    expect(
      run(withHp(fighter, { current: 6 }), [{ type: "damage", amount: 18 }]).sheet.deathSaves
        .failures,
    ).toBe(0);
  });

  it("counts as a death save failure at 0 HP, two for a critical hit", () => {
    const down = run(fighter, [{ type: "damage", amount: 13 }]).sheet;
    const once = run(down, [{ type: "damage", amount: 2 }]);
    expect(once.sheet.deathSaves.failures).toBe(1);
    expect(once.applied[0]?.text).toContain("death save failure 1/3");
    const critical = run(down, [{ type: "damage", amount: 2, critical: true }]).sheet;
    expect(critical.deathSaves.failures).toBe(2);
    const dead = run(critical, [{ type: "damage", amount: 1 }]);
    expect(isDead(dead.sheet)).toBe(true);
    expect(dead.applied[0]?.text).toContain("dies (3 death save failures)");
  });

  it("kills a dying character when one hit reaches the maximum", () => {
    const down = run(fighter, [{ type: "damage", amount: 13 }]).sheet;
    expect(isDead(run(down, [{ type: "damage", amount: 13 }]).sheet)).toBe(true);
    expect(isDead(run(down, [{ type: "damage", amount: 12 }]).sheet)).toBe(false);
  });

  it("counts only the damage left after temporary HP as a death save failure at 0 HP", () => {
    const down = run(fighter, [{ type: "damage", amount: 13 }]).sheet;
    const soaked = run(withHp(down, { temp: 4 }), [{ type: "damage", amount: 4 }]);
    expect(soaked.sheet.hp).toEqual({ current: 0, temp: 0 });
    expect(soaked.sheet.deathSaves.failures).toBe(0);
    expect(soaked.applied[0]?.text).toContain("no Hit Points lost");
    const spill = run(withHp(down, { temp: 4 }), [{ type: "damage", amount: 5 }]);
    expect(spill.sheet.deathSaves.failures).toBe(1);
    expect(spill.applied[0]?.text).toContain("4 absorbed by temporary HP: death save failure 1/3");
    const critical = run(withHp(down, { temp: 4 }), [
      { type: "damage", amount: 5, critical: true },
    ]);
    expect(critical.sheet.deathSaves.failures).toBe(2);
  });

  it("clamps dice totals at 0 and does not revive on a 0 heal", () => {
    const down = run(fighter, [{ type: "damage", amount: 13 }]).sheet;
    const none = run(down, [{ type: "heal", dice: "1d4-3" }], [1]);
    expect(none.sheet.hp.current).toBe(0);
    expect(none.sheet.conditions).toContain("unconscious");
    const revived = run(down, [{ type: "heal", dice: "1d4" }], [2]);
    expect(revived.sheet.hp.current).toBe(2);
    expect(revived.sheet.conditions).not.toContain("unconscious");
    const harmless = run(fighter, [{ type: "damage", dice: "1d4-3" }], [1]);
    expect(harmless.sheet.hp.current).toBe(fighter.hp.current);
  });

  it("doubles the dice of a critical hit and names dieValues in errors", () => {
    const crit = run(fighter, [{ type: "damage", dice: "1d6", critical: true, dieValues: [3, 4] }]);
    expect(crit.sheet.hp.current).toBe(fighter.hp.current - 7);
    expect(rejection(fighter, [{ type: "damage", dice: "1d6", dieValues: [3, 4] }])).toContain(
      "in dieValues",
    );
    expect(rejection(fighter, [{ type: "heal", dice: "1d4", dieValues: [5] }])).toContain(
      "dieValues",
    );
  });

  it("halves a critical physical-dice roll by resistance", () => {
    const hit = run(fighter, [
      { type: "damage", dice: "1d6", critical: true, damageType: "poison", dieValues: [5, 6] },
    ]);
    expect(hit.sheet.hp.current).toBe(fighter.hp.current - 5);
    expect(hit.applied[0]?.text).toContain(
      "= 11 (critical: dice doubled) poison damage halved to 5 by resistance",
    );
  });

  it("rejects dieValues without dice", () => {
    for (const type of ["damage", "heal"]) {
      expect(
        JSON.stringify(changeSchema.safeParse({ type, amount: 3, dieValues: [2] }).error?.issues),
      ).toContain("dieValues needs dice");
    }
  });

  it("is no damage at 0 HP when resistance halves it to nothing", () => {
    const down = run(fighter, [{ type: "damage", amount: 13 }]).sheet;
    const resisted = run(down, [{ type: "damage", amount: 1, damageType: "poison" }]);
    expect(resisted.sheet.deathSaves.failures).toBe(0);
    expect(resisted.applied[0]?.text).toContain("no Hit Points lost");
  });

  it("ends stability when a stable character is hurt", () => {
    const stable = run(fighter, [{ type: "damage", amount: 13 }, { type: "stabilize" }]).sheet;
    expect(stable.deathSaves).toEqual({ successes: 0, failures: 0, stable: true });
    const hurt = run(stable, [{ type: "damage", amount: 1 }]);
    expect(hurt.sheet.deathSaves).toEqual({ successes: 0, failures: 1, stable: false });
    expect(hurt.applied[0]?.text).toContain("death save failure 1/3, no longer stable");
  });

  it("halves every damage type for a Petrified character", () => {
    const stone = run(fighter, [{ type: "condition_add", id: "petrified" }]).sheet;
    expect(run(stone, [{ type: "damage", amount: 5, damageType: "fire" }]).sheet.hp.current).toBe(
      11,
    );
    expect(run(stone, [{ type: "damage", amount: 5, damageType: "force" }]).sheet.hp.current).toBe(
      11,
    );
  });

  it("lets an Orc drop to 1 HP once with Relentless Endurance", () => {
    const first = run(orc, [{ type: "damage", amount: 20 }]);
    expect(first.sheet.hp.current).toBe(1);
    expect(first.sheet.featureUses).toEqual({ "relentless-endurance": 1 });
    expect(first.applied[0]?.text).toContain("Relentless Endurance leaves Brunhild at 1 HP");
    const second = run(first.sheet, [{ type: "damage", amount: 2 }]);
    expect(second.sheet.hp.current).toBe(0);
    const massive = run(orc, [{ type: "damage", amount: 400 }]);
    expect(isDead(massive.sheet)).toBe(true);
  });
});

/** One valid payload for every change type, so the dead guard is checked against all of them. */
const everyChange: Record<string, unknown> = {
  damage: { type: "damage", amount: 1 },
  heal: { type: "heal", amount: 1 },
  temp_hp: { type: "temp_hp", amount: 1 },
  death_save: { type: "death_save", dieValues: [12] },
  stabilize: { type: "stabilize" },
  condition_add: { type: "condition_add", id: "prone" },
  condition_remove: { type: "condition_remove", id: "prone" },
  exhaustion: { type: "exhaustion", delta: -1 },
  item_add: { type: "item_add", id: "torch" },
  item_remove: { type: "item_remove", id: "torch" },
  equip: { type: "equip", id: "chain-mail" },
  unequip: { type: "unequip", id: "chain-mail" },
  attune: { type: "attune", id: "chain-mail" },
  unattune: { type: "unattune", id: "chain-mail" },
  coins: { type: "coins", gp: 1 },
  xp: { type: "xp", amount: 1 },
  use_feature: { type: "use_feature", key: "second-wind" },
  restore_feature: { type: "restore_feature", key: "second-wind" },
  spend_slot: { type: "spend_slot", level: 1 },
  arcane_recovery: { type: "arcane_recovery", slots: [1] },
  set_spells: { type: "set_spells", prepared: [] },
  set_portrait: { type: "set_portrait", portrait: 3 },
  short_rest: { type: "short_rest", hitDice: 0 },
  long_rest: { type: "long_rest" },
  level_up: { type: "level_up" },
};

describe("dead characters", () => {
  const dead = run(fighter, [{ type: "damage", amount: 99 }]).sheet;
  const exhausted: CharacterSheet = { ...fighter, exhaustion: 6 };

  it("covers every change type", () => {
    expect(Object.keys(everyChange).sort()).toEqual(
      changeSchema.options.map((option) => option.shape.type.value).sort(),
    );
  });

  it.each(Object.entries(everyChange))("rejects %s after massive damage", (_type, change) => {
    expect(rejection(dead, [change])).toContain("Brunhild is dead; no change can be applied");
  });

  it.each(Object.entries(everyChange))("rejects %s at Exhaustion 6", (_type, change) => {
    expect(rejection(exhausted, [change])).toContain("Brunhild is dead; no change can be applied");
  });

  it("rejects lowering Exhaustion from 6 and names the failing change", () => {
    expect(rejection(exhausted, [{ type: "exhaustion", delta: -1 }])).toBe(
      "change_rejected: Change 1 (exhaustion) failed: Brunhild is dead; no change can be applied. Reviving a character isn't supported yet. Nothing was applied.",
    );
  });

  it("rejects a change that comes after the death in the same list", () => {
    expect(
      rejection(fighter, [
        { type: "damage", amount: 99 },
        { type: "heal", amount: 5 },
      ]),
    ).toContain("Change 2 (heal) failed: Brunhild is dead");
  });

  it("rejects resource changes for casters too", () => {
    const deadWizard = run(wizard3, [{ type: "damage", amount: 99 }]).sheet;
    expect(rejection(deadWizard, [{ type: "spend_slot", level: 1 }])).toContain("is dead");
    expect(rejection(deadWizard, [{ type: "arcane_recovery", slots: [1] }])).toContain("is dead");
    expect(rejection(deadWizard, [{ type: "set_spells", cantrips: [] }])).toContain("is dead");
    const deadCleric = run(cleric3, [{ type: "damage", amount: 99 }]).sheet;
    expect(rejection(deadCleric, [{ type: "level_up" }])).toContain("is dead");
  });
});

describe("heal and temp_hp", () => {
  it("heals up to the maximum", () => {
    const { sheet, applied } = run(withHp(fighter, { current: 4 }), [{ type: "heal", amount: 20 }]);
    expect(sheet.hp.current).toBe(13);
    expect(applied[0]?.text).toContain("healed 9 (HP 13/13)");
  });

  it("brings a dying character back and resets death saves", () => {
    const down = run(fighter, [
      { type: "damage", amount: 13 },
      { type: "damage", amount: 1 },
    ]).sheet;
    expect(down.deathSaves.failures).toBe(1);
    const { sheet, applied } = run(down, [{ type: "heal", amount: 2 }]);
    expect(sheet.hp.current).toBe(2);
    expect(sheet.conditions).toEqual([]);
    expect(sheet.deathSaves).toEqual({ successes: 0, failures: 0, stable: false });
    expect(applied[0]?.text).toContain("no longer Unconscious");
  });

  it("keeps the higher temporary HP without stacking", () => {
    expect(run(fighter, [{ type: "temp_hp", amount: 6 }]).sheet.hp.temp).toBe(6);
    const lower = run(withHp(fighter, { temp: 6 }), [{ type: "temp_hp", amount: 4 }]);
    expect(lower.sheet.hp.temp).toBe(6);
    expect(lower.applied[0]?.text).toContain("don't stack");
    const higher = run(withHp(fighter, { temp: 6 }), [{ type: "temp_hp", amount: 8 }]);
    expect(higher.sheet.hp.temp).toBe(8);
    expect(higher.applied[0]?.text).toBe("Brunhild: 8 temporary HP");
  });
});

describe("death_save", () => {
  const down = run(fighter, [{ type: "damage", amount: 13 }]).sheet;
  const counts = (sheet: CharacterSheet) => [sheet.deathSaves.successes, sheet.deathSaves.failures];

  it("follows the d20 rules", () => {
    expect(counts(run(down, [{ type: "death_save", dieValues: [10] }]).sheet)).toEqual([1, 0]);
    expect(counts(run(down, [{ type: "death_save", dieValues: [9] }]).sheet)).toEqual([0, 1]);
    expect(counts(run(down, [{ type: "death_save", dieValues: [1] }]).sheet)).toEqual([0, 2]);
    const lucky = run(down, [{ type: "death_save", dieValues: [20] }]);
    expect(lucky.sheet.hp.current).toBe(1);
    expect(lucky.sheet.conditions).toEqual([]);
    expect(lucky.sheet.deathSaves).toEqual({ successes: 0, failures: 0, stable: false });
    expect(lucky.applied[0]?.text).toBe(
      "Brunhild: death save d20 (20) = 20 vs DC 10: success; natural 20, regains 1 HP and is no longer Unconscious",
    );
  });

  it("rolls the d20 with the RNG when no value is given", () => {
    const { sheet, applied } = run(down, [{ type: "death_save" }], [14]);
    expect(sheet.deathSaves.successes).toBe(1);
    expect(applied[0]?.text).toBe(
      "Brunhild: death save d20 (14) = 14 vs DC 10: success; 1 successes, 0 failures",
    );
  });

  it("says what a natural 1 costs", () => {
    const { applied } = run(down, [{ type: "death_save", dieValues: [1] }]);
    expect(applied[0]?.text).toBe(
      "Brunhild: death save d20 (1) = 1 vs DC 10: failure (natural 1, two failures); 0 successes, 2 failures",
    );
  });

  it("accepts decided outcomes and dies on the third failure", () => {
    const failed = run(down, [
      { type: "death_save", result: "failure" },
      { type: "death_save", dieValues: [1] },
    ]);
    expect(isDead(failed.sheet)).toBe(true);
    expect(failed.sheet.deathSaves).toEqual({ successes: 0, failures: 3, stable: false });
    expect(failed.applied[0]?.text).toBe("Brunhild: death save: failure; 0 successes, 1 failures");
    expect(failed.applied[1]?.text).toContain("dies (3 failures)");
  });

  it("adds the saving throw bonuses of items to the d20", () => {
    const lucky = run(down, [
      { type: "item_add", id: "stone-of-good-luck" },
      { type: "equip", id: "stone-of-good-luck" },
      { type: "attune", id: "stone-of-good-luck" },
    ]).sheet;
    const { sheet, applied } = run(lucky, [{ type: "death_save", dieValues: [9] }]);
    expect(counts(sheet)).toEqual([1, 0]);
    expect(applied[0]?.text).toContain(
      "d20 (9) + Stone of Good Luck (Luckstone) 1 = 10 vs DC 10: success",
    );
    expect(counts(run(down, [{ type: "death_save", dieValues: [9] }]).sheet)).toEqual([0, 1]);
  });

  it("subtracts the Exhaustion penalty from the d20", () => {
    const tired = run(down, [{ type: "exhaustion", delta: 1 }]).sheet;
    expect(counts(run(tired, [{ type: "death_save", dieValues: [11] }]).sheet)).toEqual([0, 1]);
    const { sheet, applied } = run(tired, [{ type: "death_save", dieValues: [12] }]);
    expect(counts(sheet)).toEqual([1, 0]);
    expect(applied[0]?.text).toContain("d20 (12) - exhaustion 2 = 10 vs DC 10: success");
    expect(counts(run(tired, [{ type: "death_save", dieValues: [20] }]).sheet)).toEqual([0, 0]);
  });

  describe("Halfling Luck", () => {
    const halfling = created({ ...fighterCreation, species: { id: "halfling" } });
    const dying = run(halfling, [{ type: "damage", amount: 12 }]).sheet;

    it("rolls a natural 1 again with the RNG", () => {
      const { sheet, applied } = run(dying, [{ type: "death_save" }], [1, 14]);
      expect(counts(sheet)).toEqual([1, 0]);
      expect(applied[0]?.text).toContain("d20 (14; natural 1 rerolled) = 14 vs DC 10: success");
    });

    it("asks for a new physical die instead of counting a natural 1", () => {
      expect(rejection(dying, [{ type: "death_save", dieValues: [1] }])).toContain(
        "change_rejected: Change 1 (death_save) failed: The d20 shows a natural 1 and this character must roll it again (Halfling Luck)",
      );
      expect(counts(run(dying, [{ type: "death_save", dieValues: [2] }]).sheet)).toEqual([0, 1]);
    });

    it("keeps a second natural 1 from the reroll as two failures", () => {
      expect(counts(run(dying, [{ type: "death_save" }], [1, 1]).sheet)).toEqual([0, 2]);
    });
  });

  it("becomes Stable on the third success: counts reset, still Unconscious and at 0 HP", () => {
    const twice = run(down, [
      { type: "death_save", result: "success" },
      { type: "death_save", result: "success" },
    ]).sheet;
    expect(twice.deathSaves).toEqual({ successes: 2, failures: 0, stable: false });
    const stable = run(twice, [{ type: "death_save", dieValues: [15] }]);
    expect(stable.sheet.deathSaves).toEqual({ successes: 0, failures: 0, stable: true });
    expect(stable.sheet.hp.current).toBe(0);
    expect(stable.sheet.conditions).toEqual(["unconscious"]);
    expect(stable.applied[0]?.text).toContain("Brunhild is stable");
  });

  it("rejects invalid situations", () => {
    expect(rejection(fighter, [{ type: "death_save", dieValues: [10] }])).toContain(
      "only made at 0 HP",
    );
    const stable = run(down, [{ type: "stabilize" }]).sheet;
    expect(rejection(stable, [{ type: "death_save", dieValues: [10] }])).toContain(
      "Brunhild is stable and doesn't make death saves until damaged",
    );
    expect(rejection(down, [{ type: "death_save", dieValues: [10], result: "success" }])).toContain(
      "not both",
    );
    expect(rejection(down, [{ type: "death_save", dieValues: [21] }])).toContain("invalid_input");
    expect(rejection(down, [{ type: "death_save", result: "stable" }])).toContain("invalid_input");
  });
});

describe("stabilize", () => {
  const down = run(fighter, [{ type: "damage", amount: 13 }]).sheet;

  it("makes a dying character Stable without healing it", () => {
    const dying = run(down, [
      { type: "death_save", result: "failure" },
      { type: "death_save", result: "success" },
    ]).sheet;
    const { sheet, applied } = run(dying, [{ type: "stabilize" }]);
    expect(sheet.deathSaves).toEqual({ successes: 0, failures: 0, stable: true });
    expect(sheet.hp.current).toBe(0);
    expect(sheet.conditions).toEqual(["unconscious"]);
    expect(applied[0]?.text).toBe(
      "Brunhild: is stable at 0 HP, still Unconscious until healed or 1d4 hours pass",
    );
  });

  it("ends when the character is healed", () => {
    const stable = run(down, [{ type: "stabilize" }]).sheet;
    const healed = run(stable, [{ type: "heal", amount: 1 }]);
    expect(healed.sheet.hp.current).toBe(1);
    expect(healed.sheet.deathSaves).toEqual({ successes: 0, failures: 0, stable: false });
    expect(healed.sheet.conditions).toEqual([]);
  });

  it("rejects characters that are not dying", () => {
    expect(rejection(fighter, [{ type: "stabilize" }])).toContain(
      "only a character at 0 HP can be stabilized",
    );
    const stable = run(down, [{ type: "stabilize" }]).sheet;
    expect(rejection(stable, [{ type: "stabilize" }])).toContain("Brunhild is already stable");
  });
});

describe("conditions and exhaustion", () => {
  it("adds and removes conditions idempotently", () => {
    const added = run(fighter, [
      { type: "condition_add", id: "poisoned" },
      { type: "condition_add", id: "poisoned" },
    ]);
    expect(added.sheet.conditions).toEqual(["poisoned"]);
    expect(added.applied.map((entry) => entry.text)).toEqual([
      "Brunhild: gained poisoned",
      "Brunhild: Brunhild already has poisoned",
    ]);
    const removed = run(added.sheet, [
      { type: "condition_remove", id: "poisoned" },
      { type: "condition_remove", id: "prone" },
    ]);
    expect(removed.sheet.conditions).toEqual([]);
    expect(removed.applied[1]?.text).toContain("doesn't have prone");
  });

  it("points exhaustion to its own change", () => {
    expect(rejection(fighter, [{ type: "condition_add", id: "exhaustion" }])).toContain(
      "{ type: 'exhaustion', delta }",
    );
  });

  it("moves the Exhaustion level between 0 and 6", () => {
    const two = run(fighter, [{ type: "exhaustion", delta: 2 }]);
    expect(two.sheet.exhaustion).toBe(2);
    expect(two.applied[0]?.text).toBe("Brunhild: Exhaustion 0 -> 2");
    expect(run(two.sheet, [{ type: "exhaustion", delta: -5 }]).sheet.exhaustion).toBe(0);
    const dead = run(two.sheet, [{ type: "exhaustion", delta: 9 }]);
    expect(dead.sheet.exhaustion).toBe(6);
    expect(isDead(dead.sheet)).toBe(true);
    expect(dead.applied[0]?.text).toContain("dies");
    expect(rejection(fighter, [{ type: "exhaustion", delta: 0 }])).toContain("delta must not be 0");
  });
});
