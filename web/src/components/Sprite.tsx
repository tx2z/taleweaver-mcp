import type { EventData } from "@taleweaver/core";
import { eventIcon } from "@/lib/sprites";
import { dungeonTile, tileStyle, type SheetTile } from "@/lib/tiles";

/**
 * A decorative pixel sprite drawn from the tile sheet without smoothing; a plain number is a Tiny Dungeon tile, and
 * `size` is a Tailwind size class.
 */
export function Sprite({
  tile,
  size = "size-[1.5em]",
}: {
  tile: number | SheetTile;
  size?: string;
}) {
  const { index, sheet } = typeof tile === "number" ? dungeonTile(tile) : tile;
  return (
    <span
      aria-hidden="true"
      data-slot="sprite"
      data-tile={index}
      className={`${size} inline-block shrink-0 [image-rendering:pixelated]`}
      style={tileStyle([{ sheet, index }])}
    />
  );
}

export function EventIcon({ event }: { event: EventData }) {
  return <Sprite tile={eventIcon(event)} />;
}
