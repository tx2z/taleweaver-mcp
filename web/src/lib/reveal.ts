import type { EventRecord } from "@taleweaver/core";
import { useEffect, useState } from "react";
import type { EventsFeed, Loadable } from "@/lib/hooks";
import { dieFace } from "@/lib/feed";

/** How long a live roll tumbles before its die and total show, and how long after that its outcome shows. */
export const ROLL_DURATION_MS = 2000;
export const OUTCOME_DELAY_MS = 1500;
/** How long a revealed outcome stays up before newer events can replace it. */
export const OUTCOME_HOLD_MS = 3000;

export type RevealStage = "rolling" | "total" | "outcome";

/** The roll being revealed. `skipRolling` and `overlay` are fixed when its reveal starts. */
interface Revealing {
  id: string;
  /** The reveal starts at the number: a physical roll, or one already held back by a paced page. */
  skipRolling: boolean;
  /** Whether the full-screen overlay shows this roll. */
  overlay: boolean;
}

/** The one reveal of the newest events: the roll in its stage, which events are fresh, and the events themselves. */
export interface Reveal {
  /** The events read, newest first. */
  list: EventRecord[];
  status: Loadable<EventRecord[]>["status"];
  /** The newest event that arrived after the first load. */
  freshId: string | null;
  current: Revealing | null;
  /** `done` once the outcome has been held, or when no roll is revealing. */
  stage: RevealStage | "done";
}

/**
 * The stage of the reveal of `current`: `rolling`, then `total` after the roll duration, `outcome` after the outcome
 * delay and `done` after the hold; `done` without a `current`. With `skipRolling` it starts at `total`.
 */
function useStage(current: Revealing | null): RevealStage | "done" {
  const id = current?.id ?? null;
  const skipRolling = current?.skipRolling ?? false;
  const initial: RevealStage | "done" = id === null ? "done" : skipRolling ? "total" : "rolling";
  const [state, setState] = useState<{ id: string | null; stage: RevealStage | "done" }>({
    id,
    stage: initial,
  });
  if (state.id !== id) setState({ id, stage: initial });
  useEffect(() => {
    if (id === null) return;
    const start = skipRolling ? 0 : ROLL_DURATION_MS;
    const timers = [
      ...(skipRolling
        ? []
        : [
            setTimeout(() => {
              setState({ id, stage: "total" });
            }, start),
          ]),
      setTimeout(() => {
        setState({ id, stage: "outcome" });
      }, start + OUTCOME_DELAY_MS),
      setTimeout(
        () => {
          setState({ id, stage: "done" });
        },
        start + OUTCOME_DELAY_MS + OUTCOME_HOLD_MS,
      ),
    ];
    return () => {
      timers.forEach(clearTimeout);
    };
  }, [id, skipRolling]);
  return state.id === id ? state.stage : initial;
}

const isPhysicalRoll = (event: EventRecord): boolean =>
  (event.type === "check" || event.type === "roll") && event.payload.physical === true;

/** A roll with a die that the app rolled, so a screen can tumble it. */
export const isAppRoll = (event: EventRecord): boolean =>
  dieFace(event) !== undefined && !isPhysicalRoll(event);

/**
 * The reveal of `events` (newest first). A roll or check that arrives after the first load, and is newer than every
 * event seen so far, is revealed in stages; when it ends, the newest event is revealed next if it is another roll.
 * On a paced page the `tumbling` roll, while no other roll is revealing, heads the list in its `rolling` stage, and a
 * released roll starts at its number.
 * `inCombat` keeps a roll out of the overlay, since the combat screen shows it; it counts when the roll starts
 * tumbling, or else when its reveal starts.
 */
export function useReveal(events: EventsFeed, inCombat = false): Reveal {
  const list = events.status === "ready" ? events.value : [];
  const newest = list[0];
  const [seen, setSeen] = useState<{
    newest: string;
    freshId: string | null;
    current: Revealing | null;
  }>();
  const stage = useStage(seen?.current ?? null);
  const [tumbled, setTumbled] = useState<{ id: string; overlay: boolean }>();
  const reveal = (event: EventRecord): Revealing => ({
    id: event.id,
    skipRolling: events.paced === true || isPhysicalRoll(event),
    overlay: tumbled?.id === event.id ? tumbled.overlay : !inCombat,
  });
  let starting = false;
  if (events.status === "ready") {
    if (seen === undefined)
      setSeen({ newest: newest?.createdAt ?? "", freshId: null, current: null });
    else if (newest !== undefined && newest.createdAt > seen.newest) {
      // Events released together can bring several rolls: the one that was tumbling, the oldest, lands first.
      const candidates = events.paced === true ? list : [newest];
      const rolls = candidates.filter(
        (event) => event.createdAt > seen.newest && dieFace(event) !== undefined,
      );
      const rolled = rolls.findLast(isAppRoll) ?? rolls[0];
      const current = seen.current ?? (rolled === undefined ? null : reveal(rolled));
      starting = current !== null;
      setSeen({ newest: newest.createdAt, freshId: newest.id, current });
    } else if (seen.current !== null && stage === "done") {
      const held =
        newest?.id === seen.freshId &&
        newest.id !== seen.current.id &&
        dieFace(newest) !== undefined;
      starting = held;
      setSeen({ ...seen, current: held ? reveal(newest) : null });
    }
  }
  const { tumbling } = events;
  if (tumbling !== undefined && stage === "done" && !starting) {
    const overlay = tumbled?.id === tumbling.id ? tumbled.overlay : !inCombat;
    if (tumbled?.id !== tumbling.id) setTumbled({ id: tumbling.id, overlay });
    return {
      list: [tumbling, ...list],
      status: events.status,
      freshId: tumbling.id,
      current: { id: tumbling.id, skipRolling: false, overlay },
      stage: "rolling",
    };
  }
  return {
    list,
    status: events.status,
    freshId: seen?.freshId ?? null,
    current: seen?.current ?? null,
    stage,
  };
}

/**
 * The event to show in full and the events after it. `fresh` is true only for an event that arrived after the first
 * load and is newer than every event seen so far. A roll being revealed stays the event shown in full, holding newer
 * events back, until its outcome has been held.
 */
export function latestEvents({ list, current, stage, freshId }: Reveal) {
  const revealing =
    current === null || stage === "done"
      ? undefined
      : list.find((event) => event.id === current.id);
  const latest = revealing ?? list[0];
  const previous = latest === undefined ? [] : list.slice(list.indexOf(latest) + 1);
  const fresh = latest !== undefined && (latest.id === freshId || latest.id === current?.id);
  return {
    latest,
    previous,
    fresh,
    stage: revealing === undefined || stage === "done" ? "outcome" : stage,
  };
}
