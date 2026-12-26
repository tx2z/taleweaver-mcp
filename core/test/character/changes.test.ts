import { describe, expect, it } from "vitest";
import { applyChanges } from "../../src/index.js";
import { fixedRng } from "../fixed-rng.js";
import {
  cleric,
  cleric3,
  created,
  derived,
  fighter,
  fighter3,
  levelUp,
  rejection,
  rogue,
  run,
  withHp,
  wizard,
  wizard3,
  wizardCreation,
} from "./support.js";

describe("applyChanges: input handling", () => {
  it("lists the valid types for unknown or malformed changes", () => {
    expect(rejection(fighter, [{ type: "teleport" }])).toContain(
      "Change 1: unknown type 'teleport'. Types: damage, heal",
    );
    expect(rejection(fighter, [{ type: "heal", amount: 0 }])).toContain(
      "Change 1: amount: amount must be at least 1",
    );
    expect(rejection(fighter, [])).toContain("non-empty array");
    expect(rejection(fighter, "heal")).toContain("non-empty array");
    expect(
      rejection(fighter, [{ type: "heal", amount: 0 }, { nope: true }, { type: "xp", amount: 1 }]),
    ).toContain("Change 2: ");
  });

  it("rejects a stored sheet that is not valid without blaming the first change", () => {
    const shape = applyChanges({ ...fighter, level: 9 }, [{ type: "xp", amount: 1 }], fixedRng([]));
    expect(!shape.ok && shape.error).toMatchObject({ code: "invalid_input" });
    expect(!shape.ok && shape.error.message).toContain(
      "The stored character sheet is invalid: level:",
    );
    const unknown = applyChanges(
      { ...fighter, class: "bard" },
      [{ type: "xp", amount: 1 }],
      fixedRng([]),
    );
    expect(!unknown.ok && unknown.error).toEqual({
      code: "invalid_input",
      message:
        "The stored character sheet is invalid: Unknown class 'bard'. Valid ids: fighter, rogue, wizard, cleric.",
    });
    const hurtTooMuch = applyChanges(
      withHp(fighter, { current: 99 }),
      [{ type: "xp", amount: 1 }],
      fixedRng([]),
    );
    expect(!hurtTooMuch.ok && hurtTooMuch.error.message).toBe(
      "The stored character sheet is invalid: hp.current 99 is above the Hit Point maximum 13.",
    );
  });

  it("is atomic: a failing change applies nothing and names the change", () => {
    const message = rejection(fighter, [
      { type: "damage", amount: 3 },
      { type: "coins", gp: 5 },
      { type: "item_remove", id: "chain-mail", quantity: 5 },
    ]);
    expect(message).toContain("change_rejected: Change 3 (item_remove) failed:");
    expect(message).toContain(
      "Brunhild has only 1 Chain Mail, can't remove 5. Nothing was applied.",
    );
    expect(fighter.hp.current).toBe(13);
    expect(fighter.coins.gp).toBe(18);
  });

  it("reports a result that is not a valid character", () => {
    const message = rejection(fighter, [
      { type: "item_add", id: "silver-sword", name: "Silver Sword", srd: "no-such-item" },
    ]);
    expect(message).toContain("Change 1 (item_add) failed: the result is not a valid character");
  });

  it("returns one summary per change", () => {
    const { applied } = run(fighter, [
      { type: "damage", amount: 1 },
      { type: "coins", gp: 1 },
    ]);
    expect(applied.map((entry) => entry.type)).toEqual(["damage", "coins"]);
  });
});

