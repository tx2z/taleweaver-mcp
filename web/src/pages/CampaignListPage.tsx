import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/8bit/card";
import { formatDate } from "@/lib/format";
import { useOwnerCampaigns } from "@/lib/hooks";
import { Link } from "@/lib/router";

export function CampaignListPage({ ownerUid }: { ownerUid: string }) {
  const campaigns = useOwnerCampaigns(ownerUid);

  if (campaigns.status === "loading") return <p>Loading your campaigns...</p>;
  if (campaigns.status === "error")
    return <p role="alert">Your campaigns could not be loaded.</p>;
  if (campaigns.value.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-base">No campaigns yet</CardTitle>
        </CardHeader>
        <CardContent>
          Campaigns are created from the chat: connect TaleWeaver to your AI
          chat client (MCP) and ask the dungeon master to start a new campaign.
          It will show up here.
        </CardContent>
      </Card>
    );
  }
  return (
    <ul className="flex flex-col gap-4">
      {campaigns.value.map((campaign) => (
        <li key={campaign.id}>
          <Link
            to={`/campaigns/${encodeURIComponent(campaign.id)}`}
            className="block"
          >
            <Card>
              <CardHeader>
                <CardTitle className="text-base">{campaign.name}</CardTitle>
                <CardDescription>
                  Pack {campaign.packId} · Language {campaign.language}
                </CardDescription>
              </CardHeader>
              <CardContent>
                Created {formatDate(campaign.createdAt)}
              </CardContent>
            </Card>
          </Link>
        </li>
      ))}
    </ul>
  );
}
