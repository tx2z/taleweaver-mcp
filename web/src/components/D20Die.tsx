import type { DieFace } from "@/lib/feed";
import { useStrings } from "@/lib/i18n";

/**
 * A d20 showing `face.value`. It tumbles once when mounted (only with `motion-safe`, so with reduced motion it is
 * just the result) and glows gold on a critical hit or red on a natural 1.
 */
export function D20Die({
  face,
  animate,
  rolling = false,
  className = "size-[3em]",
}: {
  face: DieFace;
  animate: boolean;
  /** Shows a die that keeps tumbling with `?` instead of its value. */
  rolling?: boolean;
  /** Size and any other classes of the die. */
  className?: string;
}) {
  const t = useStrings();
  const glow = rolling
    ? ""
    : face.glow === "hit"
      ? "drop-shadow-[0_0_6px_#c9a45c]"
      : face.glow === "miss"
        ? "drop-shadow-[0_0_6px_#e5484d]"
        : "";
  return (
    <svg
      role="img"
      aria-label={rolling ? t.dieRolling : t.dieShowing(face.value)}
      viewBox="0 0 64 64"
      className={`${className} shrink-0 ${rolling ? "motion-safe:animate-d20-roll" : animate ? "motion-safe:animate-d20" : ""} ${glow}`}
    >
      <polygon
        points="32,2 58,17 58,47 32,62 6,47 6,17"
        className="fill-secondary stroke-foreground"
        strokeWidth="3"
      />
      <polygon
        points="32,12 50,43 14,43"
        className="fill-background stroke-foreground/50"
        strokeWidth="2"
      />
      <text
        x="32"
        y="38"
        textAnchor="middle"
        className="fill-[#ffd54a] stroke-background font-pixel"
        strokeWidth="3"
        paintOrder="stroke"
        fontSize={!rolling && face.value >= 100 ? 12 : 16}
      >
        {rolling ? "?" : face.value}
      </text>
    </svg>
  );
}
