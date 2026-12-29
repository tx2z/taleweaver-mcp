import { useEffect, useState } from "react";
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

function useLoadable<T>(
  subscribe: (onData: (value: T) => void, onError: () => void) => Unsubscribe,
): Loadable<T> {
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
  return useLoadable((onData, onError) => watchCampaign(campaignId, onData, onError));
}

export function useCharacters(campaignId: string): Loadable<CharacterRecord[]> {
  return useLoadable((onData, onError) => watchCharacters(campaignId, onData, onError));
}

/** The latest `count` events of the campaign, newest first. */
export function useEvents(campaignId: string, count: number): Loadable<EventRecord[]> {
  return useLoadable((onData, onError) => watchEvents(campaignId, count, onData, onError));
}

/** The owner's recap number `n`, the campaign's current one when `n` is its `recapCount`. */
export function useRecap(campaignId: string, n: number): Loadable<RecapDoc | undefined> {
  return useLoadable((onData, onError) => watchRecap(campaignId, n, onData, onError));
}

/** The map in play, `undefined` until the dungeon master loads one. */
export function useMap(campaignId: string): Loadable<MapDoc | undefined> {
  return useLoadable((onData, onError) => watchMap(campaignId, onData, onError));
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
