import { useState } from "react";
import { Button } from "@/components/ui/8bit/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/8bit/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/8bit/dialog";
import { loadOlderEvents, type EventRecord } from "@/lib/data";
import { StatusLine } from "@/components/StatusLine";
import { EventIcon } from "@/components/Sprite";
import { D20Die } from "@/components/D20Die";
import { dieFace, eventLine, eventSummary, eventText } from "@/lib/feed";
import { latestEvents, useReveal, type RevealStage } from "@/lib/reveal";
import { EVENTS_READ, useEvents, useStoredEvents } from "@/lib/hooks";
import { useStrings } from "@/lib/i18n";

const PREVIOUS_EVENTS = 4;
const PAGE_SIZE = 30;

const time = (event: EventRecord) => (
  <time
    className="block text-[0.7em] text-muted-foreground"
    dateTime={event.createdAt}
  >
    {new Date(event.createdAt).toLocaleTimeString()}
  </time>
);

/** An event in full: the d20 when it has a roll, then its icon and text. The `stage` of a live roll shows a rolling die, then the die, then the outcome. */
function LatestEvent({
  event,
  fresh,
  stage,
  withTime = false,
  className,
}: {
  event: EventRecord;
  fresh: boolean;
  stage: RevealStage;
  withTime?: boolean;
  className: string;
}) {
  const t = useStrings();
  const face = dieFace(event);
  const { lead, detail } = eventLine(event, t);
  const joined = (head: string) => `${head === "" ? "" : `${head}: `}${detail}`;
  let text = eventText(event, t);
  if (stage === "rolling") text = `${lead === "" ? t.rolling : lead}...`;
  else if (stage === "total") text = detail === "" ? lead : joined(lead);
  return (
    <section
      aria-label={t.latestEvent}
      className={`flex min-w-0 items-center ${className}`}
    >
      {face !== undefined && (
        <D20Die
          face={face}
          animate={fresh && stage !== "rolling"}
          rolling={stage === "rolling"}
        />
      )}
      <div className="min-w-0 flex-1">
        {withTime && time(event)}
        <EventIcon event={event} /> {text}
      </div>
    </section>
  );
}

function PreviousEvents({
  events,
  className,
}: {
  events: readonly EventRecord[];
  className: string;
}) {
  const t = useStrings();
  if (events.length === 0) return null;
  return (
    <ol
      aria-label={t.previousEvents}
      className={`flex min-w-0 flex-col ${className}`}
    >
      {events.map((event) => (
        <li key={event.id} className="flex items-center gap-2">
          <EventIcon event={event} />
          <span className="min-w-0 truncate">{eventSummary(event, t)}</span>
        </li>
      ))}
    </ol>
  );
}

/** The latest event in full, the four before it as one-liners, and a button that opens the whole history. */
export function EventFeed({ campaignId }: { campaignId: string }) {
  const [historyOpen, setHistoryOpen] = useState(false);
  const t = useStrings();
  const events = useEvents(campaignId, EVENTS_READ);
  const { latest, previous, fresh, stage } = latestEvents(useReveal(events));
  // The history reads what is stored, so it is cut at the newest event the feed has released.
  const historyUntil =
    events.paced === true && events.status === "ready"
      ? (events.value[0]?.createdAt ?? "")
      : undefined;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-[0.7em]">Roll feed</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {events.status !== "ready" && (
          <StatusLine status={events.status} subject="the feed" />
        )}
        {events.status === "ready" && latest === undefined && (
          <StatusLine status="empty" subject="the feed" empty={t.noEvents} />
        )}
        {latest !== undefined && (
          <LatestEvent
            key={latest.id}
            event={latest}
            fresh={fresh}
            stage={stage}
            withTime
            className="gap-3 border-2 border-foreground p-3 text-[1.15em]"
          />
        )}
        <PreviousEvents
          events={previous.slice(0, PREVIOUS_EVENTS)}
          className="gap-2"
        />
        {latest !== undefined && (
          <Button
            type="button"
            size="sm"
            onClick={() => {
              setHistoryOpen(true);
            }}
          >
            Show all
          </Button>
        )}
      </CardContent>
      <Dialog open={historyOpen} onOpenChange={setHistoryOpen}>
        <DialogContent
          font="normal"
          className="top-0 left-0 h-dvh max-w-none translate-x-0 translate-y-0 content-start overflow-y-auto"
        >
          <DialogHeader>
            <DialogTitle className="retro">Roll feed</DialogTitle>
            <DialogDescription>Every event, newest first.</DialogDescription>
          </DialogHeader>
          {historyOpen && (
            <EventHistory campaignId={campaignId} until={historyUntil} />
          )}
        </DialogContent>
      </Dialog>
    </Card>
  );
}

const newestFirst = (a: EventRecord, b: EventRecord): number =>
  b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id);

const withEvents = (
  known: ReadonlyMap<string, EventRecord>,
  events: readonly EventRecord[],
) =>
  new Map([
    ...known,
    ...events.map((event): [string, EventRecord] => [event.id, event]),
  ]);

/** Every event seen so far, by id: the live latest page as it moves and the older pages read on demand, up to `until`. */
function EventHistory({
  campaignId,
  until,
}: {
  campaignId: string;
  until: string | undefined;
}) {
  const t = useStrings();
  const live = useStoredEvents(campaignId, PAGE_SIZE);
  const [seen, setSeen] = useState<ReadonlyMap<string, EventRecord>>(new Map());
  const [lastLive, setLastLive] = useState(live);
  const [olderLoaded, setOlderLoaded] = useState(false);
  const [exhausted, setExhausted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  if (live !== lastLive) {
    setLastLive(live);
    if (live.status === "ready") setSeen(withEvents(seen, live.value));
  }
  if (live.status !== "ready")
    return <StatusLine status={live.status} subject="the feed" />;

  const events = [...seen.values()].sort(newestFirst);
  const oldest = events.at(-1);
  const hasMore =
    !exhausted &&
    oldest !== undefined &&
    (olderLoaded || live.value.length === PAGE_SIZE);

  const shown =
    until === undefined
      ? events
      : events.filter((event) => event.createdAt <= until);

  const loadMore = () => {
    if (oldest === undefined) return;
    setLoading(true);
    setFailed(false);
    loadOlderEvents(campaignId, oldest.id, PAGE_SIZE).then(
      (page) => {
        setSeen((current) => withEvents(current, page));
        setOlderLoaded(true);
        setExhausted(page.length < PAGE_SIZE);
        setLoading(false);
      },
      () => {
        setFailed(true);
        setLoading(false);
      },
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <ol className="flex flex-col gap-3">
        {shown.map((event) => (
          <li key={event.id}>
            {time(event)}
            <EventIcon event={event} /> {eventText(event, t)}
          </li>
        ))}
      </ol>
      {failed && <p role="alert">Older events could not be loaded.</p>}
      {hasMore && (
        <Button type="button" disabled={loading} onClick={loadMore}>
          Load more
        </Button>
      )}
    </div>
  );
}
