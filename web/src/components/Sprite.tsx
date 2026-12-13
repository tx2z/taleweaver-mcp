import type { EventData } from "@taleweaver/core"
import { eventIcon } from "@/lib/sprites"

/** A decorative pixel sprite scaled without smoothing; `size` is a Tailwind size class. */
export function Sprite({ src, size = "size-[1.5em]" }: { src: string; size?: string }) {
  return <img src={src} alt="" data-slot="sprite" className={`${size} shrink-0 [image-rendering:pixelated]`} />
}

export function EventIcon({ event }: { event: EventData }) {
  return <Sprite src={eventIcon(event)} />
}
