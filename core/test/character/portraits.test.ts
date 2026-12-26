import { describe, expect, it } from "vitest";
import {
  PORTRAITS,
  PORTRAIT_COUNT,
  PORTRAIT_SHEET,
  freePortraits,
  createCharacter,
  portraitIndex,
  randomPortrait,
} from "../../src/index.js";
import { fixedRng } from "../fixed-rng.js";
import { fighter, fighterCreation, rejection, run } from "./support.js";

describe("the portrait gallery", () => {
  it("has 40 distinct portraits, each on its own tile of the sheet", () => {
    const { columns, rows } = PORTRAIT_SHEET;
    expect(PORTRAIT_COUNT).toBe(40);
    expect(new Set(PORTRAITS).size).toBe(40);
    const tiles = PORTRAITS.map((_, index) => portraitIndex(index + 1));
    expect(new Set(tiles).size).toBe(40);
    expect(Math.min(...tiles)).toBe(0);
    expect(Math.max(...tiles)).toBe(columns * rows - 1);
  });

  it("lists the free numbers in ascending order", () => {
    expect(freePortraits([1, 3, 40]).slice(0, 3)).toEqual([2, 4, 5]);
    expect(freePortraits([1, 3, 40])).toHaveLength(37);
  });

  it("picks a random number that is not taken, or any number when all are taken", () => {
    expect(randomPortrait([1, 2], fixedRng([0]))).toBe(3);
    expect(randomPortrait([1, 2], fixedRng([37]))).toBe(40);
    expect(randomPortrait([], fixedRng([39]))).toBe(40);
    const all = PORTRAITS.map((_, index) => index + 1);
    expect(randomPortrait(all, fixedRng([5]))).toBe(6);
  });
});

describe("the portrait of a character", () => {
  it("is stored when the player picks one and left out otherwise", () => {
    const picked = createCharacter({ ...fighterCreation, portrait: 12 });
    expect(picked.ok && picked.value.portrait).toBe(12);
    expect(fighter).not.toHaveProperty("portrait");
  });

  it("must be a number from 1 to 40", () => {
    for (const portrait of [0, 41, 1.5]) {
      const result = createCharacter({ ...fighterCreation, portrait });
      expect(!result.ok && result.error.message).toContain("portrait");
    }
  });

  it("changes with set_portrait", () => {
    const { sheet, applied } = run(fighter, [{ type: "set_portrait", portrait: 7 }]);
    expect(sheet.portrait).toBe(7);
    expect(applied[0]?.text).toBe("Brunhild: look changed to portrait 7");
    expect(rejection(fighter, [{ type: "set_portrait", portrait: 41 }])).toContain(
      "Change 1: portrait:",
    );
  });
});
