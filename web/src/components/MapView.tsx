import {
  NO_TILE,
  cellIndex,
  revealedMask,
  type CharacterRecord,
  type GameMap,
  type MapDoc,
  type MapToken,
} from "@taleweaver/core"
import { Sprite } from "@/components/Sprite"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/8bit/card"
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

/** The map of the campaign in real time; renders nothing until a map is loaded. */
export function MapPanel({
  campaignId,
  characters,
  fog,
}: {
  campaignId: string
  characters: readonly CharacterRecord[]
  fog: MapFog
}) {
  const state = useMap(campaignId)
  if (state.status !== "ready" || state.value === undefined) return null
  const map = mapFor(state.value.packId, state.value.mapId)
  if (map === undefined) return null
  return <MapView map={map} state={state.value} characters={characters} fog={fog} />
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
  const revealed = revealedMask(map, state.revealedZones)
  const isRevealed = (x: number, y: number) => revealed[cellIndex(map, x, y)] === true
  const tokens = state.tokens.filter((token) => fog === "dim" || isRevealed(token.x, token.y))
  const cellFog = (index: number) => (revealed[index] === true ? "visible" : fog === "dim" ? "dim" : "hidden")

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-[0.7em]">Map</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="relative w-full">
          <div
            role="img"
            aria-label="Map grid"
            className="grid w-full"
            style={{ gridTemplateColumns: `repeat(${String(map.width)}, minmax(0, 1fr))` }}
          >
            {map.floor.map((_, index) => {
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
                left: `${String((token.x / map.width) * 100)}%`,
                top: `${String((token.y / map.height) * 100)}%`,
                width: `${String(100 / map.width)}%`,
              }}
            />
          ))}
        </div>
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