describe("inventory", () => {
  it("adds SRD items, merges quantities and adds custom items", () => {
    const { sheet, applied } = run(fighter, [
      { type: "item_add", id: "torch", quantity: 2 },
      { type: "item_add", id: "javelin", quantity: 2 },
      { type: "item_add", id: "moon-key", name: "Moon Key", quantity: 1 },
      { type: "item_add", id: "rusty-sword", name: "Rusty Sword", srd: "longsword" },
    ]);
    expect(sheet.inventory.find((item) => item.id === "torch")?.quantity).toBe(12);
    expect(sheet.inventory.find((item) => item.id === "javelin")?.quantity).toBe(10);
    expect(sheet.inventory.find((item) => item.id === "moon-key")).toEqual({
      id: "moon-key",
      name: "Moon Key",
      quantity: 1,
      equipped: false,
      attuned: false,
    });
    expect(sheet.inventory.find((item) => item.id === "rusty-sword")?.srd).toBe("longsword");
    expect(applied.map((entry) => entry.text)).toContain("Brunhild: added 2 Javelin (now 10)");
  });

  it("asks for a name when the id is not an SRD item", () => {
    expect(rejection(fighter, [{ type: "item_add", id: "moon-key" }])).toContain(
      "send a name for it",
    );
  });

  it("removes items", () => {
    const partial = run(fighter, [{ type: "item_remove", id: "javelin", quantity: 3 }]);
    expect(partial.sheet.inventory.find((item) => item.id === "javelin")?.quantity).toBe(5);
    expect(partial.applied[0]?.text).toContain("(5 left)");
    const all = run(fighter, [{ type: "item_remove", id: "javelin", quantity: 8 }]);
    expect(all.sheet.inventory.some((item) => item.id === "javelin")).toBe(false);
    expect(rejection(fighter, [{ type: "item_remove", id: "lamp", quantity: 1 }])).toContain(
      "has no inventory item 'lamp'. Items: chain-mail",
    );
    expect(rejection({ ...fighter, inventory: [] }, [{ type: "equip", id: "lamp" }])).toContain(
      "Items: none",
    );
  });

  it("equips and unequips, one armor and one shield at a time", () => {
    const swapped = run(fighter, [
      { type: "unequip", id: "chain-mail" },
      { type: "item_add", id: "leather-armor" },
      { type: "equip", id: "leather-armor" },
      { type: "item_add", id: "shield" },
      { type: "equip", id: "shield" },
    ]);
    expect(derived(swapped.sheet).armorClass.total).toBe(11 + 1 + 2 + 1);
    expect(
      rejection(fighter, [
        { type: "item_add", id: "leather-armor" },
        { type: "equip", id: "leather-armor" },
      ]),
    ).toContain(
      "Change 2 (equip) failed: the result is not a valid character: Only one suit of armor can be equipped at a time.",
    );
    expect(
      rejection(fighter, [
        { type: "item_add", id: "shield" },
        { type: "equip", id: "shield" },
        { type: "item_add", id: "bigger-shield", name: "Big Shield", srd: "shield" },
        { type: "equip", id: "bigger-shield" },
      ]),
    ).toContain(
      "Change 4 (equip) failed: the result is not a valid character: Only one shield can be equipped at a time.",
    );
    expect(run(fighter, [{ type: "equip", id: "chain-mail" }]).applied[0]?.text).toContain(
      "equipped Chain Mail",
    );
  });

  it("attunes only to items that need it and respects the limit of three", () => {
    const items = [
      "cloak-of-elvenkind",
      "boots-of-striding-and-springing",
      "stone-of-good-luck",
      "wand-of-wonder",
    ];
    const base = run(wizard, [
      ...items.flatMap((id) => [{ type: "item_add", id }]),
      { type: "item_add", id: "potion-of-healing" },
    ]);
    expect(rejection(base.sheet, [{ type: "attune", id: "potion-of-healing" }])).toContain(
      "doesn't require attunement",
    );
    expect(rejection(base.sheet, [{ type: "attune", id: "lamp" }])).toContain(
      "doesn't require attunement",
    );
    const three = run(
      base.sheet,
      items.slice(0, 3).map((id) => ({ type: "attune", id })),
    );
    expect(three.sheet.inventory.filter((item) => item.attuned)).toHaveLength(3);
    expect(rejection(three.sheet, [{ type: "attune", id: "wand-of-wonder" }])).toContain(
      "at most 3 items",
    );
    const ended = run(three.sheet, [
      { type: "unattune", id: "cloak-of-elvenkind" },
      { type: "attune", id: "wand-of-wonder" },
    ]);
    expect(ended.applied[0]?.text).toContain("ended attunement with");
  });

  it("attunes the Wand of Wonder only for a spellcaster", () => {
    const withWand = (sheet: typeof fighter) =>
      run(sheet, [{ type: "item_add", id: "wand-of-wonder" }]).sheet;
    expect(rejection(withWand(fighter), [{ type: "attune", id: "wand-of-wonder" }])).toContain(
      "Wand of Wonder requires attunement by a spellcaster, and Brunhild isn't one.",
    );
    expect(rejection(withWand(rogue), [{ type: "attune", id: "wand-of-wonder" }])).toContain(
      "spellcaster",
    );
    expect(run(withWand(wizard), [{ type: "attune", id: "wand-of-wonder" }]).applied[0]?.text).toBe(
      "Pip: attuned to Wand of Wonder",
    );
    expect(
      run(withWand(cleric), [{ type: "attune", id: "wand-of-wonder" }]).sheet.inventory.at(-1)
        ?.attuned,
    ).toBe(true);
  });

  it("drops the charges of an item that leaves the inventory or ends attunement", () => {
    const wand = run(wizard, [
      { type: "item_add", id: "wand-of-wonder" },
      { type: "attune", id: "wand-of-wonder" },
      { type: "use_feature", key: "item:wand-of-wonder", count: 3 },
    ]).sheet;
    expect(wand.featureUses).toEqual({ "item:wand-of-wonder": 3 });
    expect(run(wand, [{ type: "unequip", id: "wand-of-wonder" }]).sheet.featureUses).toEqual({
      "item:wand-of-wonder": 3,
    });
    expect(run(wand, [{ type: "unattune", id: "wand-of-wonder" }]).sheet.featureUses).toEqual({});
    expect(run(wand, [{ type: "item_remove", id: "wand-of-wonder" }]).sheet.featureUses).toEqual(
      {},
    );
    const stones = run(wizard, [
      { type: "item_add", id: "sending-stones", quantity: 2 },
      { type: "use_feature", key: "item:sending-stones" },
    ]).sheet;
    expect(run(stones, [{ type: "item_remove", id: "sending-stones" }]).sheet.featureUses).toEqual({
      "item:sending-stones": 1,
    });
    expect(
      run(stones, [{ type: "item_remove", id: "sending-stones", quantity: 2 }]).sheet.featureUses,
    ).toEqual({});
    expect(run(stones, [{ type: "unattune", id: "sending-stones" }]).sheet.featureUses).toEqual({
      "item:sending-stones": 1,
    });
  });
});

