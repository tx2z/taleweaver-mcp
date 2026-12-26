import { expect, it } from "vitest";
import { localizedName } from "../src/names.js";

it("picks the name of the language, then of its base language, then the own name", () => {
  const entity = {
    name: "Millbrook Village",
    names: { es: "Aldea de Millbrook", "pt-BR": "Vila" },
  };
  expect(localizedName(entity, "es")).toBe("Aldea de Millbrook");
  expect(localizedName(entity, "es-MX")).toBe("Aldea de Millbrook");
  expect(localizedName(entity, "pt-BR")).toBe("Vila");
  expect(localizedName(entity, "en")).toBe("Millbrook Village");
  expect(localizedName({ name: "Farm" }, "es")).toBe("Farm");
});
