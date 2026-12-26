import type { CharacterRecord } from "@taleweaver/core";
import { render } from "@testing-library/react";
import { expect, it } from "vitest";
import { CompactPartyCard } from "../src/components/PartyCard";
import { RestScreen } from "../src/components/RestScreen";
import { StringsContext, stringsFor } from "../src/lib/i18n";
import { displayItemName } from "../src/lib/party-text";
import { woundedFighter } from "./fixtures";

const english =
  /Dwarf|Fighter|Second Wind|Action Surge|Greatsword|Flail|Javelin|Level|Lvl|Spell slots|\bHP\b|\bAC\b|gold|Inventory/;

it("shows no English word on the rest and scene cards of a Spanish table", () => {
  const record: CharacterRecord = {
    id: "k1",
    createdAt: "2026-12-01T10:00:00.000Z",
    sheet: woundedFighter(),
  };
  const { container } = render(
    <StringsContext.Provider value={stringsFor("es")}>
      <RestScreen
        characters={{ status: "ready", value: [record] }}
        ask={undefined}
        gallery
        className=""
      />
      <div className="[container-type:size]">
        <CompactPartyCard sheet={record.sheet} />
      </div>
    </StringsContext.Provider>,
  );
  const text = container.textContent;
  expect(text).toContain("Elige tu aspecto: di el número al DM");
  expect(text).toContain("Enano");
  expect(text).toContain("Guerrero");
  expect(text).toContain("Tomar aliento");
  expect(text).toContain("Espada a dos manos");
  expect(text).not.toMatch(english);
});

it("translates an SRD item variant on the cards", () => {
  const t = stringsFor("es");
  expect(displayItemName({ name: "Arcane Focus (quarterstaff)" }, t)).toBe(
    "Foco arcano (bastón)",
  );
  expect(displayItemName({ name: "Book (prayers)" }, t)).toBe(
    "Libro (oraciones)",
  );
  expect(displayItemName({ name: "Espada de Borrelium" }, t)).toBe(
    "Espada de Borrelium",
  );
});
