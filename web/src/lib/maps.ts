import { MAP_PATH_PATTERN, parseGameMap, type GameMap } from "@taleweaver/core";
import packJson from "virtual:pack-maps";

const cache = new Map<string, GameMap | undefined>();

/** The validated map `mapId` of the pack, or `undefined` when there is none or it is invalid (reported on the console). */
export function mapFor(packId: string, mapId: string): GameMap | undefined {
  const key = `${packId}/${mapId}`;
  if (!cache.has(key)) {
    const files = Object.entries(packJson[packId] ?? {});
    const raw = files.find(([path]) => MAP_PATH_PATTERN.exec(path)?.[1] === mapId)?.[1];
    const parsed = raw === undefined ? undefined : parseGameMap(raw);
    if (parsed?.ok === false) console.error(`Invalid map ${key}: ${parsed.error.message}`);
    cache.set(key, parsed?.ok === true ? parsed.value : undefined);
  }
  return cache.get(key);
}
