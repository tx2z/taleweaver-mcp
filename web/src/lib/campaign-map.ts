import type { GameMap, MapDoc } from "@taleweaver/core";
import { useMap } from "@/lib/hooks";
import { mapFor } from "@/lib/maps";

export interface LoadedMap {
  map: GameMap;
  state: MapDoc;
}

/** The campaign's map in real time: `loading` and `error` until it is read, `none` when no known map is in play. */
export function useCampaignMap(campaignId: string): "loading" | "error" | "none" | LoadedMap {
  const loaded = useMap(campaignId);
  if (loaded.status !== "ready") return loaded.status;
  const map =
    loaded.value === undefined ? undefined : mapFor(loaded.value.packId, loaded.value.mapId);
  return loaded.value === undefined || map === undefined ? "none" : { map, state: loaded.value };
}
