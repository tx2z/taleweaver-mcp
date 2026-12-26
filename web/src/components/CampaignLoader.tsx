import { NotFound } from "@/components/NotFound";
import type { CampaignRecord } from "@/lib/data";
import { useCampaign } from "@/lib/hooks";

/**
 * Loads the campaign for the owner and player pages and renders `children` once it can be read. The rules deny
 * reading a campaign that the signed-in user neither owns nor has joined, so "no access" and "missing" look the same
 * and both show `notFound`.
 */
export function CampaignLoader({
  campaignId,
  notFound = <NotFound what="Campaign" />,
  children,
}: {
  campaignId: string;
  notFound?: React.ReactNode;
  children: (campaign: CampaignRecord) => React.ReactNode;
}) {
  const campaign = useCampaign(campaignId);

  if (campaign.status === "loading") return <p>Loading the campaign...</p>;
  if (campaign.status === "error" || campaign.value === undefined)
    return notFound;
  return children(campaign.value);
}