describe("coins", () => {
  it("applies deltas per denomination", () => {
    const { sheet, applied } = run(fighter, [{ type: "coins", gp: -8, sp: 15, pp: 1 }]);
    expect(sheet.coins).toEqual({ cp: 0, sp: 15, ep: 0, gp: 10, pp: 1 });
    expect(applied[0]?.text).toBe("Brunhild: coins +15 sp, -8 gp, +1 pp (now 15 sp, 10 gp, 1 pp)");
  });

  it("rejects a negative balance without changing coins", () => {
    const message = rejection(fighter, [{ type: "coins", sp: -1 }]);
    expect(message).toContain("Not enough sp: Brunhild has 0 sp and the change is -1");
    expect(message).toContain("aren't converted automatically");
    expect(rejection(fighter, [{ type: "coins" }])).toContain("at least one non-zero amount");
    expect(
      run({ ...fighter, coins: { ...fighter.coins, gp: 1 } }, [{ type: "coins", gp: -1 }])
        .applied[0]?.text,
    ).toContain("now none");
  });
});

describe("xp", () => {
  it("adds XP and announces an available level", () => {
    const small = run(fighter, [{ type: "xp", amount: 100 }]);
    expect(small.sheet.xp).toBe(100);
    expect(small.applied[0]).toEqual({
      type: "xp",
      amount: 100,
      text: "Brunhild: +100 XP (total 100); level 2 needs 300 XP (200 more)",
    });
    const down = run(fighter, [{ type: "damage", amount: 13 }]).sheet;
    expect(run(down, [{ type: "xp", amount: 300 }]).applied[0]?.text).toContain(
      "send a level_up change (after healing)",
    );
    const enough = run(fighter, [{ type: "xp", amount: 300 }]);
    expect(enough.applied[0]?.levelUpAvailable).toBe(true);
    expect(enough.applied[0]?.text).toContain("level 2 is available: send a level_up change");
    expect(enough.sheet.level).toBe(1);
    const capped = run({ ...fighter, level: 1, xp: 0 }, [{ type: "xp", amount: 5000 }]);
    expect(capped.applied[0]?.text).toContain("level 2 is available");
  });

  it("does not announce a level beyond the last one", () => {
    expect(
      run(fighter3, [{ type: "xp", amount: 5000 }]).applied[0]?.levelUpAvailable,
    ).toBeUndefined();
  });
});

