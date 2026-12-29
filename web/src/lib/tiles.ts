import { PORTRAIT_SHEET, TILESETS } from "@taleweaver/core";
import type { CSSProperties } from "react";
import battleUrl from "@/assets/kenney/tiny-battle/tilemap_packed.png";
import dungeonUrl from "@/assets/kenney/tiny-dungeon/tilemap_packed.png";
import charactersUrl from "@/assets/kenney/roguelike-characters/portraits.png";
import farmUrl from "@/assets/kenney/tiny-farm/tilemap_packed.png";
import townUrl from "@/assets/kenney/tiny-town/tilemap_packed.png";

/** Grid of every sheet the web draws: the map tilesets and the portrait sheet. */
const sheets = { ...TILESETS, "roguelike-characters": PORTRAIT_SHEET };

type SheetName = keyof typeof sheets;

const sheetUrls: Record<SheetName, string> = {
  "tiny-battle": battleUrl,
  "roguelike-characters": charactersUrl,
  "tiny-dungeon": dungeonUrl,
  "tiny-farm": farmUrl,
  "tiny-town": townUrl,
};

/** A tile of a sheet; `index` counts the sheet's tiles row by row. */
export interface SheetTile {
  sheet: SheetName;
  index: number;
}

/** The tile of the Tiny Dungeon sheet, the one the sprites use. */
export const dungeonTile = (index: number): SheetTile => ({ sheet: "tiny-dungeon", index });

/** One background layer per tile, the first on top; every layer is its sheet scaled so that one tile fills the box. */
export function tileStyle(tiles: readonly SheetTile[]): CSSProperties {
  const each = (layer: (tile: SheetTile, columns: number, rows: number) => string) =>
    tiles
      .map((tile) => layer(tile, sheets[tile.sheet].columns, sheets[tile.sheet].rows))
      .join(", ");
  return {
    backgroundImage: each((tile) => `url(${sheetUrls[tile.sheet]})`),
    backgroundSize: each((_, columns, rows) => `${String(columns * 100)}% ${String(rows * 100)}%`),
    backgroundPosition: each(
      ({ index }, columns, rows) =>
        `${String(((index % columns) / (columns - 1)) * 100)}% ${String((Math.floor(index / columns) / (rows - 1)) * 100)}%`,
    ),
    backgroundRepeat: "no-repeat",
  };
}
