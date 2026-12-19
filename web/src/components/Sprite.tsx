import type { EventData } from "@taleweaver/core"
import { eventIcon } from "@/lib/sprites"
import { dungeonTile, tileStyle } from "@/lib/tiles"

/** A decorative pixel sprite drawn from the tile sheet without smoothing; `size` is a Tailwind size class. */
export function Sprite({ tile, size = "size-[1.5em]" }: { tile: number; size?: string }) {
  return (
    <span
      aria-hidden="true"
      data-slot="sprite"
      data-tile={tile}
      className={`${size} inline-block shrink-0 [image-rendering:pixelated]`}
      style={tileStyle([dungeonTile(tile)])}
    />
  )
}

export function EventIcon({ event }: { event: EventData }) {
  return <Sprite tile={eventIcon(event)} />
}
