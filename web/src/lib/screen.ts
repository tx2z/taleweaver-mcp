import {
  localizedName,
  revealedMask,
  revealedWindow,
  zonesAt,
  type GameMap,
  type MapWindow,
} from "@taleweaver/core";
import type { LoadedMap, useCampaignMap } from "@/lib/campaign-map";
import { mapFor } from "@/lib/maps";
import type { MapLabels } from "@/lib/notices";

/** What the table screen shows: the fight in progress (`combat`), the map in play (`scene`) or the party's full cards (`rest`). */
export type ScreenMode = "combat" | "scene" | "rest";

/**
 * The mode of the table screen, by priority: combat (a loaded map with a combat), then scene, then rest. A map that
 * failed to load still takes the `scene` area.
 */
export function screenMode(map: Exclude<ReturnType<typeof useCampaignMap>, "loading">): ScreenMode {
  if (map === "none") return "rest";
  return inCombat(map) ? "combat" : "scene";
}

/** Whether the map in play has a combat running. */
export const inCombat = (map: Exclude<ReturnType<typeof useCampaignMap>, "loading">): boolean =>
  typeof map === "object" && map.state.combat !== undefined;

/** The name of the zone called `name` in `map`, in the language code `language`; `name` itself for a zone the map lacks. */
export function zoneLabel(map: GameMap, name: string, language: string): string {
  const zone = map.zones.find((candidate) => candidate.name === name);
  return zone === undefined ? name : localizedName(zone, language);
}

/** The name of the map `mapId`, in the language code `language`; the map id for a map without a name. */
export const mapName = (map: GameMap, mapId: string, language: string): string =>
  localizedName({ name: map.name ?? mapId, names: map.names }, language);

/**
 * The names the notices show for the maps and zones of map events of the pack `packId`: an event's zones belong to
 * its own map, and to `current` (the map in play) when the event has none.
 */
export const mapLabels = (
  packId: string,
  current: GameMap | undefined,
  language: string,
): MapLabels => ({
  zone: (zone, mapId) => {
    const map = mapId === undefined ? current : mapFor(packId, mapId);
    return map === undefined ? zone : zoneLabel(map, zone, language);
  },
  map: (mapId) => {
    const map = mapFor(packId, mapId);
    return map === undefined ? mapId : mapName(map, mapId, language);
  },
});

/** The names of the zones the party's character tokens stand in, in token order, without repeats, in the language code `language`. */
export function partyZones({ map, state }: LoadedMap, language: string): string[] {
  const names = state.tokens
    .filter((token) => token.kind === "character")
    .flatMap((token) =>
      zonesAt(map, token.x, token.y).map((zone) => localizedName(zone, language)),
    );
  return [...new Set(names)];
}

/** The part of the map the scene shows: around the revealed zones the party stands in, or around every revealed zone when it stands in none. */
export function sceneWindow({ map, state }: LoadedMap): MapWindow {
  const partyZones = state.tokens
    .filter((token) => token.kind === "character")
    .flatMap((token) => zonesAt(map, token.x, token.y).map((zone) => zone.name));
  const here = state.revealedZones.filter((name) => partyZones.includes(name));
  return revealedWindow(map, revealedMask(map, here.length > 0 ? here : state.revealedZones));
}
