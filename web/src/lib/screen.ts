import { localizedName, zonesAt, type GameMap } from "@taleweaver/core"
import type { LoadedMap, useCampaignMap } from "@/lib/campaign-map"

/** What the table screen shows: the fight in progress (`combat`), the map in play (`scene`) or the party's full cards (`rest`). */
export type ScreenMode = "combat" | "scene" | "rest"

/**
 * The mode of the table screen, by priority: combat (a loaded map with a combat), then scene, then rest. A map that
 * failed to load still takes the `scene` area.
 */
export function screenMode(map: Exclude<ReturnType<typeof useCampaignMap>, "loading">): ScreenMode {
  if (map === "none") return "rest"
  return inCombat(map) ? "combat" : "scene"
}

/** Whether the map in play has a combat running. */
export const inCombat = (map: Exclude<ReturnType<typeof useCampaignMap>, "loading">): boolean =>
  typeof map === "object" && map.state.combat !== undefined

/** The name of the zone called `name` in `map`, in the language code `language`; `name` itself for a zone the map lacks. */
export function zoneLabel(map: GameMap, name: string, language: string): string {
  const zone = map.zones.find((candidate) => candidate.name === name)
  return zone === undefined ? name : localizedName(zone, language)
}

/** The names of the zones the party's character tokens stand in, in token order, without repeats, in the language code `language`. */
export function partyZones({ map, state }: LoadedMap, language: string): string[] {
  const names = state.tokens
    .filter((token) => token.kind === "character")
    .flatMap((token) => zonesAt(map, token.x, token.y).map((zone) => localizedName(zone, language)))
  return [...new Set(names)]
}
