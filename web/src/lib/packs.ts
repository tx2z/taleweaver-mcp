import type { PackTheme } from "@taleweaver/core";
import packLooks from "virtual:pack-looks";
import { useEffect } from "react";

/** Theme and cover image URL of each pack, from `theme` and `cover` in `packs/<id>/pack.md` (see vite.config.ts). */
export function themeForPack(packId: string): PackTheme {
  return packLooks[packId]?.theme ?? "default";
}

/** URL of the pack's cover image, or `undefined` when the pack has none. */
export function coverForPack(packId: string): string | undefined {
  return packLooks[packId]?.cover;
}

/** Applies the pack's theme (the `theme-<id>` class in index.css) to the whole page while the component is mounted. */
export function usePackTheme(packId: string): void {
  const theme = themeForPack(packId);
  useEffect(() => {
    const root = document.documentElement;
    root.classList.add(`theme-${theme}`);
    return () => {
      root.classList.remove(`theme-${theme}`);
    };
  }, [theme]);
}
