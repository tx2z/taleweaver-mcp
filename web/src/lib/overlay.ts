import type { EventRecord } from "@taleweaver/core";
import { useEffect, useState } from "react";
import type { Loadable } from "@/lib/hooks";
import { latestEvents, type Reveal, type RevealStage } from "@/lib/reveal";

/** How long the decision band stays up on a screen with a map, if no newer event takes it down. */
export const DECISION_BAND_MS = 120_000;

export type RollEvent = Extract<EventRecord, { type: "check" | "roll" }>;
export type AskEvent = Extract<EventRecord, { type: "ask" }>;

/** The roll covering the table screen, in its reveal `stage`. */
export interface Overlay {
  event: RollEvent;
  stage: RevealStage;
}

/**
 * The latest decision among `events`: the screen at rest shows it as the spotlight until a newer decision replaces it
 * or it scrolls out of the events read.
 */
export function spotlightAsk(events: Loadable<EventRecord[]>): AskEvent | undefined {
  return events.status === "ready" ? events.value.find((event) => event.type === "ask") : undefined;
}

/** The roll being revealed outside combat covers the screen through its stage and the hold of its outcome. */
export function rollOverlay({ list, current, stage }: Reveal): Overlay | undefined {
  if (current?.overlay !== true || stage === "done") return undefined;
  const event = list.find((candidate) => candidate.id === current.id);
  return event?.type === "check" || event?.type === "roll" ? { event, stage } : undefined;
}

/**
 * The decision of a screen with a map: the event shown in full when it is a decision, for `DECISION_BAND_MS` from when
 * it shows. One already stored when the screen opens has only what is left of that time since it was made.
 */
export function useShownAsk(reveal: Reveal): AskEvent | undefined {
  const { latest } = latestEvents(reveal);
  const ask = latest?.type === "ask" ? latest : undefined;
  const [openedAt] = useState(() => Date.now());
  const [expiredId, setExpiredId] = useState<string | null>(null);
  const askId = ask?.id;
  const duration =
    ask === undefined || ask.id === reveal.freshId
      ? DECISION_BAND_MS
      : Math.min(DECISION_BAND_MS, Date.parse(ask.createdAt) + DECISION_BAND_MS - openedAt);
  useEffect(() => {
    if (askId === undefined || duration <= 0) return;
    const timer = setTimeout(() => {
      setExpiredId(askId);
    }, duration);
    return () => {
      clearTimeout(timer);
    };
  }, [askId, duration]);
  return duration <= 0 || askId === expiredId ? undefined : ask;
}
