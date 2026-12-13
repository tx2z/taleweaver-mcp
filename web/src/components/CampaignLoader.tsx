import { NotFound } from "@/components/NotFound"
import type { CampaignRecord } from "@/lib/data"
import { useCampaign } from "@/lib/hooks"

/** Loads the campaign for both campaign pages and renders `children` once it can be read. */
export function CampaignLoader({
  campaignId,
  children,
}: {
  campaignId: string
  children: (campaign: CampaignRecord) => React.ReactNode
}) {
  const campaign = useCampaign(campaignId)

  if (campaign.status === "loading") return <p>Loading the campaign...</p>
  // The rules deny reading a campaign that is not the signed-in owner's, so "no access" and "missing" look the same.
  if (campaign.status === "error" || campaign.value === undefined) return <NotFound what="Campaign" />
  return children(campaign.value)
}
