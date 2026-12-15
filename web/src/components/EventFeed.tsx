import { useState } from "react"
import { Button } from "@/components/ui/8bit/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/8bit/card"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/8bit/dialog"
import { loadOlderEvents, type EventRecord } from "@/lib/data"
import { StatusLine } from "@/components/StatusLine"
import { EventIcon } from "@/components/Sprite"
import { D20Die } from "@/components/D20Die"
import { dieFace, eventSummary, eventText } from "@/lib/feed"
import { useEvents } from "@/lib/hooks"

const PREVIOUS_EVENTS = 4
const TABLE_PREVIOUS_EVENTS = 2
const PAGE_SIZE = 30
const NO_EVENTS = "Nothing has happened yet."

const time = (event: EventRecord) => (
  <time className="block text-[0.7em] text-muted-foreground" dateTime={event.createdAt}>
    {new Date(event.createdAt).toLocaleTimeString()}
  </time>
)

/**
 * The latest event and the `previousCount` before it. `fresh` is true only for an event that arrived after the first
 * load and is newer than every event seen so far, so removing the latest event never makes an older one look new.
 */
function useLatestEvents(campaignId: string, previousCount: number) {
  const events = useEvents(campaignId, previousCount + 1)
  const [latest, ...previous] = events.status === "ready" ? events.value : []
  const [seen, setSeen] = useState<{ newest: string; freshId: string | null }>()
  if (events.status === "ready") {
    if (seen === undefined) setSeen({ newest: latest?.createdAt ?? "", freshId: null })
    else if (latest !== undefined && latest.createdAt > seen.newest) {
      setSeen({ newest: latest.createdAt, freshId: latest.id })
    }
  }
  return { events, latest, previous, fresh: latest !== undefined && latest.id === seen?.freshId }
}

/** An event in full: the d20 when it has a roll, then its icon and text. */
function LatestEvent({
  event,
  fresh,
  withTime = false,
  className,
}: {
  event: EventRecord
  fresh: boolean
  withTime?: boolean
  className: string
}) {
  const face = dieFace(event)
  return (
    <section aria-label="Latest event" className={`flex min-w-0 items-center ${className}`}>
      {face !== undefined && <D20Die face={face} animate={fresh} />}
      <div className="min-w-0 flex-1">
        {withTime && time(event)}
        <EventIcon event={event} /> {eventText(event)}
      </div>
    </section>
  )
}

function PreviousEvents({ events, className }: { events: readonly EventRecord[]; className: string }) {
  if (events.length === 0) return null
  return (
    <ol aria-label="Previous events" className={`flex min-w-0 flex-col ${className}`}>
      {events.map((event) => (
        <li key={event.id} className="flex items-center gap-2">
          <EventIcon event={event} />
          <span className="min-w-0 truncate">{eventSummary(event)}</span>
        </li>
      ))}
    </ol>
  )
}

/** The table screen's feed: the latest event large (highlighted when it arrives live) and two one-line previous events. */
export function EventStrip({ campaignId }: { campaignId: string }) {
  const { events, latest, previous, fresh } = useLatestEvents(campaignId, TABLE_PREVIOUS_EVENTS)
  if (events.status !== "ready") return <StatusLine status={events.status} subject="the feed" />
  if (latest === undefined) return <StatusLine status="empty" subject="the feed" empty={NO_EVENTS} />
  return (
    <div className="flex min-w-0 flex-col gap-[0.4em]">
      <LatestEvent
        key={latest.id}
        event={latest}
        fresh={fresh}
        className={`gap-[0.8em] border-4 border-foreground bg-card p-[0.5em] text-[1.6em] [&>div]:truncate ${fresh ? "motion-safe:animate-event-flash" : ""}`}
      />
      <PreviousEvents events={previous} className="gap-[0.2em] short:hidden" />
    </div>
  )
}

/** The latest event in full, the four before it as one-liners, and a button that opens the whole history. */
export function EventFeed({ campaignId }: { campaignId: string }) {
  const [historyOpen, setHistoryOpen] = useState(false)
  const { events, latest, previous, fresh } = useLatestEvents(campaignId, PREVIOUS_EVENTS)
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-[0.7em]">Roll feed</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {events.status !== "ready" && <StatusLine status={events.status} subject="the feed" />}
        {events.status === "ready" && latest === undefined && (
          <StatusLine status="empty" subject="the feed" empty={NO_EVENTS} />
        )}
        {latest !== undefined && (
          <LatestEvent
            key={latest.id}
            event={latest}
            fresh={fresh}
            withTime
            className="gap-3 border-2 border-foreground p-3 text-[1.15em]"
          />
        )}
        <PreviousEvents events={previous} className="gap-2" />
        {latest !== undefined && (
          <Button
            type="button"
            size="sm"
            onClick={() => {
              setHistoryOpen(true)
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
          {historyOpen && <EventHistory campaignId={campaignId} />}
        </DialogContent>
      </Dialog>
    </Card>
  )
}

const newestFirst = (a: EventRecord, b: EventRecord): number =>
  b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id)

const withEvents = (known: ReadonlyMap<string, EventRecord>, events: readonly EventRecord[]) =>
  new Map([...known, ...events.map((event): [string, EventRecord] => [event.id, event])])

/** Every event seen so far, by id: the live latest page as it moves and the older pages read on demand. */
function EventHistory({ campaignId }: { campaignId: string }) {
  const live = useEvents(campaignId, PAGE_SIZE)
  const [seen, setSeen] = useState<ReadonlyMap<string, EventRecord>>(new Map())
  const [lastLive, setLastLive] = useState(live)
  const [olderLoaded, setOlderLoaded] = useState(false)
  const [exhausted, setExhausted] = useState(false)
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState(false)

  if (live !== lastLive) {
    setLastLive(live)
    if (live.status === "ready") setSeen(withEvents(seen, live.value))
  }
  if (live.status !== "ready") return <StatusLine status={live.status} subject="the feed" />

  const events = [...seen.values()].sort(newestFirst)
  const oldest = events.at(-1)
  const hasMore = !exhausted && oldest !== undefined && (olderLoaded || live.value.length === PAGE_SIZE)

  const loadMore = () => {
    if (oldest === undefined) return
    setLoading(true)
    setFailed(false)
    loadOlderEvents(campaignId, oldest.id, PAGE_SIZE).then(
      (page) => {
        setSeen((current) => withEvents(current, page))
        setOlderLoaded(true)
        setExhausted(page.length < PAGE_SIZE)
        setLoading(false)
      },
      () => {
        setFailed(true)
        setLoading(false)
      },
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <ol className="flex flex-col gap-3">
        {events.map((event) => (
          <li key={event.id}>
            {time(event)}
            <EventIcon event={event} /> {eventText(event)}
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
  )
}
