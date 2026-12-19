import { CampaignLoader } from "@/components/CampaignLoader"
import { EventStrip } from "@/components/EventFeed"
import { MapScreen } from "@/components/MapView"
import { useCampaignMap } from "@/lib/campaign-map"
import { CompactPartyCard } from "@/components/PartyCard"
import { StatusLine } from "@/components/StatusLine"
import { useCharacters } from "@/lib/hooks"
import { StringsContext, stringsFor, useStrings } from "@/lib/i18n"
import type { CampaignRecord } from "@/lib/data"
import { usePackTheme } from "@/lib/packs"
import { sceneText } from "@/lib/scene"

/**
 * The table view for a TV, in the campaign's language: a fixed full-screen layout that never scrolls. It shows the scene,
 * the map (the party takes its space when no map is in play), the party and the latest events, and never the recap
 * summary or the open threads.
 */
export function TablePage({ campaignId }: { campaignId: string }) {
  return <CampaignLoader campaignId={campaignId}>{(campaign) => <TableView campaign={campaign} />}</CampaignLoader>
}

function TableView({
  campaign,
}: {
  campaign: Pick<CampaignRecord, "id" | "name" | "packId" | "currentScene" | "language">
}) {
  return (
    <StringsContext.Provider value={stringsFor(campaign.language)}>
      <TableScreen campaign={campaign} />
    </StringsContext.Provider>
  )
}

function TableScreen({ campaign }: { campaign: Pick<CampaignRecord, "id" | "name" | "packId" | "currentScene"> }) {
  usePackTheme(campaign.packId)
  const t = useStrings()
  const characters = useCharacters(campaign.id)
  const map = useCampaignMap(campaign.id)
  if (map === "loading") return null
  const hasMap = map !== "none"
  return (
    <div
      className={`grid h-dvh w-screen gap-[0.8em] overflow-hidden p-[0.8em] text-[clamp(11px,1.7vmin,26px)] ${
        hasMap
          ? "grid-cols-[minmax(0,1fr)_clamp(14em,24vw,26em)] grid-rows-[auto_minmax(0,1fr)_auto] portrait:grid-cols-1 portrait:grid-rows-[auto_minmax(0,1fr)_auto_auto]"
          : "grid-cols-1 grid-rows-[auto_minmax(0,1fr)_auto]"
      }`}
    >
      <header className="col-span-full flex min-w-0 flex-col gap-[0.3em]">
        <h1 className="truncate text-[1.1em]">{campaign.name}</h1>
        <p className="line-clamp-2 text-[1.6em]">{sceneText(campaign.currentScene)}</p>
      </header>
      {hasMap && (
        <div className="flex min-h-0 min-w-0 items-center justify-center [container-type:size]">
          <MapScreen loaded={map} characters={characters.status === "ready" ? characters.value : []} />
        </div>
      )}
      {characters.status !== "ready" ? (
        <StatusLine status={characters.status} subject={t.subjects.party} />
      ) : characters.value.length === 0 ? (
        <StatusLine status="empty" subject={t.subjects.party} empty={t.noCharacters} />
      ) : (
        <ul
          className={`grid min-h-0 min-w-0 auto-rows-[minmax(0,1fr)] gap-[0.6em] ${
            hasMap
              ? "portrait:h-[22dvh] portrait:auto-cols-[minmax(0,1fr)] portrait:grid-flow-col"
              : "grid-cols-[repeat(auto-fit,minmax(min(100%,17em),1fr))]"
          }`}
        >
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
