import {
  portraitIndex,
  type CharacterRecord,
  type CharacterSheet,
  type EventData,
  type MapToken,
} from "@taleweaver/core";
import { dungeonTile, type SheetTile } from "@/lib/tiles";

/**
 * The only mapping from game ids to pixel sprites. Sprites are tiles of the Tiny Dungeon sheet by Kenney (CC0)
 * (`assets/kenney/tiny-dungeon/tilemap_packed.png`), except the numbered portraits, which come from his Roguelike
 * Characters sheet. Every table below holds Tiny Dungeon tile numbers and an unknown id uses its fallback tile.
 */

/** Generic rune tile: the fallback icon. */
const GENERIC_ICON = 101;
/** Plain adventurer: the fallback portrait. */
const GENERIC_PORTRAIT = 85;

const classIcons = new Map([
  ["fighter", 104],
  ["rogue", 103],
  ["wizard", 129],
  ["cleric", 117],
]);

const classPortraits = new Map([
  ["fighter", 96],
  ["rogue", 112],
  ["wizard", 84],
  ["cleric", 99],
]);

/** Plain monster: the fallback creature token. */
const GENERIC_CREATURE = 108;

/** Pack creature id to the monster tile its map tokens use. */
const creatureTokens = new Map([
  ["crystal-spiders", 122],
  ["dire-wolves", 124],
  ["goblin-scouts", 112],
  ["mimic-chests", 92],
  ["mist-phantoms", 121],
  ["rock-trolls", 109],
  ["shadow-wisps", 108],
  ["sky-serpents", 120],
  ["stone-guardians", 97],
  ["corrupted-treants", 111],
]);

/** A species with its own look wins over the class portrait. */
const speciesPortraits = new Map([["dwarf", 87]]);

const conditionIcons = new Map([
  ["poisoned", 114],
  ["charmed", 115],
  ["frightened", 121],
  ["restrained", 122],
]);

export type EventKind =
  "attack" | "check" | "save" | "damage" | "heal" | "puzzle" | "recap" | "other";

const eventIcons = new Map<EventKind, number>([
  ["attack", 104],
  ["check", 101],
  ["save", 102],
  ["damage", 107],
  ["heal", 115],
  ["puzzle", 89],
  ["recap", 123],
  ["other", GENERIC_ICON],
]);

/** Every tile number the tables can return, for checking that they lie on the sheet. */
export const spriteTiles: readonly number[] = [
  ...new Set([
    GENERIC_ICON,
    GENERIC_PORTRAIT,
    GENERIC_CREATURE,
    ...creatureTokens.values(),
    ...classIcons.values(),
    ...classPortraits.values(),
    ...speciesPortraits.values(),
    ...conditionIcons.values(),
    ...eventIcons.values(),
  ]),
];

export const classIcon = (classId: string): number => classIcons.get(classId) ?? GENERIC_ICON;

export const conditionIcon = (conditionId: string): number =>
  conditionIcons.get(conditionId) ?? GENERIC_ICON;

export const portrait = (speciesId: string, classId: string): number =>
  speciesPortraits.get(speciesId) ?? classPortraits.get(classId) ?? GENERIC_PORTRAIT;

/** The tile of the gallery portrait with number `number`. */
export const galleryTile = (number: number): SheetTile => ({
  sheet: "roguelike-characters",
  index: portraitIndex(number),
});

/** The look of a character: the portrait it picked, or the one its species and class give. */
export const characterTile = (
  sheet: Pick<CharacterSheet, "portrait" | "class"> & { species: { id: string } },
): SheetTile =>
  sheet.portrait === undefined
    ? dungeonTile(portrait(sheet.species.id, sheet.class))
    : galleryTile(sheet.portrait);

export const creatureToken = (creatureId: string | undefined): number =>
  (creatureId === undefined ? undefined : creatureTokens.get(creatureId)) ?? GENERIC_CREATURE;

/** What an event is about, as far as the icons are concerned. */
export function eventKind(event: EventData): EventKind {
  switch (event.type) {
    case "roll":
      return "check";
    case "check": {
      const kind = event.payload.breakdown?.kind;
      return kind === "attack_roll" ? "attack" : kind === "saving_throw" ? "save" : "check";
    }
    case "character_change": {
      const types = event.payload.changes.map((change) => change.type);
      return types.includes("damage") ? "damage" : types.includes("heal") ? "heal" : "other";
    }
    case "puzzle":
      return "puzzle";
    case "recap":
      return "recap";
    case "campaign":
    case "ask":
    case "map":
      return "other";
  }
}

export const eventIcon = (event: EventData): number =>
  eventIcons.get(eventKind(event)) ?? GENERIC_ICON;

/** The tile of a map token: the creature's monster tile, or the portrait of the character it stands for. */
export function tokenSprite(token: MapToken, characters: readonly CharacterRecord[]): SheetTile {
  if (token.kind === "creature") return dungeonTile(creatureToken(token.sprite));
  const sheet = characters.find((character) => character.id === token.characterId)?.sheet;
  return sheet === undefined ? dungeonTile(portrait("", "")) : characterTile(sheet);
}

/** The ring around a creature token by its side. */
export const sideRing = {
  foe: "ring-red-500",
  ally: "ring-green-500",
  neutral: "ring-gray-400",
} as const;
