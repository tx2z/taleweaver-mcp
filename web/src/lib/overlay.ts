import type { EventRecord } from "@taleweaver/core";
import { useEffect, useState } from "react";
import type { Loadable } from "@/lib/hooks";
import { DECISION_OVERLAY_MS, type Reveal, type RevealStage } from "@/lib/reveal";

export type RollEvent = Extract<EventRecord, { type: "check" | "roll" }>;
export type AskEvent = Extract<EventRecord, { type: "ask" }>;

/** What covers the table screen: a roll in its reveal `stage`, or a decision. */
export type Overlay =
  { kind: "roll"; event: RollEvent; stage: RevealStage } | { kind: "ask"; event: AskEvent };

/**
 * The latest decision among `events`: the screen at rest shows it as the spotlight until a newer decision replaces it
 * or it scrolls out of the events read.
 */
export function spotlightAsk(events: Loadable<EventRecord[]>): AskEvent | undefined {
  return events.status === "ready" ? events.value.find((event) => event.type === "ask") : undefined;
}

/**
 * The overlay of a `reveal`. The roll being revealed (outside combat) covers the screen through its stage and the hold
 * of its outcome. A decision that arrives after the first load covers it once no roll is revealing, until the next
 * event arrives or its time limit passes.
 */
export function useOverlay({ list, current, stage, freshId }: Reveal): Overlay | undefined {
  const newest = list[0];
  const rollStage = current?.overlay === true && stage !== "done" ? stage : undefined;
  const revealing =
    rollStage === undefined ? undefined : list.find((event) => event.id === current?.id);
  const roll = revealing?.type === "check" || revealing?.type === "roll" ? revealing : undefined;
  const ask = newest?.type === "ask" && newest.id === freshId ? newest : undefined;
  const [expiredId, setExpiredId] = useState<string | null>(null);
  const askId = roll === undefined ? ask?.id : undefined;
  useEffect(() => {
    if (askId === undefined) return;
    const timer = setTimeout(() => {
      setExpiredId(askId);
    }, DECISION_OVERLAY_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [askId]);
  if (roll !== undefined && rollStage !== undefined)
    return { kind: "roll", event: roll, stage: rollStage };
  return ask === undefined || ask.id === expiredId ? undefined : { kind: "ask", event: ask };
}
