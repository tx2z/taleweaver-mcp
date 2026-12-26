import { describe, expect, it } from "vitest";
import { isStoryItem, notableItems } from "../../src/index.js";
import { fighter, item } from "./support.js";

describe("notableItems", () => {
  it("keeps equipped armor, weapons, magic items and non-SRD items and drops mundane gear", () => {
    const inventory = [
      item("chain-mail", { equipped: true }),
      item("leather-armor"),
      item("greatsword"),
      item("rope"),
      item("potion-of-healing", { quantity: 2 }),
      item("crystal-key", { name: "Crystal Key" }),
    ];
    expect(notableItems({ inventory }).map((entry) => entry.id)).toEqual([
      "chain-mail",
      "greatsword",
      "potion-of-healing",
      "crystal-key",
    ]);
    expect(notableItems(fighter).map((entry) => entry.id)).not.toContain("backpack");
  });
});

describe("isStoryItem", () => {
  it("is true only for items outside the SRD equipment", () => {
    expect(isStoryItem(item("crystal-key", { name: "Crystal Key" }))).toBe(true);
    expect(isStoryItem(item("crystal-key", { name: "Crystal Key", srd: "rope" }))).toBe(false);
    expect(isStoryItem(item("greatsword"))).toBe(false);
    expect(isStoryItem(item("rope"))).toBe(false);
    expect(isStoryItem(item("potion-of-healing"))).toBe(false);
  });
});
