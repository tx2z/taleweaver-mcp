import type { ReactNode } from "react"
import {
  NO_TILE,
  cellIndex,
  revealedMask,
  revealedWindow,
  type CharacterRecord,
  type GameMap,
  type MapDoc,
  type MapWindow,
  type MapToken,
} from "@taleweaver/core"
import { Sprite } from "@/components/Sprite"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/8bit/card"
import { StatusLine } from "@/components/StatusLine"
import { useMap } from "@/lib/hooks"
import { mapFor } from "@/lib/maps"
import { creatureToken, portrait } from "@/lib/sprites"
import { tileStyle } from "@/lib/tiles"

/** How unrevealed zones look: `hidden` (table view and players) is black, `dim` (the owner) is darkened but visible. */
export type MapFog = "hidden" | "dim"

function tokenSprite(token: MapToken, characters: readonly CharacterRecord[]): number {
  if (token.kind === "creature") return creatureToken(token.sprite)
  const sheet = characters.find((character) => character.id === token.characterId)?.sheet
  return portrait(sheet?.species.id ?? "", sheet?.class ?? "")
}

interface LoadedMap {
  map: GameMap
  state: MapDoc
}

/** The campaign's map in real time: `loading` and `error` until it is read, `none` when no known map is in play. */
function useCampaignMap(campaignId: string): "loading" | "error" | "none" | LoadedMap {
  const loaded = useMap(campaignId)
  if (loaded.status !== "ready") return loaded.status
  const map = loaded.value === undefined ? undefined : mapFor(loaded.value.packId, loaded.value.mapId)
  return loaded.value === undefined || map === undefined ? "none" : { map, state: loaded.value }
}

/** The map of the campaign in a card; renders nothing until a map is loaded. */
export function MapPanel({
  campaignId,
  characters,
  fog,
}: {
  campaignId: string
  characters: readonly CharacterRecord[]
  fog: MapFog
}) {
  const loaded = useCampaignMap(campaignId)
  if (typeof loaded === "string") return null
  return <MapView map={loaded.map} state={loaded.state} characters={characters} fog={fog} />
}

/**
 * The table screen's map: only the revealed part of the map, scaled to fit its `container-type: size` parent with a
 * whole number of pixels per cell.
 * Renders `fallback` when no map is in play.
 */
export function MapScreen({
  campaignId,
  characters,
  fallback,
}: {
  campaignId: string
  characters: readonly CharacterRecord[]
  fallback: ReactNode
}) {
  const loaded = useCampaignMap(campaignId)
  if (loaded === "loading") return null
  if (loaded === "error") return <StatusLine status="error" subject="the map" />
  if (loaded === "none") return fallback
  const { map, state } = loaded
  const window = revealedWindow(map, revealedMask(map, state.revealedZones))
  return (
    <div
      style={{
        width: `round(down, min(100cqw, 100cqh * ${String(window.width / window.height)}), ${String(window.width)}px)`,
      }}
    >
      <MapGrid map={map} state={state} characters={characters} fog="hidden" window={window} />
    </div>
  )
}

export function MapView({
  map,
  state,
  characters,
  fog,
}: {
  map: GameMap
  state: MapDoc
  characters: readonly CharacterRecord[]
  fog: MapFog
}) {
  const tokens = visibleTokens(map, state, fog)
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-[0.7em]">Map</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <MapGrid
          map={map}
          state={state}
          characters={characters}
          fog={fog}
          window={{ x: 0, y: 0, width: map.width, height: map.height }}
        />
        {tokens.length > 0 && (
          <ul aria-label="Tokens" className="flex flex-wrap gap-x-4 gap-y-1">
            {tokens.map((token) => (
              <li key={token.id} className="flex items-center gap-1">
                <Sprite tile={tokenSprite(token, characters)} />
                {token.label}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}

function visibleTokens(map: GameMap, state: MapDoc, fog: MapFog): MapToken[] {
  const revealed = revealedMask(map, state.revealedZones)
  return state.tokens.filter((token) => fog === "dim" || revealed[cellIndex(map, token.x, token.y)] === true)
}

/** The cells of `window` and the tokens on them; it fills the width of its parent and keeps the window's aspect ratio. */
function MapGrid({
  map,
  state,
  characters,
  fog,
  window: win,
}: {
  map: GameMap
  state: MapDoc
  characters: readonly CharacterRecord[]
  fog: MapFog
  window: MapWindow
}) {
  const revealed = revealedMask(map, state.revealedZones)
  const isRevealed = (x: number, y: number) => revealed[cellIndex(map, x, y)] === true
  const tokens = visibleTokens(map, state, fog)
  const cellFog = (index: number) => (revealed[index] === true ? "visible" : fog === "dim" ? "dim" : "hidden")

  return (
    <div className="relative w-full">
      <div
        role="img"
        aria-label="Map grid"
        className="grid w-full"
        style={{ gridTemplateColumns: `repeat(${String(win.width)}, minmax(0, 1fr))` }}
      >
        {map.floor.map((_, index) => {
          const x = index % map.width
          const y = Math.floor(index / map.width)
          if (x < win.x || x >= win.x + win.width || y < win.y || y >= win.y + win.height) return null
          const shown = cellFog(index)
          const tiles =
            shown === "hidden"
              ? []
              : [map.decor[index], map.walls[index], map.floor[index]].flatMap((tile) =>
                  tile === undefined || tile === NO_TILE ? [] : [tile],
                )
          return (
            <div
              key={index}
              data-fog={shown}
              data-tiles={tiles.join(",")}
              className={`aspect-square bg-black [image-rendering:pixelated] ${shown === "dim" ? "brightness-[0.35]" : ""}`}
              style={tiles.length === 0 ? undefined : tileStyle(tiles)}
            />
          )
        })}
      </div>
      {tokens.map((token) => (
        <div
          key={token.id}
          role="img"
          aria-label={token.label}
          title={token.label}
          data-slot="map-token"
          data-tile={tokenSprite(token, characters)}
          className={`absolute aspect-square [image-rendering:pixelated] ${isRevealed(token.x, token.y) ? "" : "opacity-40"}`}
          style={{
            ...tileStyle([tokenSprite(token, characters)]),
            left: `${String(((token.x - win.x) / win.width) * 100)}%`,
            top: `${String(((token.y - win.y) / win.height) * 100)}%`,
            width: `${String(100 / win.width)}%`,
          }}
        />
      ))}
    </div>
  )
}
