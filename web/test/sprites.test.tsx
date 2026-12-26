import { TILESETS } from "@taleweaver/core";
import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { PartyCard } from "../src/components/PartyCard";
import {
  classIcon,
  conditionIcon,
  characterTile,
  creatureToken,
  eventIcon,
  eventKind,
  galleryTile,
  portrait,
  spriteTiles,
} from "../src/lib/sprites";
import { woundedFighter } from "./fixtures";

const createdAt = "2026-12-01T10:00:00.000Z";

it("returns only tiles that lie on the sheet", () => {
  for (const tile of spriteTiles) {
    expect(Number.isInteger(tile)).toBe(true);
    expect(tile).toBeGreaterThanOrEqual(0);
    expect(tile).toBeLessThan(
      TILESETS["tiny-dungeon"].columns * TILESETS["tiny-dungeon"].rows,
    );
  }
});

it("uses distinct sprites per class and a fallback for unknown ids", () => {
  const icons = ["fighter", "rogue", "wizard", "cleric"].map(classIcon);
  expect(new Set(icons).size).toBe(4);
  expect(classIcon("bard")).toBe(conditionIcon("something-new"));
  expect(portrait("human", "wizard")).not.toBe(portrait("human", "fighter"));
  expect(portrait("dwarf", "wizard")).not.toBe(portrait("human", "wizard"));
  expect(portrait("human", "bard")).not.toBe(portrait("human", "fighter"));
  expect(portrait("human", "bard")).toBe(portrait("elf", "artificer"));
  expect(conditionIcon("poisoned")).not.toBe(conditionIcon("blinded"));
});

it("classifies events for their icon", () => {
  const breakdown = (
    kind: "attack_roll" | "saving_throw" | "ability_check",
  ) => ({
    kind,
    mode: "none" as const,
    rolls: [10],
    die: 10,
    modifiers: [],
    total: 10,
  });
  const check = (kind: "attack_roll" | "saving_throw" | "ability_check") => ({
    type: "check" as const,
    createdAt,
    payload: {
      characterId: "k",
      characterName: "Lyra",
      label: "x",
      breakdown: breakdown(kind),
    },
  });
  const change = (type: "damage" | "heal" | "xp") => ({
    type: "character_change" as const,
    createdAt,
    payload: {
      characterId: "k",
      characterName: "Lyra",
      changes: [{ type, text: "t" }],
    },
  });
  expect(eventKind(check("attack_roll"))).toBe("attack");
  expect(eventKind(check("saving_throw"))).toBe("save");
  expect(eventKind(check("ability_check"))).toBe("check");
  expect(eventKind(change("damage"))).toBe("damage");
  expect(eventKind(change("heal"))).toBe("heal");
  expect(eventKind(change("xp"))).toBe("other");
  expect(
    eventKind({
      type: "puzzle",
      createdAt,
      payload: { puzzleId: "p", action: "attempt_correct" },
    }),
  ).toBe("puzzle");
  expect(eventKind({ type: "recap", createdAt, payload: { n: 1 } })).toBe(
    "recap",
  );
  expect(eventKind({ type: "map", createdAt, payload: { text: "x" } })).toBe(
    "other",
  );
  expect(eventIcon(check("attack_roll"))).not.toBe(
    eventIcon(check("saving_throw")),
  );
});

it("shows the portrait, class icon and condition icon on the party card, scaled without smoothing", () => {
  const { container } = render(<PartyCard sheet={woundedFighter()} />);
  const sprites = container.querySelectorAll("[data-slot='sprite']");
  expect(sprites).toHaveLength(3);
  for (const sprite of sprites)
    expect(sprite.className).toContain("[image-rendering:pixelated]");
  expect(sprites[0]?.getAttribute("data-tile")).toBe(
    String(portrait("dwarf", "fighter")),
  );
  expect(sprites[1]?.getAttribute("data-tile")).toBe(
    String(classIcon("fighter")),
  );
  expect(sprites[2]?.getAttribute("data-tile")).toBe(
    String(conditionIcon("poisoned")),
  );
  expect(screen.getByText("poisoned")).toBeInTheDocument();
});

it("gives each pack creature its own token and unknown or missing ones a fallback", () => {
  const ids = [
    "crystal-spiders",
    "dire-wolves",
    "goblin-scouts",
    "mimic-chests",
    "rock-trolls",
    "stone-guardians",
  ];
  expect(new Set(ids.map(creatureToken)).size).toBe(ids.length);
  expect(creatureToken("something-new")).toBe(creatureToken(undefined));
});

it("draws a character from its picked portrait, or from its species and class when it has none", () => {
  const sheet = woundedFighter();
  expect(characterTile(sheet)).toEqual({
    sheet: "tiny-dungeon",
    index: portrait("dwarf", "fighter"),
  });
  expect(characterTile({ ...sheet, portrait: 12 })).toEqual({
    sheet: "roguelike-characters",
    index: 11,
  });
  expect(galleryTile(40)).toEqual({ sheet: "roguelike-characters", index: 39 });
});

it("shows the picked portrait on the party card", () => {
  const { container } = render(
    <PartyCard sheet={{ ...woundedFighter(), portrait: 7 }} />,
  );
  const first = container.querySelector<HTMLElement>("[data-slot='sprite']");
  expect(first?.getAttribute("data-tile")).toBe("6");
  expect(first?.style.backgroundImage).toContain("portraits");
});
