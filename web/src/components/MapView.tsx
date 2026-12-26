import {
  NO_TILE,
  cellIndex,
  resolveTile,
  revealedMask,
  type CharacterRecord,
  type GameMap,
  type MapDoc,
  type MapWindow,
  type MapToken,
} from "@taleweaver/core";
import { Sprite } from "@/components/Sprite";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/8bit/card";
import { StatusLine } from "@/components/StatusLine";
import { useStrings } from "@/lib/i18n";
import { sceneWindow } from "@/lib/screen";
import { useCampaignMap } from "@/lib/campaign-map";
import { sideRing, tokenSprite } from "@/lib/sprites";
import { tileStyle } from "@/lib/tiles";

/** How unrevealed zones look: `hidden` (table view and players) is black, `dim` (the owner) is darkened but visible. */
export type MapFog = "hidden" | "dim";

/** The map of the campaign in a card; renders nothing until a map is loaded. */
export function MapPanel({
  campaignId,
  characters,
  fog,
}: {
  campaignId: string;
  characters: readonly CharacterRecord[];
  fog: MapFog;
}) {
  const loaded = useCampaignMap(campaignId);
  if (typeof loaded === "string") return null;
  return (
    <MapView
      map={loaded.map}
      state={loaded.state}
      characters={characters}
      fog={fog}
    />
  );
}

/**
 * The table screen's map: only the part of the map around the party's zone (or `focus`), scaled to fit its `container-type: size` parent with a
 * whole number of pixels per cell. `loaded` is the result of `useCampaignMap`; nothing is drawn until a map is loaded.
 */
export function MapScreen({
  loaded,
  characters,
  focus,
}: {
  loaded: ReturnType<typeof useCampaignMap>;
  characters: readonly CharacterRecord[];
  /** The part of the map to show instead of the one around the party. */
  focus?: MapWindow;
}) {
  const t = useStrings();
  if (loaded === "error")
    return <StatusLine status="error" subject={t.subjects.map} />;
  if (typeof loaded === "string") return null;
  const { map, state } = loaded;
  const window = focus ?? sceneWindow(loaded);
  return (
    <div
      style={{
        width: `round(down, min(100cqw, 100cqh * ${String(window.width / window.height)}), ${String(window.width)}px)`,
      }}
    >
      <MapGrid
        map={map}
        state={state}
        characters={characters}
        fog="hidden"
        window={window}
      />
    </div>
  );
}

export function MapView({
  map,
  state,
  characters,
  fog,
}: {
  map: GameMap;
  state: MapDoc;
  characters: readonly CharacterRecord[];
  fog: MapFog;
}) {
  const tokens = visibleTokens(map, state, fog);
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
  );
}

function visibleTokens(map: GameMap, state: MapDoc, fog: MapFog): MapToken[] {
  const revealed = revealedMask(map, state.revealedZones);
  return state.tokens.filter(
    (token) =>
      fog === "dim" || revealed[cellIndex(map, token.x, token.y)] === true,
  );
}

/** The cells of `window` and the tokens on them; it fills the width of its parent and keeps the window's aspect ratio. */
function MapGrid({
  map,
  state,
  characters,
  fog,
  window: win,
}: {
  map: GameMap;
  state: MapDoc;
  characters: readonly CharacterRecord[];
  fog: MapFog;
  window: MapWindow;
}) {
  const t = useStrings();
  const revealed = revealedMask(map, state.revealedZones);
  const isRevealed = (x: number, y: number) =>
    revealed[cellIndex(map, x, y)] === true;
  const tokens = visibleTokens(map, state, fog);
  const cellFog = (index: number) =>
    revealed[index] === true ? "visible" : fog === "dim" ? "dim" : "hidden";

  return (
    <div className="relative w-full">
      <div
        role="img"
        aria-label={t.mapGrid}
        className="grid w-full"
        style={{
          gridTemplateColumns: `repeat(${String(win.width)}, minmax(0, 1fr))`,
        }}
      >
        {map.floor.map((_, index) => {
          const x = index % map.width;
          const y = Math.floor(index / map.width);
          if (
            x < win.x ||
            x >= win.x + win.width ||
            y < win.y ||
            y >= win.y + win.height
          )
            return null;
          const shown = cellFog(index);
          const tiles =
            shown === "hidden"
              ? []
              : [map.decor[index], map.walls[index], map.floor[index]].flatMap(
                  (tile) =>
                    tile === undefined || tile === NO_TILE ? [] : [tile],
                );
          return (
            <div
              key={index}
              data-fog={shown}
              data-tiles={tiles.join(",")}
              className={`aspect-square bg-black [image-rendering:pixelated] ${shown === "dim" ? "brightness-[0.35]" : ""}`}
              style={
                tiles.length === 0
                  ? undefined
                  : tileStyle(tiles.map((tile) => resolveTile(map, tile)))
              }
            />
          );
        })}
      </div>
      {tokens.map((token) => (
        <div
          key={token.id}
          role="img"
          aria-label={token.label}
          title={token.label}
          data-slot="map-token"
          data-tile={tokenSprite(token, characters).index}
          data-side={token.side}
          className={`absolute aspect-square [image-rendering:pixelated] ${isRevealed(token.x, token.y) ? "" : "opacity-40"} ${token.side === undefined ? "" : `ring-2 ring-inset ${sideRing[token.side]}`}`}
          style={{
            ...tileStyle([tokenSprite(token, characters)]),
            left: `${String(((token.x - win.x) / win.width) * 100)}%`,
            top: `${String(((token.y - win.y) / win.height) * 100)}%`,
            width: `${String(100 / win.width)}%`,
          }}
        />
      ))}
    </div>
  );
}
