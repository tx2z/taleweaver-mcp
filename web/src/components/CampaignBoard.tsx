import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/8bit/card"
import { PartyCard } from "@/components/PartyCard"
import { EventFeed } from "@/components/EventFeed"
import { useCharacters } from "@/lib/hooks"

/**
 * What every viewer of a campaign sees: current scene, party and roll feed. It takes only the scene, never the recap
 * summary or the open threads, so the table view and the players' view cannot show them.
 */
export function CampaignBoard({ campaignId, scene }: { campaignId: string; scene: string }) {
  return (
    <div className="flex flex-col gap-6">
      <SceneCard scene={scene} />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Party campaignId={campaignId} />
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

function Party({ campaignId }: { campaignId: string }) {
  const characters = useCharacters(campaignId)
  if (characters.status === "loading") return <p>Loading the party...</p>
  if (characters.status === "error") return <p role="alert">The party could not be loaded.</p>
  if (characters.value.length === 0) return <p>No characters yet.</p>
  return (
    <ul className="grid gap-6 xl:grid-cols-2">
      {characters.value.map((character) => (
        <li key={character.id}>
          <PartyCard sheet={character.sheet} />
        </li>
      ))}
    </ul>
  )
}