describe("feature uses and spell slots", () => {
  it("uses and restores features", () => {
    const used = run(
      withHp(fighter, { current: 5 }),
      [{ type: "use_feature", key: "second-wind" }],
      [4],
    );
    expect(used.sheet.featureUses).toEqual({ "second-wind": 1 });
    const twice = run(used.sheet, [{ type: "use_feature", key: "second-wind" }], [1]);
    expect(rejection(twice.sheet, [{ type: "use_feature", key: "second-wind" }])).toContain(
      "has 0 of 2 uses left",
    );
    expect(
      run(twice.sheet, [{ type: "restore_feature", key: "second-wind", count: 1 }]).sheet
        .featureUses,
    ).toEqual({
      "second-wind": 1,
    });
    expect(
      run(twice.sheet, [{ type: "restore_feature", key: "second-wind" }]).sheet.featureUses,
    ).toEqual({});
    expect(
      run(fighter, [{ type: "restore_feature", key: "second-wind", count: 5 }]).sheet.featureUses,
    ).toEqual({});
    expect(rejection(fighter, [{ type: "use_feature", key: "arcane-recovery" }])).toContain(
      "Valid keys: second-wind, stonecunning",
    );
    expect(rejection(fighter, [{ type: "restore_feature", key: "nope" }])).toContain(
      "no feature with limited uses 'nope'",
    );
    expect(
      rejection({ ...fighter, featureUses: {}, inventory: [] }, [
        { type: "use_feature", key: "x" },
      ]),
    ).toContain("Valid keys");
  });

  it("rolls and applies the healing of Second Wind with the injected dice", () => {
    const hurt = withHp(fighter, { current: 5 });
    const used = run(hurt, [{ type: "use_feature", key: "second-wind" }], [4]);
    expect(used.sheet.hp.current).toBe(10);
    expect(used.applied[0]?.text).toBe(
      "Brunhild: used Second Wind (1/2 left), healing 1d10 (4) + 1 = 5: healed 5 (HP 10/13)",
    );
    const capped = run(hurt, [{ type: "use_feature", key: "second-wind" }], [10]);
    expect(capped.sheet.hp.current).toBe(13);
    expect(rejection(hurt, [{ type: "use_feature", key: "second-wind", count: 2 }])).toContain(
      "one use_feature change",
    );
    expect(
      run(fighter3, [{ type: "use_feature", key: "second-wind" }], [3]).applied[0]?.text,
    ).toContain("1d10 (3) + 3");
  });

  it("spends Second Wind without healing when heal is false", () => {
    const hurt = withHp(fighter, { current: 5 });
    const used = run(hurt, [{ type: "use_feature", key: "second-wind", heal: false }]);
    expect(used.sheet.hp.current).toBe(5);
    expect(used.sheet.featureUses).toEqual({ "second-wind": 1 });
    expect(used.applied[0]?.text).toBe("Brunhild: used Second Wind (1/2 left)");
  });

  it("takes the healing dice from physical dice", () => {
    const hurt = withHp(fighter, { current: 5 });
    const used = run(hurt, [{ type: "use_feature", key: "second-wind", dieValues: [7] }]);
    expect(used.sheet.hp.current).toBe(13);
    expect(
      rejection(hurt, [{ type: "use_feature", key: "second-wind", dieValues: [11] }]),
    ).toContain("d10");
  });

  it("rejects a healing feature when the character can't take a Bonus Action", () => {
    const down = withHp(fighter, { current: 0 });
    expect(rejection(down, [{ type: "use_feature", key: "second-wind" }], [5])).toContain(
      "is at 0 HP and can't take",
    );
    const stable = { ...down, deathSaves: { successes: 0, failures: 0, stable: true } };
    expect(rejection(stable, [{ type: "use_feature", key: "second-wind" }], [5])).toContain(
      "can't take a Bonus Action",
    );
    const tempOnly = { ...stable, hp: { current: 0, temp: 4 } };
    expect(rejection(tempOnly, [{ type: "use_feature", key: "second-wind" }], [5])).toContain(
      "is at 0 HP",
    );
    for (const condition of ["stunned", "paralyzed", "incapacitated"]) {
      const sheet = { ...fighter, conditions: [condition] } as typeof fighter;
      expect(rejection(sheet, [{ type: "use_feature", key: "second-wind" }], [5])).toContain(
        `is ${condition}`,
      );
    }
    expect(
      run(down, [{ type: "use_feature", key: "second-wind", heal: false }]).sheet.featureUses,
    ).toEqual({
      "second-wind": 1,
    });
  });

  it("restores charges that come back at dawn by count", () => {
    const wand = run(wizard, [
      { type: "item_add", id: "wand-of-wonder" },
      { type: "equip", id: "wand-of-wonder" },
      { type: "attune", id: "wand-of-wonder" },
      { type: "use_feature", key: "item:wand-of-wonder", count: 3 },
    ]);
    expect(wand.sheet.featureUses["item:wand-of-wonder"]).toBe(3);
    const rested = run(wand.sheet, [{ type: "long_rest" }]);
    expect(rested.sheet.featureUses).toEqual({ "item:wand-of-wonder": 3 });
    expect(
      run(rested.sheet, [{ type: "restore_feature", key: "item:wand-of-wonder", count: 2 }]).sheet
        .featureUses,
    ).toEqual({
      "item:wand-of-wonder": 1,
    });
  });

  it("spends spell slots", () => {
    const spent = run(wizard, [{ type: "spend_slot", level: 1 }]);
    expect(spent.sheet.spellSlotsUsed).toEqual([1]);
    expect(spent.applied[0]?.text).toBe("Pip: spent a level 1 spell slot (1/2 left)");
    const empty = run(spent.sheet, [{ type: "spend_slot", level: 1 }]);
    expect(rejection(empty.sheet, [{ type: "spend_slot", level: 1 }])).toContain(
      "no level 1 spell slots left (0 of 2)",
    );
    expect(rejection(wizard, [{ type: "spend_slot", level: 2 }])).toContain("slot levels: 1");
    expect(rejection(fighter, [{ type: "spend_slot", level: 1 }])).toContain("not a spellcaster");
  });

  it("recovers slots with Arcane Recovery within the SRD limit", () => {
    const spent = run(wizard3, [
      { type: "spend_slot", level: 1 },
      { type: "spend_slot", level: 1 },
      { type: "spend_slot", level: 2 },
    ]);
    expect(spent.sheet.spellSlotsUsed).toEqual([2, 1]);
    const { sheet, applied } = run(spent.sheet, [{ type: "arcane_recovery", slots: [2] }]);
    expect(sheet.spellSlotsUsed).toEqual([2, 0]);
    expect(sheet.featureUses).toEqual({ "arcane-recovery": 1 });
    expect(applied[0]?.text).toContain("restored spell slots of level 2");
    expect(rejection(sheet, [{ type: "arcane_recovery", slots: [1] }])).toContain("already used");
    expect(rejection(spent.sheet, [{ type: "arcane_recovery", slots: [1, 1, 1] }])).toContain(
      "combined level of at most 2",
    );
    expect(rejection(spent.sheet, [{ type: "arcane_recovery", slots: [6] }])).toContain(
      "none of level 6 or higher",
    );
    expect(
      rejection(run(wizard3, [{ type: "spend_slot", level: 1 }]).sheet, [
        { type: "arcane_recovery", slots: [2] },
      ]),
    ).toContain("Only 0 level 2 slot(s) are spent");
    expect(rejection(fighter, [{ type: "arcane_recovery", slots: [1] }])).toContain(
      "only Wizards do",
    );
  });

  it("recovers at most half the Wizard level rounded up: one level at level 1", () => {
    const spent = run(wizard, [
      { type: "spend_slot", level: 1 },
      { type: "spend_slot", level: 1 },
    ]).sheet;
    expect(run(spent, [{ type: "arcane_recovery", slots: [1] }]).sheet.spellSlotsUsed).toEqual([1]);
    expect(rejection(spent, [{ type: "arcane_recovery", slots: [1, 1] }])).toContain(
      "Arcane Recovery restores slots with a combined level of at most 1 (none of level 6 or higher); got 1 + 1.",
    );
  });
});

