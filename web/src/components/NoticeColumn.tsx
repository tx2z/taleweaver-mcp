import { D20Die } from "@/components/D20Die";
import { EventIcon } from "@/components/Sprite";
import { StatusLine } from "@/components/StatusLine";
import { dieFace, eventLine, toneClasses } from "@/lib/feed";
import { useStrings } from "@/lib/i18n";
import { noticesFor } from "@/lib/notices";
import { latestEvents, type Reveal } from "@/lib/reveal";
import type { LoadedMap } from "@/lib/campaign-map";
import { mapLabels } from "@/lib/screen";

const NOTICES_SHOWN = 7;

/**
 * The table screen's column of notices, newest first: the newest is highlighted while it is fresh, older ones fade.
 * A live roll or check is revealed in stages (rolling die, total, outcome) and takes its tone colour with the outcome.
 */
export function NoticeColumn({
  reveal,
  packId,
  map,
  className = "",
}: {
  reveal: Reveal;
  packId: string;
  map: "error" | "none" | LoadedMap;
  className?: string;
}) {
  const t = useStrings();
  const { status } = reveal;
  const { latest, previous, fresh, stage } = latestEvents(reveal);
  const shown = latest === undefined ? [] : [latest, ...previous];
  const labels = mapLabels(
    packId,
    typeof map === "object" ? map.map : undefined,
    t.language,
  );
  const notices = noticesFor(shown, t, labels).slice(0, NOTICES_SHOWN);
  return (
    <aside
      aria-label={t.noticesLabel}
      className={`flex min-h-0 min-w-0 flex-col gap-[0.5em] overflow-hidden border-4 border-foreground bg-card p-[0.6em] ${className}`}
    >
      <h2 className="text-[0.7em]">{t.noticesLabel}</h2>
      {status !== "ready" && (
        <StatusLine status={status} subject={t.subjects.feed} />
      )}
      {status === "ready" && latest === undefined && (
        <StatusLine
          status="empty"
          subject={t.subjects.feed}
          empty={t.noEvents}
        />
      )}
      <ol className="flex min-h-0 flex-col gap-[0.5em] overflow-hidden">
        {notices.map((notice, index) => {
          const event = shown.find((candidate) => candidate.id === notice.id);
          const newest = index === 0 && notice.id === latest?.id;
          const revealing = newest && stage !== "outcome";
          const tone = revealing ? undefined : notice.tone;
          const face = event === undefined ? undefined : dieFace(event);
          const border =
            tone !== undefined && (newest || tone === "critical")
              ? toneClasses[tone].border
              : "border-border";
          let text = notice.text;
          if (revealing && event !== undefined) {
            const { lead, total } = eventLine(event, t);
            text = stage === "rolling" ? `${lead}...` : `${lead} · ${total}`;
          }
          return (
            <li
              key={notice.id}
              aria-label={revealing ? t.latestEvent : undefined}
              style={{ opacity: Math.max(0.4, 1 - index * 0.1) }}
              className={`flex shrink-0 items-start gap-[0.5em] border-[0.25em] p-[0.4em] ${border} ${
                newest && fresh ? "motion-safe:animate-event-flash" : ""
              }`}
            >
              {newest && face !== undefined ? (
                <D20Die
                  face={face}
                  animate={fresh && stage !== "rolling"}
                  rolling={stage === "rolling"}
                />
              ) : (
                event !== undefined && <EventIcon event={event} />
              )}
              <span
                className={`min-w-0 flex-1 break-words ${tone === undefined ? "" : toneClasses[tone].text}`}
              >
                {text}
              </span>
            </li>
          );
        })}
      </ol>
    </aside>
  );
}
