import { render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { CampaignBoard } from "../src/components/CampaignBoard";
import { CompactPartyCard, PartyCard } from "../src/components/PartyCard";
import { eventText } from "../src/lib/feed";
import { StringsContext, stringsFor } from "../src/lib/i18n";
import { woundedFighter } from "./fixtures";

vi.mock("../src/lib/data", () => ({
  watchCharacters: (_id: string, onData: (characters: never[]) => void) => {
    onData([]);
    return () => undefined;
  },
  watchMap: (_id: string, onData: (map: undefined) => void) => {
    onData(undefined);
    return () => undefined;
  },
  loadOlderEvents: () => Promise.resolve([]),
  watchEvents: (
    _id: string,
    _count: number,
    onData: (events: never[]) => void,
  ) => {
    onData([]);
    return () => undefined;
  },
}));

it("shows the values core derives from the stored sheet", () => {
  render(<PartyCard sheet={woundedFighter()} />);
  expect(screen.getByText("Brunhild").textContent).toBe("Brunhild");
  expect(screen.getByText(/Level 1 Dwarf Fighter/)).toBeInTheDocument();
  expect(screen.getByText("HP 5/13 (+3 temp)")).toBeInTheDocument();
  expect(
    screen.getByRole("progressbar", { name: "Hit points" }),
  ).toHaveAttribute("aria-valuenow", "5");
  expect(screen.getByText("AC").parentElement).toHaveTextContent("AC 17");
  expect(screen.getByLabelText("STR modifier +3")).toBeInTheDocument();
  expect(screen.getByLabelText("INT modifier -1")).toBeInTheDocument();
  expect(
    within(screen.getByRole("list", { name: "Conditions" })).getByText(
      "poisoned",
    ),
  ).toBeInTheDocument();
  const attacks = within(
    screen.getByRole("list", { name: "Attacks" }),
  ).getAllByRole("listitem");
  expect(attacks.map((attack) => attack.textContent)).toEqual([
    "Greatsword +5 to hit, 2d6+3 slashing",
    "Flail +5 to hit, 1d8+3 bludgeoning",
    "Javelin +5 to hit, 1d6+3 piercing",
  ]);
});

it("uses the pixel font only for headings, labels and numbers, not for descriptive text", () => {
  render(<PartyCard sheet={woundedFighter()} />);
  const pixel = (element: HTMLElement) =>
    element.closest(".retro, .font-pixel") !== null;
  expect(pixel(screen.getByText("Brunhild"))).toBe(true);
  expect(pixel(screen.getByText("HP 5/13 (+3 temp)"))).toBe(true);
  expect(pixel(screen.getByText(/Level 1 Dwarf Fighter/))).toBe(false);
  expect(pixel(screen.getByText(/Greatsword/))).toBe(false);
});

it("renders the scene without the pixel font when the party and feed are empty", () => {
  render(
    <CampaignBoard
      campaignId="c1"
      scene="The group stands at the bridge."
      characters={{ status: "ready", value: [] }}
    />,
  );
  const scene = screen.getByText("The group stands at the bridge.");
  expect(scene.closest(".retro, .font-pixel")).toBeNull();
  expect(screen.getByText("Current scene").closest(".retro")).not.toBeNull();
});

it("writes one line per event, with rolls as the server recorded them", () => {
  const createdAt = "2026-12-01T10:00:00.000Z";
  expect(
    eventText({
      type: "check",
      createdAt,
      payload: {
        characterId: "k1",
        characterName: "Lyra",
        label: "Stealth check",
        breakdown: {
          kind: "ability_check",
          mode: "none",
          rolls: [12],
          die: 12,
          modifiers: [{ label: "DEX", value: 3 }],
          total: 15,
          dc: 13,
          outcome: "success",
        },
      },
    }),
  ).toBe("Lyra, Stealth check: d20 (12) + DEX 3 = 15 vs DC 13: success");
  expect(
    eventText({
      type: "puzzle",
      createdAt,
      payload: {
        puzzleId: "star-lock",
        action: "hint_revealed",
        hintNumber: 2,
      },
    }),
  ).toBe("Puzzle star-lock: hint revealed (hint 2)");
  expect(
    eventText({
      type: "character_change",
      createdAt,
      payload: {
        characterId: "k1",
        characterName: "Lyra",
        changes: [{ type: "damage", text: "took 4 damage" }],
      },
    }),
  ).toBe("Lyra: took 4 damage");
  expect(eventText({ type: "recap", createdAt, payload: { n: 2 } })).toBe(
    "Session saved",
  );
  expect(
    eventText({
      type: "map",
      createdAt,
      payload: { text: "Lyra moved to 5,6 (3 squares)" },
    }),
  ).toBe("Lyra moved to 5,6 (3 squares)");
});

it("shows no own-character section or collapsed party on a board without a highlighted character", () => {
  render(
    <CampaignBoard
      campaignId="c1"
      scene="The group stands at the bridge."
      characters={{ status: "ready", value: [] }}
    />,
  );
  expect(screen.queryByText("Your character")).not.toBeInTheDocument();
  expect(document.querySelector("details")).toBeNull();
});

it("keeps the conditions of a compact card outside the part that hides on short cards", () => {
  render(<CompactPartyCard sheet={woundedFighter()} />);
  const conditions = screen.getByRole("list", { name: "Conditions" });
  expect(conditions).toHaveTextContent("poisoned");
  expect(conditions.closest("[class*='max-height']")).toBeNull();
  expect(
    screen
      .getByRole("list", { name: "Inventory" })
      .closest("[class*='max-height']"),
  ).not.toBeNull();
});

it("names the inventory items of a compact card in the language of the table", () => {
  const { unmount } = render(<CompactPartyCard sheet={woundedFighter()} />);
  expect(
    within(screen.getByRole("list", { name: "Inventory" })).getByText(
      /Greatsword/,
    ),
  ).toBeInTheDocument();
  unmount();
  render(
    <StringsContext.Provider value={stringsFor("es")}>
      <CompactPartyCard sheet={woundedFighter()} />
    </StringsContext.Provider>,
  );
  expect(
    within(screen.getByRole("list", { name: "Inventario" })).getByText(
      /Espada a dos manos/,
    ),
  ).toBeInTheDocument();
});
