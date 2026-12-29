import { CampaignLoader } from "@/components/CampaignLoader";
import { PackCover } from "@/components/PackCover";
import { CampaignBoard } from "@/components/CampaignBoard";
import { InviteCard } from "@/components/InviteCard";
import { ReadingPaceCard } from "@/components/ReadingPaceCard";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/8bit/card";
import type { CampaignRecord } from "@/lib/data";
import { useCharacters, useRecap } from "@/lib/hooks";
import { Link } from "@/lib/router";
import { usePackTheme } from "@/lib/packs";

export function CampaignPage({ campaignId }: { campaignId: string }) {
  return (
    <CampaignLoader campaignId={campaignId}>
      {(campaign) => <OwnerCampaign campaign={campaign} />}
    </CampaignLoader>
  );
}

function OwnerCampaign({ campaign }: { campaign: CampaignRecord }) {
  usePackTheme(campaign.packId);
  const characters = useCharacters(campaign.id);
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
      <CampaignBoard
        campaignId={campaign.id}
        scene={campaign.currentScene}
        characters={characters}
        mapFog="dim"
      />
      <ReadingPaceCard campaignId={campaign.id} pace={campaign.readingPace} />
      <InviteCard campaignId={campaign.id} />
      <RecapCard
        key={campaign.recapCount}
        campaignId={campaign.id}
        recapCount={campaign.recapCount}
      />
    </div>
  );
}

/** The current recap is `recaps/{recapCount}`; the card is remounted (`key`) when a new one is saved. */
function RecapCard({
  campaignId,
  recapCount,
}: {
  campaignId: string;
  recapCount: number;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-[0.7em]">
          Recap (only you see this)
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {recapCount === 0 ? (
          <p>No recap saved yet.</p>
        ) : (
          <SavedRecap campaignId={campaignId} n={recapCount} />
        )}
      </CardContent>
    </Card>
  );
}

function SavedRecap({ campaignId, n }: { campaignId: string; n: number }) {
  const recap = useRecap(campaignId, n);
  if (recap.status === "loading") return <p>Loading the recap...</p>;
  if (recap.status === "error" || recap.value === undefined)
    return <p role="alert">The recap could not be loaded.</p>;
  return (
    <>
      <p>{recap.value.summary}</p>
      {recap.value.openThreads.length > 0 && (
        <>
          <h3 className="text-xs">Open threads</h3>
          <ul className="list-disc pl-5">
            {recap.value.openThreads.map((thread) => (
              <li key={thread}>{thread}</li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
