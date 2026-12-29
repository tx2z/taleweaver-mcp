import type { ReadingPace } from "@taleweaver/core";
import { createContext, createElement, useState, type ReactNode } from "react";

/** What a live change is, which sets how long a shared screen holds it back. */
export type PaceKind = "roll" | "decision" | "other";

/** The delays at the normal pace, and the factor each reading pace applies to them. */
export const PACE_DELAY_MS: Record<PaceKind, number> = {
  roll: 10_000,
  other: 15_000,
  decision: 45_000,
};
export const PACE_FACTOR: Record<ReadingPace, number> = { slow: 1.5, normal: 1, fast: 0.6 };

/** One release waiting in the queue. */
export interface Held {
  cancel: () => void;
  /** Runs it now, after every release added before it. */
  releaseNow: () => void;
}

export interface PaceQueue {
  /** Applies to the releases added from now on. */
  setPace: (pace: ReadingPace) => void;
  /** Runs `release` once the delay of `kind` has passed and every release added before it has run. */
  add: (kind: PaceKind, release: () => void) => Held;
}

/** One queue of releases in the order they were added; those due together run in the same tick. */
export function createPaceQueue(): PaceQueue {
  let factor = PACE_FACTOR.normal;
  const pending: { due: number; release: () => void }[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;

  const arm = () => {
    clearTimeout(timer);
    const [next] = pending;
    // Rounded up, so that the timer never fires before the release is due.
    if (next === undefined) return;
    timer = setTimeout(flush, Math.max(0, Math.ceil(next.due - performance.now())));
  };
  const run = (count: number) => {
    for (const entry of pending.splice(0, count)) entry.release();
    arm();
  };
  const flush = () => {
    const later = pending.findIndex((entry) => entry.due > performance.now());
    run(later === -1 ? pending.length : later);
  };

  return {
    setPace: (pace) => {
      factor = PACE_FACTOR[pace];
    },
    add: (kind, release) => {
      const entry = { due: performance.now() + PACE_DELAY_MS[kind] * factor, release };
      pending.push(entry);
      if (pending.length === 1) arm();
      return {
        cancel: () => {
          const index = pending.indexOf(entry);
          if (index === -1) return;
          pending.splice(index, 1);
          if (index === 0) arm();
        },
        releaseNow: () => {
          run(pending.indexOf(entry) + 1);
        },
      };
    },
  };
}

/** The queue of the page; `null` where changes show when they arrive. */
export const PaceContext = createContext<PaceQueue | null>(null);

/** Holds back the live data read below it, in the order it arrives. */
export function PaceProvider({ children }: { children: ReactNode }) {
  const [queue] = useState(createPaceQueue);
  return createElement(PaceContext.Provider, { value: queue }, children);
}
