import { CampaignLoader } from "@/components/CampaignLoader"
import { PackCover } from "@/components/PackCover"
import { CampaignBoard } from "@/components/CampaignBoard"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/8bit/card"
import type { CampaignRecord } from "@/lib/data"
import { Link } from "@/lib/router"
import { usePackTheme } from "@/lib/packs"

export function CampaignPage({ campaignId }: { campaignId: string }) {
  return <CampaignLoader campaignId={campaignId}>{(campaign) => <OwnerCampaign campaign={campaign} />}</CampaignLoader>
}

function OwnerCampaign({ campaign }: { campaign: CampaignRecord }) {
  usePackTheme(campaign.packId)
  return (
    <div className="flex flex-col gap-6">
      <Link to="/" className="text-sm underline">
        ← Campaigns
      </Link>
      <PackCover packId={campaign.packId} />
      <Card>
        <CardHeader>
          <CardTitle className="text-xl">{campaign.name}</CardTitle>
          <CardDescription>Pack {campaign.packId}</CardDescription>
        </CardHeader>
        <CardContent>
          <Link
            to={`/campaigns/${encodeURIComponent(campaign.id)}/table`}
            className="inline-block border-2 border-foreground px-3 py-2 font-pixel text-xs hover:bg-accent"
          >
            Table view
          </Link>
        </CardContent>
      </Card>
      <CampaignBoard campaignId={campaign.id} scene={campaign.currentScene} />
      <Card>
        <CardHeader>
          <CardTitle className="text-[0.7em]">Recap (only you see this)</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <p>{campaign.recap === "" ? "No recap saved yet." : campaign.recap}</p>
          {campaign.openThreads.length > 0 && (
            <>
              <h3 className="text-xs">Open threads</h3>
              <ul className="list-disc pl-5">
                {campaign.openThreads.map((thread) => (
                  <li key={thread}>{thread}</li>
                ))}
              </ul>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
