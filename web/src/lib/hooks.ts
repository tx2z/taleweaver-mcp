import { useContext, useEffect, useState } from "react";
import { PaceContext, type Held, type PaceKind, type PaceQueue } from "./pace";
import { isAppRoll } from "./reveal";
import {
  watchCampaign,
  watchCharacters,
  watchEvents,
  watchInvites,
  watchMap,
  watchMemberCount,
  watchMembership,
  watchRecap,
  watchOwnerCampaigns,
  watchUser,
  type CampaignRecord,
  type CharacterRecord,
  type EventRecord,
  type InviteRecord,
  type MapDoc,
  type PlayerDoc,
  type RecapDoc,
  type Unsubscribe,
  type User,
} from "./data";

/** `loading` until the first value; the component using a hook is remounted (`key`) when its input changes. */
export type Loadable<T> =
  { status: "loading" } | { status: "error" } | { status: "ready"; value: T };

type Subscribe<T> = (onData: (value: T) => void, onError: () => void) => Unsubscribe;

/** The releases one subscription has waiting in `queue`. */
function waitingIn(queue: PaceQueue) {
  const waiting = new Set<Held>();
  return {
    add: (kind: PaceKind, release: () => void): Held => {
      const held = queue.add(kind, () => {
        waiting.delete(held);
        release();
      });
      waiting.add(held);
      return held;
    },
    drop: () => {
      for (const held of waiting) held.cancel();
      waiting.clear();
    },
  };
}

/**
 * `subscribe` with every value after the first released by `queue` as an `other` change. Errors are not held back.
 * Without a queue it is `subscribe` itself.
 */
function paced<T>(queue: PaceQueue | null, subscribe: Subscribe<T>): Subscribe<T> {
  if (queue === null) return subscribe;
  return (onData, onError) => {
    const waiting = waitingIn(queue);
    let first = true;
    const unsubscribe = subscribe(
      (value) => {
        if (first) {
          first = false;
          onData(value);
          return;
        }
        waiting.add("other", () => {
          onData(value);
        });
      },
      () => {
        waiting.drop();
        onError();
      },
    );
    return () => {
      waiting.drop();
      unsubscribe();
    };
  };
}

/** Like `paced`, but only a change of scene is held back; the rest of the campaign, its reading pace included, is live. */
function pacedScene(
  queue: PaceQueue | null,
  subscribe: Subscribe<CampaignRecord | undefined>,
): Subscribe<CampaignRecord | undefined> {
  if (queue === null) return subscribe;
  return (onData, onError) => {
    const waiting = waitingIn(queue);
    let latest: CampaignRecord | undefined;
    let shown = "";
    const forget = () => {
      latest = undefined;
      waiting.drop();
    };
    const unsubscribe = subscribe(
      (value) => {
        if (value === undefined) {
          forget();
          onData(value);
          return;
        }
        const previous = latest;
        latest = value;
        queue.setPace(value.readingPace);
        if (previous === undefined) shown = value.currentScene;
        else if (value.currentScene !== previous.currentScene) {
          const scene = value.currentScene;
          waiting.add("other", () => {
            shown = scene;
            if (latest !== undefined) onData({ ...latest, currentScene: scene });
          });
        }
        onData({ ...value, currentScene: shown });
      },
      () => {
        forget();
        onError();
      },
    );
    return () => {
      forget();
      unsubscribe();
    };
  };
}

function eventKind(event: EventRecord): PaceKind {
  if (event.type === "check" || event.type === "roll") return "roll";
  return event.type === "ask" ? "decision" : "other";
}

interface ShownEvents {
  events: EventRecord[];
  tumbling?: EventRecord | undefined;
}

/**
 * The events of `subscribe`, newest first, with each one that arrives after the first value held back on its own,
 * oldest first. A decision still held when a newer event arrives has been answered, so it is released at once.
 * `tumbling` is the oldest app roll still held that is newer than every event shown.
 */
