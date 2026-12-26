import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/8bit/card";
import {
  CollapsedPartyCard,
  NO_CHARACTERS,
  PartyCard,
} from "@/components/PartyCard";
import { EventFeed } from "@/components/EventFeed";
import { MapPanel, type MapFog } from "@/components/MapView";
import { StatusLine } from "@/components/StatusLine";
import { sceneText } from "@/lib/scene";
import { useCharacters, type Loadable } from "@/lib/hooks";
import type { CharacterRecord } from "@taleweaver/core";

/**
 * What the owner and the players see of a campaign: current scene, map, party and roll feed. It takes only the scene,
 * never the recap summary or the open threads, so the players' view cannot show them.
 */
export function CampaignBoard({
  campaignId,
  scene,
  highlightId,
  mapFog = "hidden",
}: {
  campaignId: string;
  scene: string;
  /** The character a player picked: shown first and in full, with the rest of the party collapsed. */
  highlightId?: string | undefined;
  /** How the map shows the zones the players have not seen; only the owner's page uses `dim`. */
  mapFog?: MapFog;
}) {
  const characters = useCharacters(campaignId);
  const own =
    highlightId !== undefined && characters.status === "ready"
      ? characters.value.find((character) => character.id === highlightId)
      : undefined;
  return (
    <div className="flex flex-col gap-6">
      {own !== undefined && (
        <section
          aria-labelledby="own-character"
          className="flex flex-col gap-3"
        >
          <h2 id="own-character" className="font-pixel text-[0.8em]">
            Your character
          </h2>
          <PartyCard sheet={own.sheet} />
        </section>
      )}
      <SceneCard scene={scene} />
      <MapPanel
        campaignId={campaignId}
        characters={characters.status === "ready" ? characters.value : []}
        fog={mapFog}
      />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Party characters={characters} highlightId={highlightId} />
        </div>
        <EventFeed campaignId={campaignId} />
      </div>
    </div>
  );
}

function SceneCard({ scene }: { scene: string }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-[0.7em]">Current scene</CardTitle>
      </CardHeader>
      <CardContent>{sceneText(scene)}</CardContent>
    </Card>
  );
}

function Party({
  characters,
  highlightId,
}: {
  characters: Loadable<CharacterRecord[]>;
  highlightId: string | undefined;
}) {
  if (characters.status !== "ready")
    return <StatusLine status={characters.status} subject="the party" />;
  if (highlightId === undefined) {
    if (characters.value.length === 0)
      return (
        <StatusLine status="empty" subject="the party" empty={NO_CHARACTERS} />
      );
    return (
      <ul className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        {characters.value.map((character) => (
          <li key={character.id} className="min-w-0">
            <PartyCard sheet={character.sheet} />
          </li>
        ))}
      </ul>
    );
  }
  const others = characters.value.filter(
    (character) => character.id !== highlightId,
  );
  if (others.length === 0) return null;
  return (
    <section aria-labelledby="party-heading" className="flex flex-col gap-3">
      <h2 id="party-heading" className="font-pixel text-[0.8em]">
        Party
      </h2>
      <ul className="grid grid-cols-1 gap-3">
        {others.map((character) => (
          <li key={character.id} className="min-w-0">
            <CollapsedPartyCard sheet={character.sheet} />
          </li>
        ))}
      </ul>
    </section>
  );
}
