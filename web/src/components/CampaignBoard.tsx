import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/8bit/card"
import { PartyCard } from "@/components/PartyCard"
import { EventFeed } from "@/components/EventFeed"
import { MapPanel, type MapFog } from "@/components/MapView"
import { useCharacters, type Loadable } from "@/lib/hooks"
import type { CharacterRecord } from "@taleweaver/core"

/**
 * What every viewer of a campaign sees: current scene, map, party and roll feed. It takes only the scene, never the recap
 * summary or the open threads, so the table view and the players' view cannot show them.
 */
export function CampaignBoard({
  campaignId,
  scene,
  highlightId,
  mapFog = "hidden",
}: {
  campaignId: string
  scene: string
  /** The character to highlight in the party: the one a player picked. */
  highlightId?: string | undefined
  /** How the map shows the zones the players have not seen; only the owner's page uses `dim`. */
  mapFog?: MapFog
}) {
  const characters = useCharacters(campaignId)
  return (
    <div className="flex flex-col gap-6">
      <SceneCard scene={scene} />
      <MapPanel
        campaignId={campaignId}
        characters={characters.status === "ready" ? characters.value : []}
        fog={mapFog}
      />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Party characters={characters} highlightId={highlightId} />
        </div>
        <EventFeed campaignId={campaignId} />
      </div>
    </div>
  )
}

function SceneCard({ scene }: { scene: string }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-[0.7em]">Current scene</CardTitle>
      </CardHeader>
      <CardContent>{scene === "" ? "No scene saved yet." : scene}</CardContent>
    </Card>
  )
}

function Party({
  characters,
  highlightId,
}: {
  characters: Loadable<CharacterRecord[]>
  highlightId: string | undefined
}) {
  if (characters.status === "loading") return <p>Loading the party...</p>
  if (characters.status === "error") return <p role="alert">The party could not be loaded.</p>
  if (characters.value.length === 0) return <p>No characters yet.</p>
  return (
    <ul className="grid gap-6 xl:grid-cols-2">
      {characters.value.map((character) => (
        <li
          key={character.id}
          aria-current={character.id === highlightId ? "true" : undefined}
          className={character.id === highlightId ? "ring-4 ring-primary" : undefined}
        >
          <PartyCard sheet={character.sheet} />
        </li>
      ))}
    </ul>
  )
}
