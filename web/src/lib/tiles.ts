import { TILESET_COLUMNS, TILESET_ROWS } from "@taleweaver/core"
import type { CSSProperties } from "react"
import sheetUrl from "@/assets/kenney/tilemap_packed.png"

/** One background layer per tile, the first on top; every layer is the sheet scaled so that one tile fills the box. */
export function tileStyle(tiles: readonly number[]): CSSProperties {
  const each = (layer: (tile: number) => string) => tiles.map(layer).join(", ")
  return {
    backgroundImage: each(() => `url(${sheetUrl})`),
    backgroundSize: each(() => `${String(TILESET_COLUMNS * 100)}% ${String(TILESET_ROWS * 100)}%`),
    backgroundPosition: each(
      (tile) =>
        `${String(((tile % TILESET_COLUMNS) / (TILESET_COLUMNS - 1)) * 100)}% ${String((Math.floor(tile / TILESET_COLUMNS) / (TILESET_ROWS - 1)) * 100)}%`,
    ),
    backgroundRepeat: "no-repeat",
  }
}
