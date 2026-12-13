import { useState } from "react"
import { Button } from "@/components/ui/8bit/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/8bit/card"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/8bit/dialog"
import { loadOlderEvents, type EventRecord } from "@/lib/data"
import { EventIcon } from "@/components/Sprite"
import { D20Die } from "@/components/D20Die"
import { dieFace, eventSummary, eventText } from "@/lib/feed"
import { useEvents } from "@/lib/hooks"

const PREVIOUS_EVENTS = 4
const PAGE_SIZE = 30

const time = (event: EventRecord) => (
  <time className="block text-[0.7em] text-muted-foreground" dateTime={event.createdAt}>
    {new Date(event.createdAt).toLocaleTimeString()}
  </time>
)

/** The latest event in full, the four before it as one-liners, and a button that opens the whole history. */
export function EventFeed({ campaignId }: { campaignId: string }) {
  const events = useEvents(campaignId, PREVIOUS_EVENTS + 1)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [latest, ...previous] = events.status === "ready" ? events.value : []
  // The latest event of the first load is shown at rest; only events that arrive later tumble the die.
  const [initialId, setInitialId] = useState<string | null>()
  if (events.status === "ready" && initialId === undefined) setInitialId(latest?.id ?? null)
  const face = latest === undefined ? undefined : dieFace(latest)
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-[0.7em]">Roll feed</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {events.status === "loading" && <p>Loading the feed...</p>}
        {events.status === "error" && <p role="alert">The feed could not be loaded.</p>}
        {events.status === "ready" && latest === undefined && <p>Nothing has happened yet.</p>}
        {latest !== undefined && (
          <section
            aria-label="Latest event"
            className="flex items-center gap-3 border-2 border-foreground p-3 text-[1.15em]"
          >
            {face !== undefined && <D20Die key={latest.id} face={face} animate={latest.id !== initialId} />}
            <div>
              {time(latest)}
              <EventIcon event={latest} /> {eventText(latest)}
            </div>
          </section>
        )}
        {previous.length > 0 && (
          <ol aria-label="Previous events" className="flex flex-col gap-2">
            {previous.map((event) => (
              <li key={event.id} className="flex items-center gap-2 truncate">
                <EventIcon event={event} />
                {eventSummary(event)}
              </li>
            ))}
          </ol>
        )}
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
  if (live.status === "loading") return <p>Loading the feed...</p>
  if (live.status === "error") return <p role="alert">The feed could not be loaded.</p>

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