describe("set_spells", () => {
  it("swaps cantrips and prepared spells and grows the spellbook", () => {
    const { sheet, applied } = run(wizard, [
      {
        type: "set_spells",
        cantrips: ["fire-bolt", "ray-of-frost", "mage-hand"],
        prepared: ["magic-missile", "shield", "mage-armor", "thunderwave"],
      },
      { type: "set_spells", spellbook: [...wizard.spells.spellbook, "burning-hands"] },
    ]);
    expect(sheet.spells.cantrips).toContain("mage-hand");
    expect(sheet.spells.prepared).toContain("thunderwave");
    expect(sheet.spells.spellbook).toHaveLength(7);
    expect(applied[0]?.text).toBe("Pip: updated spells (cantrips, prepared)");
    expect(
      run(wizard, [{ type: "set_spells", prepared: ["shield"] }]).sheet.spells.prepared,
    ).toEqual(["shield"]);
  });

  it("validates like creation", () => {
    expect(rejection(wizard, [{ type: "set_spells", cantrips: ["fire-bolt"] }])).toContain(
      "knows exactly 3 cantrips",
    );
    expect(rejection(wizard, [{ type: "set_spells", prepared: ["burning-hands"] }])).toContain(
      "not among the spells in the spellbook",
    );
    expect(
      rejection(cleric, [
        { type: "set_spells", prepared: ["bane", "bless", "command", "sanctuary", "aid"] },
      ]),
    ).toContain("Cleric prepares at most 4 level 1+ spells at level 1, got 5");
    expect(rejection(fighter, [{ type: "set_spells", prepared: ["bless"] }])).toContain(
      "Fighter doesn't cast spells",
    );
    expect(run(cleric, [{ type: "set_spells", prepared: ["bane"] }]).sheet.spells.prepared).toEqual(
      ["bane"],
    );
  });

  it("lets spells enter the spellbook but never leave it", () => {
    expect(rejection(wizard, [{ type: "set_spells", spellbook: ["shield"] }])).toContain(
      "spells.spellbook: spells only enter the spellbook; magic-missile, mage-armor, sleep, thunderwave, detect-magic can't be removed.",
    );
    expect(rejection(wizard, [{ type: "set_spells", spellbook: [] }])).toContain(
      "can't be removed",
    );
    expect(
      rejection(wizard, [
        { type: "set_spells", spellbook: [...wizard.spells.spellbook, "scorching-ray"] },
      ]),
    ).toContain("scorching-ray not wizard spells of level 1");
  });

  it("rejects always-prepared spells in the prepared list", () => {
    expect(
      rejection(cleric3, [
        { type: "set_spells", prepared: [...cleric3.spells.prepared.slice(1), "cure-wounds"] },
      ]),
    ).toContain("spells.prepared: cure-wounds already always prepared by the subclass");
  });

  it("rejects spell lists on a stored sheet of a class that doesn't cast", () => {
    expect(
      rejection({ ...fighter, spells: { cantrips: ["light"], prepared: [], spellbook: [] } }, [
        { type: "xp", amount: 1 },
      ]),
    ).toContain(
      "The stored character sheet is invalid: spells: Fighter doesn't cast spells; leave spells empty.",
    );
  });
});

