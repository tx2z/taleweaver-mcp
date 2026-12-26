import { describe, expect, it } from "vitest";
import { isAnswerCorrect, normalizeAnswer } from "../src/index.js";

describe("normalizeAnswer", () => {
  it("lowercases, strips accents and punctuation, collapses whitespace", () => {
    expect(normalizeAnswer("  ¡Sombra!  ")).toBe("sombra");
    expect(normalizeAnswer("El   CORAZÓN,  del   Océano.")).toBe("corazon del oceano");
    expect(normalizeAnswer("Müller café")).toBe("muller cafe");
  });

  it("keeps ñ distinct from n", () => {
    expect(normalizeAnswer("Piña")).toBe("piña");
    expect(normalizeAnswer("AÑO")).toBe("año");
    expect(normalizeAnswer("año")).not.toBe(normalizeAnswer("ano"));
    expect(normalizeAnswer("El  Cañón")).toBe("cañon");
  });

  it("drops Spanish and English articles", () => {
    expect(normalizeAnswer("la sombra")).toBe("sombra");
    expect(normalizeAnswer("Unas llaves")).toBe("llaves");
    expect(normalizeAnswer("The Shadow")).toBe("shadow");
    expect(normalizeAnswer("an echo")).toBe("echo");
    expect(normalizeAnswer("a map of the sea")).toBe("map of sea");
  });

  it("keeps words that merely start with an article", () => {
    expect(normalizeAnswer("Elena")).toBe("elena");
    expect(normalizeAnswer("another")).toBe("another");
  });

  it("returns an empty string when nothing is left", () => {
    expect(normalizeAnswer("the !!!")).toBe("");
  });
});

describe("isAnswerCorrect", () => {
  it("matches any accepted answer after normalization on both sides", () => {
    const accepted = ["sombra", "La Sombra"];
    expect(isAnswerCorrect("LA SOMBRA!", accepted)).toBe(true);
    expect(isAnswerCorrect("una sombra", accepted)).toBe(true);
    expect(isAnswerCorrect("luz", accepted)).toBe(false);
  });

  it("accepts accented accepted answers against unaccented input", () => {
    expect(isAnswerCorrect("corazon", ["Corazón"])).toBe(true);
  });

  it("never matches an empty normalized answer", () => {
    expect(isAnswerCorrect("???", ["the"])).toBe(false);
    expect(isAnswerCorrect("x", [])).toBe(false);
  });
});
