import type { DieFace } from "@/lib/feed"

/**
 * A d20 showing `face.value`. It tumbles once when mounted (only with `motion-safe`, so with reduced motion it is
 * just the result) and glows gold on a critical hit or red on a natural 1.
 */
export function D20Die({ face, animate }: { face: DieFace; animate: boolean }) {
  const glow =
    face.glow === "hit" ? "drop-shadow-[0_0_6px_#c9a45c]" : face.glow === "miss" ? "drop-shadow-[0_0_6px_#e5484d]" : ""
  return (
    <svg
      role="img"
      aria-label={`d20 showing ${String(face.value)}`}
      viewBox="0 0 64 64"
      className={`size-[3em] shrink-0 ${animate ? "motion-safe:animate-d20" : ""} ${glow}`}
    >
      <polygon points="32,2 58,17 58,47 32,62 6,47 6,17" className="fill-secondary stroke-foreground" strokeWidth="3" />
      <polygon points="32,12 50,43 14,43" className="fill-none stroke-foreground" strokeWidth="2" />
      <text
        x="32"
        y="38"
        textAnchor="middle"
        className="fill-foreground font-pixel"
        fontSize={face.value >= 100 ? 12 : 16}
      >
        {face.value}
      </text>
    </svg>
  )
}
