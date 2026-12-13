import { PackCover } from "@/components/PackCover"
import { CampaignLoader } from "@/components/CampaignLoader"
import { CampaignBoard } from "@/components/CampaignBoard"
import type { CampaignRecord } from "@/lib/data"
import { usePackTheme } from "@/lib/packs"

/** The table view for a TV: big type, no header or menus, and never the recap summary or the open threads. */
export function TablePage({ campaignId }: { campaignId: string }) {
  return <CampaignLoader campaignId={campaignId}>{(campaign) => <TableView campaign={campaign} />}</CampaignLoader>
}

function TableView({ campaign }: { campaign: CampaignRecord }) {
  usePackTheme(campaign.packId)
  return (
    <div className="flex min-h-screen flex-col gap-6 p-4 text-xl md:p-8 2xl:text-3xl">
      <PackCover packId={campaign.packId} />
      <h1 className="text-[0.8em]">{campaign.name}</h1>
      <CampaignBoard campaignId={campaign.id} scene={campaign.currentScene} />
    </div>
  )
}