describe("rests", () => {
  const hurt = withHp(
    {
      ...fighter,
      hitDiceSpent: 0,
      featureUses: { "second-wind": 2, stonecunning: 1 },
      exhaustion: 2,
    },
    { current: 4 },
  );

  it("spends Hit Dice rolled by the RNG and recovers one Second Wind", () => {
    const { sheet, applied } = run(hurt, [{ type: "short_rest", hitDice: 1 }], [6]);
    expect(sheet.hp.current).toBe(4 + 6 + 2);
    expect(sheet.hitDiceSpent).toBe(1);
    expect(sheet.featureUses).toEqual({ "second-wind": 1, stonecunning: 1 });
    expect(applied[0]?.text).toBe(
      "Brunhild: short rest: spent 1 d10 Hit Dice (6, CON +2 each) and regained 8 HP (HP 12/13); recovered Second Wind",
    );
  });

  it("uses physical dice, caps at the maximum and enforces a minimum of 1 per die", () => {
    const capped = run(hurt, [{ type: "short_rest", hitDice: 1, dieValues: [10] }]);
    expect(capped.sheet.hp.current).toBe(13);
    const lowCon = {
      ...created({
        ...wizardCreation,
        abilityScores: {
          method: "standard-array",
          scores: { str: 15, dex: 14, con: 8, int: 13, wis: 12, cha: 10 },
        },
        background: { ...wizardCreation.background, abilityIncrease: { int: 2, wis: 1 } },
      }),
    };
    const low = run(withHp(lowCon, { current: 1 }), [
      { type: "short_rest", hitDice: 1, dieValues: [1] },
    ]);
    expect(low.sheet.hp.current).toBe(2);
    expect(low.applied[0]?.text).toContain("CON -1 each");
  });

  it("can pass without spending dice and recovers short rest features", () => {
    const fresh = run({ ...hurt, featureUses: { "second-wind": 1 } }, [
      { type: "short_rest", hitDice: 0 },
    ]);
    expect(fresh.sheet.featureUses).toEqual({});
    expect(fresh.sheet.hp.current).toBe(4);
    expect(fresh.applied[0]?.text).toContain("no Hit Dice spent");
  });

  it("restores features that recover on any rest", () => {
    const level2 = { ...levelUp(fighter, {}), featureUses: { "action-surge": 1 } };
    expect(run(level2, [{ type: "short_rest", hitDice: 0 }]).sheet.featureUses).toEqual({});
  });

  it("validates the short rest", () => {
    expect(rejection(hurt, [{ type: "short_rest", hitDice: 2 }])).toContain(
      "has 1 Hit Dice left, can't spend 2",
    );
    expect(rejection(hurt, [{ type: "short_rest", hitDice: 1, dieValues: [3, 4] }])).toContain(
      "2 values for 1 Hit Dice",
    );
    expect(rejection(hurt, [{ type: "short_rest", hitDice: 1, dieValues: [11] }])).toContain(
      "must be between 1 and 10",
    );
    expect(rejection(withHp(hurt, { current: 0 }), [{ type: "short_rest", hitDice: 0 }])).toContain(
      "needs at least 1 HP to start",
    );
  });

  it("restores everything on a long rest", () => {
    const tired = {
      ...hurt,
      hp: { current: 4, temp: 5 },
      hitDiceSpent: 1,
      conditions: ["poisoned" as const],
    };
    const { sheet, applied } = run(tired, [{ type: "long_rest" }]);
    expect(sheet).toMatchObject({
      hp: { current: 13, temp: 0 },
      hitDiceSpent: 0,
      featureUses: {},
      spellSlotsUsed: [],
      exhaustion: 1,
      deathSaves: { successes: 0, failures: 0 },
      conditions: ["poisoned"],
    });
    expect(applied[0]?.text).toContain("Exhaustion 2 -> 1");
    const casting = run({ ...wizard, spellSlotsUsed: [2], featureUses: { "arcane-recovery": 1 } }, [
      { type: "long_rest" },
    ]);
    expect(casting.sheet.spellSlotsUsed).toEqual([]);
    expect(casting.sheet.featureUses).toEqual({});
    expect(casting.applied[0]?.text).not.toContain("Exhaustion");
    expect(rejection(withHp(hurt, { current: 0 }), [{ type: "long_rest" }])).toContain(
      "Long Rest needs at least 1 HP",
    );
  });
});

