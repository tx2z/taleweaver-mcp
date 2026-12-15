import { PackCover } from "@/components/PackCover"
import { CampaignLoader } from "@/components/CampaignLoader"
import { EventStrip } from "@/components/EventFeed"
import { MapScreen } from "@/components/MapView"
import { CompactPartyCard, NO_CHARACTERS } from "@/components/PartyCard"
import { StatusLine } from "@/components/StatusLine"
import { useCharacters } from "@/lib/hooks"
import type { CampaignRecord } from "@/lib/data"
import { usePackTheme } from "@/lib/packs"
import { sceneText } from "@/lib/scene"

/**
 * The table view for a TV: a fixed full-screen layout that never scrolls. It shows the scene, map, party and latest
 * events, and never the recap summary or the open threads.
 */
export function TablePage({ campaignId }: { campaignId: string }) {
  return <CampaignLoader campaignId={campaignId}>{(campaign) => <TableView campaign={campaign} />}</CampaignLoader>
}

function TableView({ campaign }: { campaign: Pick<CampaignRecord, "id" | "name" | "packId" | "currentScene"> }) {
  usePackTheme(campaign.packId)
  const characters = useCharacters(campaign.id)
  return (
    <div className="grid h-dvh w-screen grid-cols-[minmax(0,1fr)_clamp(14em,24vw,26em)] grid-rows-[auto_minmax(0,1fr)_auto] gap-[0.8em] overflow-hidden p-[0.8em] text-[clamp(11px,1.7vmin,26px)] portrait:grid-cols-1 portrait:grid-rows-[auto_minmax(0,1fr)_auto_auto]">
      <header className="col-span-full flex min-w-0 flex-col gap-[0.3em]">
        <h1 className="truncate text-[1.1em]">{campaign.name}</h1>
        <p className="line-clamp-2 text-[1.6em]">{sceneText(campaign.currentScene)}</p>
      </header>
      <div className="flex min-h-0 min-w-0 items-center justify-center [container-type:size]">
        <MapScreen
          campaignId={campaign.id}
          characters={characters.status === "ready" ? characters.value : []}
          fallback={
            <div className="size-full [&>img]:size-full [&>img]:object-contain">
              <PackCover packId={campaign.packId} />
            </div>
          }
        />
      </div>
      {characters.status !== "ready" ? (
        <StatusLine status={characters.status} subject="the party" />
      ) : characters.value.length === 0 ? (
        <StatusLine status="empty" subject="the party" empty={NO_CHARACTERS} />
      ) : (
        <ul className="grid min-h-0 min-w-0 auto-rows-[minmax(0,1fr)] gap-[0.6em] portrait:h-[22dvh] portrait:auto-cols-[minmax(0,1fr)] portrait:grid-flow-col">
          {characters.value.map((character) => (
            <li key={character.id} className="min-h-0 min-w-0 [container-type:size]">
              <CompactPartyCard sheet={character.sheet} />
            </li>
          ))}
        </ul>
      )}
      <div className="col-span-full min-w-0">
        <EventStrip campaignId={campaign.id} />
      </div>
    </div>
  )
}
