import { render, screen, within } from "@testing-library/react";
import type { GameMap } from "@taleweaver/core";
import { expect, it, vi } from "vitest";
import { MapView, type MapFog } from "../src/components/MapView";
import { mapFor } from "../src/lib/maps";
import { creatureToken, portrait } from "../src/lib/sprites";
import { caveMap, woundedFighter } from "./fixtures";

vi.mock("../src/lib/data", () => ({
  watchMap: vi.fn(),
  watchCharacters: vi.fn(),
}));

const loaded = mapFor("aethermoor", "crystal-caves");
if (loaded === undefined)
  throw new Error("The Crystal Caves map is missing from the bundle.");
const map: GameMap = loaded;

const characters = [
  { id: "k1", createdAt: "2026-12-01T10:00:00.000Z", sheet: woundedFighter() },
];

const cell = (container: HTMLElement, x: number, y: number) => {
  const found =
    container.querySelectorAll<HTMLElement>("[data-tiles]")[y * map.width + x];
  if (found === undefined) throw new Error(`No cell ${String(x)},${String(y)}`);
  return found;
};

function view(fog: MapFog) {
  return render(
    <MapView map={map} state={caveMap} characters={characters} fog={fog} />,
  );
}

it("loads the pack maps from the bundle", () => {
  expect(map.width).toBe(30);
  expect(mapFor("aethermoor", "no-such-map")).toBeUndefined();
  expect(mapFor("no-such-pack", "crystal-caves")).toBeUndefined();
});

it("draws one cell per map cell with its tiles, topmost first, from the tile sheet", () => {
  const { container } = view("hidden");
  expect(container.querySelectorAll("[data-tiles]")).toHaveLength(
    map.width * map.height,
  );
  const floor = cell(container, 3, 14);
  expect(floor.dataset["tiles"]).toMatch(/^(48|49)$/);
  expect(floor.style.backgroundSize).toContain("1200% 1100%");
  expect(floor.style.backgroundImage).toContain("tilemap_packed");
  expect(cell(container, 1, 14).dataset["tiles"]).toMatch(/^(40|28)$/);
  const withDecor = cell(container, 3, 2);
  expect(withDecor.dataset["fog"]).toBe("hidden");
});

it("draws tokens with the character portrait and the creature tile, and lists them", () => {
  const { container } = view("dim");
  const portraitImage = screen.getByRole("img", { name: "Brunhild" });
  expect(portraitImage).toHaveAttribute(
    "data-tile",
    String(portrait("dwarf", "fighter")),
  );
  expect(portraitImage.style.backgroundImage).toContain("tilemap_packed");
  expect(portraitImage.className).toContain("[image-rendering:pixelated]");
  expect(screen.getByRole("img", { name: "Spider 1" })).toHaveAttribute(
    "data-tile",
    String(creatureToken("crystal-spiders")),
  );
  expect(parseFloat(portraitImage.style.left)).toBeCloseTo(
    (3 / map.width) * 100,
    3,
  );
  expect(parseFloat(portraitImage.style.top)).toBeCloseTo(
    (14 / map.height) * 100,
    3,
  );
  expect(
    within(screen.getByRole("list", { name: "Tokens" })).getAllByRole(
      "listitem",
    ),
  ).toHaveLength(2);
  expect(container.querySelectorAll("[data-slot='map-token']")).toHaveLength(2);
});

it("blacks out the zones the players have not seen and hides the tokens in them", () => {
  const { container } = view("hidden");
  expect(cell(container, 4, 2).dataset["fog"]).toBe("hidden");
  expect(cell(container, 4, 2).dataset["tiles"]).toBe("");
  expect(cell(container, 3, 14).dataset["fog"]).toBe("visible");
  expect(screen.getByRole("img", { name: "Brunhild" })).toBeInTheDocument();
  expect(
    screen.queryByRole("img", { name: "Spider 1" }),
  ).not.toBeInTheDocument();
  expect(
    within(screen.getByRole("list", { name: "Tokens" })).queryByText(
      "Spider 1",
    ),
  ).not.toBeInTheDocument();
});

it("shows the owner the unrevealed zones dimmed, with their tokens faded", () => {
  const { container } = view("dim");
  expect(cell(container, 4, 2).dataset["fog"]).toBe("dim");
  expect(cell(container, 4, 2).dataset["tiles"]).not.toBe("");
  expect(cell(container, 4, 2).className).toContain("brightness-");
  expect(cell(container, 3, 14).className).not.toContain("brightness-");
  expect(screen.getByRole("img", { name: "Spider 1" }).className).toContain(
    "opacity-40",
  );
  expect(screen.getByRole("img", { name: "Brunhild" }).className).not.toContain(
    "opacity-40",
  );
});

it("falls back to a plain portrait when the character is unknown", () => {
  render(<MapView map={map} state={caveMap} characters={[]} fog="hidden" />);
  expect(screen.getByRole("img", { name: "Brunhild" })).toHaveAttribute(
    "data-tile",
    String(portrait("", "")),
  );
});
