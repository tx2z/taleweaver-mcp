import type { CharacterRecord } from "@taleweaver/core";
import { MapScreen } from "@/components/MapView";
import { CompactPartyCard } from "@/components/PartyCard";
import { PartyList } from "@/components/PartyList";
import type { useCampaignMap } from "@/lib/campaign-map";
import type { Loadable } from "@/lib/hooks";
import { useStrings } from "@/lib/i18n";
import { partyZones } from "@/lib/screen";

/** The table screen with a map in play: the map with the zone the party is in, and the party's compact cards below it. */
export function SceneScreen({
  map,
  characters,
}: {
  map: Exclude<ReturnType<typeof useCampaignMap>, "loading">;
  characters: Loadable<CharacterRecord[]>;
}) {
  const t = useStrings();
  const zones = typeof map === "string" ? [] : partyZones(map, t.language);
  return (
    <>
      <div className="relative flex min-h-0 min-w-0 items-center justify-center [container-type:size]">
        <MapScreen
          loaded={map}
          characters={characters.status === "ready" ? characters.value : []}
        />
        {zones.length > 0 && (
          <p className="absolute top-0 left-0 max-w-full bg-black/80 px-[0.6em] py-[0.4em] font-pixel text-[0.8em] text-yellow-300">
            {zones.join(" · ")}
          </p>
        )}
      </div>
      <PartyList
        characters={characters}
        className="h-[22dvh] auto-cols-[minmax(0,1fr)] grid-flow-col"
        card={(character) => <CompactPartyCard sheet={character.sheet} />}
      />
    </>
  );
}
