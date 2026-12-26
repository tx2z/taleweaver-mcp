import { OverlayFrame } from "@/components/OverlayFrame";
import { useStrings } from "@/lib/i18n";
import type { AskEvent } from "@/lib/overlay";
import { DECISION_OVERLAY_MS } from "@/lib/reveal";

/** A decision over the whole table screen: whose turn it is, the question and the numbered options with "something else" last. */
export function DecisionOverlay({ event }: { event: AskEvent }) {
  const t = useStrings();
  const { characterName, question, options } = event.payload;
  return (
    <OverlayFrame durationMs={DECISION_OVERLAY_MS}>
      <p className="font-pixel text-[1.1em] text-accent">
        {t.turnOf(characterName)}
      </p>
      <p className="font-pixel text-[1.4em] leading-snug">{question}</p>
      <ol className="grid w-[85%] gap-[0.5em] text-left text-[1.15em]">
        {[...options, t.somethingElse].map((option, index, all) => (
          <li
            key={index}
            className={`flex items-center gap-[0.8em] border-[0.25em] bg-card px-[0.8em] py-[0.6em] ${
              index === all.length - 1
                ? "border-dashed border-border text-muted-foreground"
                : "border-foreground"
            }`}
          >
            <span className="bg-accent px-[0.45em] py-[0.25em] font-pixel text-accent-foreground">
              {String(index + 1)}
            </span>
            {option}
          </li>
        ))}
      </ol>
    </OverlayFrame>
  );
}
