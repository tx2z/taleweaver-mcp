import type { EventRecord } from "@taleweaver/core";
import { useEffect, useState } from "react";
import type { Loadable } from "@/lib/hooks";
import { dieFace } from "@/lib/feed";

/** How long a live roll tumbles before its die and total show, and how long after that its outcome shows. */
export const ROLL_DURATION_MS = 2000;
export const OUTCOME_DELAY_MS = 1500;
/** How long a revealed outcome stays up before newer events can replace it. */
export const OUTCOME_HOLD_MS = 3000;
/** The whole reveal of a rolled die, from tumbling to the end of the outcome's hold. */
export const ROLL_REVEAL_MS = ROLL_DURATION_MS + OUTCOME_DELAY_MS + OUTCOME_HOLD_MS;
/** How long the full-screen decision stays up, from when it opens, if no newer event takes it down. */
export const DECISION_OVERLAY_MS = 120_000;

export type RevealStage = "rolling" | "total" | "outcome";

/** The roll being revealed. `physical` and `overlay` are fixed when its reveal starts. */
interface Revealing {
  id: string;
  /** The player's own die values were used, so the player already knows the number. */
  physical: boolean;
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
 * delay and `done` after the hold; `done` without a `current`. A `physical` roll starts at `total`.
 */
function useStage(current: Revealing | null): RevealStage | "done" {
  const id = current?.id ?? null;
  const physical = current?.physical ?? false;
  const initial: RevealStage | "done" = id === null ? "done" : physical ? "total" : "rolling";
  const [state, setState] = useState<{ id: string | null; stage: RevealStage | "done" }>({
    id,
    stage: initial,
  });
  if (state.id !== id) setState({ id, stage: initial });
  useEffect(() => {
    if (id === null) return;
    const start = physical ? 0 : ROLL_DURATION_MS;
    const timers = [
      ...(physical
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
  }, [id, physical]);
  return state.id === id ? state.stage : initial;
}

const isPhysicalRoll = (event: EventRecord): boolean =>
  (event.type === "check" || event.type === "roll") && event.payload.physical === true;

/**
 * The reveal of `events` (newest first). A roll or check that arrives after the first load, and is newer than every
 * event seen so far, is revealed in stages; while it reveals, the newest newer roll waits and is revealed next.
 * `inCombat` keeps a roll that starts revealing out of the overlay, since the combat screen shows it.
 */
export function useReveal(events: Loadable<EventRecord[]>, inCombat = false): Reveal {
  const list = events.status === "ready" ? events.value : [];
  const newest = list[0];
  const [seen, setSeen] = useState<{
    newest: string;
    freshId: string | null;
    current: Revealing | null;
  }>();
  const stage = useStage(seen?.current ?? null);
  const reveal = (event: EventRecord): Revealing => ({
    id: event.id,
    physical: isPhysicalRoll(event),
    overlay: !inCombat,
  });
  if (events.status === "ready") {
    if (seen === undefined)
      setSeen({ newest: newest?.createdAt ?? "", freshId: null, current: null });
    else if (newest !== undefined && newest.createdAt > seen.newest) {
      const current = seen.current ?? (dieFace(newest) === undefined ? null : reveal(newest));
      setSeen({ newest: newest.createdAt, freshId: newest.id, current });
    } else if (seen.current !== null && stage === "done") {
      const held =
        newest?.id === seen.freshId &&
        newest.id !== seen.current.id &&
        dieFace(newest) !== undefined;
      setSeen({ ...seen, current: held ? reveal(newest) : null });
    }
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
