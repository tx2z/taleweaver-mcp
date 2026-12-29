import { D20Die } from "@/components/D20Die";
import {
  dieFace,
  eventSum,
  rollTone,
  toneClasses,
  type DieFace,
} from "@/lib/feed";
import { checkLabel, useStrings } from "@/lib/i18n";
import type { RollEvent } from "@/lib/overlay";
import {
  OUTCOME_DELAY_MS,
  OUTCOME_HOLD_MS,
  type RevealStage,
} from "@/lib/reveal";
import { OverlayFrame } from "@/components/OverlayFrame";

/** The dice a roll shows: every d20 of a check or advantage roll with the one that counts first marked, or the one die of a roll. */
function diceOf(
  event: RollEvent,
  face: DieFace,
): { face: DieFace; kept: boolean }[] {
  const breakdown =
    event.type === "check" ? event.payload.breakdown : undefined;
  if (breakdown === undefined || breakdown.rolls.length < 2)
    return [{ face, kept: true }];
  const keptIndex = breakdown.rolls.indexOf(breakdown.die);
  return breakdown.rolls.map((value, index) => ({
    face: index === keptIndex ? face : { value },
    kept: index === keptIndex,
  }));
}

/**
 * A roll over the whole table screen in its reveal `stage`: the dice tumbling, then their numbers, then the sum in
 * plain words, the number to beat and the verdict in the tone of the result.
 */
export function RollOverlay({
  event,
  stage,
}: {
  event: RollEvent;
  stage: RevealStage;
}) {
  const t = useStrings();
  const face = dieFace(event);
  if (face === undefined) return null;
  const breakdown = event.payload.breakdown;
  const rolling = stage === "rolling";
  const tone =
    breakdown !== undefined && breakdown.kind !== "dice"
      ? rollTone(breakdown)
      : undefined;
  const dc =
    breakdown !== undefined && breakdown.kind !== "dice"
      ? breakdown.dc
      : undefined;
  const reason = event.payload.reason;
  const why =
    event.type === "check"
      ? `${checkLabel(event.payload.label, t)}${reason === undefined ? "" : ` · ${reason}`}`
      : reason;
  return (
    <OverlayFrame
      durationMs={rolling ? undefined : OUTCOME_DELAY_MS + OUTCOME_HOLD_MS}
    >
      {event.type === "check" && (
        <p className="font-pixel text-[1.1em]">{event.payload.characterName}</p>
      )}
      {why !== undefined && (
        <p className="text-[1.05em] text-muted-foreground">{why}</p>
      )}
      <div className="flex items-center gap-[1em]">
        {diceOf(event, face).map(({ face: dieFaceShown, kept }, index) => (
          <D20Die
            key={index}
            face={dieFaceShown}
            animate={!rolling}
            rolling={rolling}
            className={
              kept || rolling
                ? "size-[min(12em,28dvh)]"
                : "size-[min(8em,19dvh)] opacity-35 grayscale"
            }
          />
        ))}
      </div>
      {stage === "outcome" && (
        <>
          <p className="text-[1.5em] font-bold">{eventSum(event, t)}</p>
          {dc !== undefined && (
            <p className="font-pixel text-[0.85em] text-accent">
              {t.rollOverlay.needs(dc)}
            </p>
          )}
          {tone !== undefined && (
            <p
              className={`border-[0.25em] px-[0.8em] py-[0.4em] font-pixel text-[2em] ${toneClasses[tone].border} ${toneClasses[tone].text} ${toneClasses[tone].glow}`}
            >
              {t.rollOverlay.verdict[tone]}
            </p>
          )}
        </>
      )}
    </OverlayFrame>
  );
}