describe("rogue sanity", () => {
  it("applies changes to a character with expertise and masteries", () => {
    expect(run(rogue, [{ type: "damage", amount: 2 }]).sheet.hp.current).toBe(8 + 2 - 2);
  });
});

describe("cleric sanity", () => {
  it("restores Channel Divinity on a short rest at level 2", () => {
    const level2 = {
      ...levelUp(cleric, { spells: { prepared: [...cleric.spells.prepared, "bane"] } }),
      featureUses: { "channel-divinity": 2 },
    };
    expect(run(level2, [{ type: "short_rest", hitDice: 0 }]).sheet.featureUses).toEqual({
      "channel-divinity": 1,
    });
  });
});

describe("applyChanges: structured detail", () => {
  const detail = (sheet: typeof fighter, change: Record<string, unknown>) => {
    const [summary] = run(sheet, [change]).applied;
    return { amount: summary?.amount, ref: summary?.ref };
  };

  it("reports the signed Hit Points of damage, healing and temporary Hit Points", () => {
    expect(detail(fighter, { type: "damage", amount: 5 })).toEqual({ amount: -5, ref: undefined });
    expect(detail(withHp(fighter, { current: 4 }), { type: "heal", amount: 3 })).toEqual({
      amount: 3,
      ref: undefined,
    });
    expect(detail(fighter, { type: "temp_hp", amount: 6 })).toEqual({ amount: 6, ref: undefined });
  });

  it("reports XP and gold as amounts", () => {
    expect(detail(fighter, { type: "xp", amount: 100 }).amount).toBe(100);
    expect(detail(fighter, { type: "coins", gp: 12 }).amount).toBe(12);
    expect(detail(fighter, { type: "coins", sp: 5 }).amount).toBeUndefined();
  });

  it("names the condition, Exhaustion level, item and feature of a change", () => {
    expect(detail(fighter, { type: "condition_add", id: "poisoned" }).ref).toBe("poisoned");
    const poisoned = run(fighter, [{ type: "condition_add", id: "poisoned" }]).sheet;
    expect(detail(poisoned, { type: "condition_add", id: "poisoned" }).ref).toBeUndefined();
    expect(detail(poisoned, { type: "condition_remove", id: "poisoned" }).ref).toBe("poisoned");
    expect(detail(fighter, { type: "exhaustion", delta: 2 }).amount).toBe(2);
    expect(detail(fighter, { type: "item_add", id: "rope" }).ref).toBe("rope");
    expect(detail(fighter, { type: "use_feature", key: "second-wind", heal: false }).ref).toBe(
      "second-wind",
    );
    expect(detail(fighter, { type: "short_rest", hitDice: 0 })).toEqual({
      amount: undefined,
      ref: undefined,
    });
  });

  it("gives the stored name of an item change, with its SRD id only for an item that still has its SRD name", () => {
    const [custom] = run(fighter, [
      { type: "item_add", id: "borrelium-rope", name: "Cuerda" },
    ]).applied;
    expect(custom).toMatchObject({ name: "Cuerda" });
    expect(custom?.ref).toBeUndefined();
    const [srd] = run(fighter, [{ type: "item_add", id: "rope" }]).applied;
    expect(srd).toMatchObject({ ref: "rope", name: "Rope" });
  });

  it("names the new level of a level up", () => {
    expect(run(fighter, [{ type: "xp", amount: 300 }]).sheet.level).toBe(1);
    const ready = run(fighter, [{ type: "xp", amount: 300 }]).sheet;
    expect(detail(ready, { type: "level_up" }).amount).toBe(2);
  });

  it("gives the level of a spent slot and the outcome of a death save", () => {
    expect(detail(wizard, { type: "spend_slot", level: 1 }).amount).toBe(1);
    const down = withHp(fighter, { current: 0 });
    expect(detail(down, { type: "death_save", result: "success" }).ref).toBe("success");
    expect(detail(down, { type: "death_save", result: "failure" }).ref).toBe("failure");
    expect(detail(down, { type: "death_save", dieValues: [20] }).ref).toBe("revived");
    expect(detail(down, { type: "death_save", dieValues: [1] }).ref).toBe("failure");
    const dying = { ...down, deathSaves: { successes: 0, failures: 2, stable: false } };
    expect(detail(dying, { type: "death_save", result: "failure" }).ref).toBe("dead");
    const nearlyStable = { ...down, deathSaves: { successes: 2, failures: 0, stable: false } };
    expect(detail(nearlyStable, { type: "death_save", result: "success" }).ref).toBe("stable");
  });
});