function pacedEvents(
  queue: PaceQueue | null,
  subscribe: Subscribe<EventRecord[]>,
): Subscribe<ShownEvents> {
  return (onData, onError) => {
    if (queue === null)
      return subscribe((events) => {
        onData({ events });
      }, onError);
    const waiting = waitingIn(queue);
    const known = new Set<string>();
    const held = new Set<string>();
    let latest: EventRecord[] | undefined;
    let decision: { event: EventRecord; release: Held } | undefined;
    const emit = () => {
      const events = (latest ?? []).filter((event) => !held.has(event.id));
      const shownUntil = events[0]?.createdAt ?? "";
      const tumbling = latest?.findLast(
        (event) => held.has(event.id) && event.createdAt > shownUntil && isAppRoll(event),
      );
      onData({ events, tumbling });
    };
    const unsubscribe = subscribe(
      (events) => {
        const arrived = latest === undefined ? [] : events.filter(({ id }) => !known.has(id));
        for (const { id } of events) known.add(id);
        for (const { id } of arrived) held.add(id);
        latest = events;
        for (const event of arrived.reverse()) {
          if (decision !== undefined && event.createdAt > decision.event.createdAt)
            decision.release.releaseNow();
          const release = waiting.add(eventKind(event), () => {
            held.delete(event.id);
            if (decision?.event.id === event.id) decision = undefined;
            emit();
          });
          if (event.type === "ask") decision = { event, release };
        }
        emit();
      },
      () => {
        waiting.drop();
        onError();
      },
    );
    return () => {
      waiting.drop();
      unsubscribe();
    };
  };
}

function useLoadable<T>(subscribe: Subscribe<T>): Loadable<T> {
  const [state, setState] = useState<Loadable<T>>({ status: "loading" });
  const [subscribeOnce] = useState(() => subscribe);
  useEffect(
    () =>
      subscribeOnce(
        (value) => {
          setState({ status: "ready", value });
        },
        () => {
          setState({ status: "error" });
        },
      ),
    [subscribeOnce],
  );
  return state;
}

/** The signed-in user, `null` when signed out, `loading` until Firebase has restored the session. */
export function useUser(): Loadable<User | null> {
  return useLoadable((onData, onError) => watchUser(onData, onError));
}

export function useOwnerCampaigns(ownerUid: string): Loadable<CampaignRecord[]> {
  return useLoadable((onData, onError) => watchOwnerCampaigns(ownerUid, onData, onError));
}

export function useCampaign(campaignId: string): Loadable<CampaignRecord | undefined> {
  const queue = useContext(PaceContext);
  return useLoadable(
    pacedScene(queue, (onData, onError) => watchCampaign(campaignId, onData, onError)),
  );
}

export function useCharacters(campaignId: string): Loadable<CharacterRecord[]> {
  const queue = useContext(PaceContext);
  return useLoadable(
    paced(queue, (onData, onError) => watchCharacters(campaignId, onData, onError)),
  );
}

/** The events a screen shows. On a paced page `tumbling` is the app roll waiting to land next. */
export type EventsFeed = Loadable<EventRecord[]> & {
  paced?: boolean;
  tumbling?: EventRecord | undefined;
};

/** How many events a screen reads; token moves have no notice, so more are read than shown. */
export const EVENTS_READ = 20;

/** The latest `count` events of the campaign, newest first. */
export function useEvents(campaignId: string, count: number): EventsFeed {
  const queue = useContext(PaceContext);
  const feed = useLoadable(
    pacedEvents(queue, (onData, onError) => watchEvents(campaignId, count, onData, onError)),
  );
  const isPaced = queue !== null;
  if (feed.status !== "ready") return { ...feed, paced: isPaced };
  const { events, tumbling } = feed.value;
  return { status: "ready", value: events, paced: isPaced, tumbling };
}

/** The latest `count` events as stored, never held back. */
export function useStoredEvents(campaignId: string, count: number): Loadable<EventRecord[]> {
  return useLoadable((onData, onError) => watchEvents(campaignId, count, onData, onError));
}

/** The owner's recap number `n`, the campaign's current one when `n` is its `recapCount`. */
export function useRecap(campaignId: string, n: number): Loadable<RecapDoc | undefined> {
  return useLoadable((onData, onError) => watchRecap(campaignId, n, onData, onError));
}

/** The map in play, `undefined` until the dungeon master loads one. */
export function useMap(campaignId: string): Loadable<MapDoc | undefined> {
  const queue = useContext(PaceContext);
  return useLoadable(paced(queue, (onData, onError) => watchMap(campaignId, onData, onError)));
}

/** The campaign's invites as the owner sees them: none, or the current one. */
export function useInvites(campaignId: string): Loadable<InviteRecord[]> {
  return useLoadable((onData, onError) => watchInvites(campaignId, onData, onError));
}

/** The player's membership of the campaign, `undefined` when they have not joined or were removed. */
export function useMembership(campaignId: string, uid: string): Loadable<PlayerDoc | undefined> {
  return useLoadable((onData, onError) => watchMembership(campaignId, uid, onData, onError));
}

/** How many players joined the campaign. */
export function useMemberCount(campaignId: string): Loadable<number> {
  return useLoadable((onData, onError) => watchMemberCount(campaignId, onData, onError));
}
