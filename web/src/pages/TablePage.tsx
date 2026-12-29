import { CampaignLoader } from "@/components/CampaignLoader";
import { CombatBoard } from "@/components/CombatScreen";
import { DecisionBand } from "@/components/DecisionBand";
import { NoticeColumn } from "@/components/NoticeColumn";
import { RestScreen } from "@/components/RestScreen";
import { RollOverlay } from "@/components/RollOverlay";
import { SceneScreen } from "@/components/SceneScreen";
import { useCampaignMap } from "@/lib/campaign-map";
import { EVENTS_READ, useCharacters, useEvents } from "@/lib/hooks";
import { StringsContext, stringsFor, useStrings } from "@/lib/i18n";
import type { CampaignRecord } from "@/lib/data";
import { usePackTheme } from "@/lib/packs";
import { lastAction } from "@/lib/combat";
import { rollOverlay, spotlightAsk, useShownAsk } from "@/lib/overlay";
import { PaceProvider } from "@/lib/pace";
import { useReveal } from "@/lib/reveal";
import { sceneText } from "@/lib/scene";
import { inCombat, screenMode } from "@/lib/screen";

/**
 * The table view for a TV, in the campaign's language: a fixed full-screen layout that never scrolls. A column of
 * notices on the right and, by mode, the map in play with compact cards or the party's full cards; it never shows the
 * recap summary or the open threads. Live changes show at the reading pace.
 */
export function TablePage({ campaignId }: { campaignId: string }) {
  return (
    <PaceProvider>
      <CampaignLoader campaignId={campaignId}>
        {(campaign) => <TableView campaign={campaign} />}
      </CampaignLoader>
    </PaceProvider>
  );
}

function TableView({
  campaign,
}: {
  campaign: Pick<
    CampaignRecord,
    "id" | "name" | "packId" | "currentScene" | "recapCount" | "language"
  >;
}) {
  return (
    <StringsContext.Provider value={stringsFor(campaign.language)}>
      <TableScreen campaign={campaign} />
    </StringsContext.Provider>
  );
}

function TableScreen({
  campaign,
}: {
  campaign: Pick<
    CampaignRecord,
    "id" | "name" | "packId" | "currentScene" | "recapCount"
  >;
}) {
  const t = useStrings();
  usePackTheme(campaign.packId);
  const characters = useCharacters(campaign.id);
  const map = useCampaignMap(campaign.id);
  const events = useEvents(campaign.id, EVENTS_READ);
  const reveal = useReveal(events, map !== "loading" && inCombat(map));
  const overlay = rollOverlay(reveal);
  const shownAsk = useShownAsk(reveal);
  if (map === "loading") return null;
  const mode = screenMode(map);
  const ask = mode === "rest" ? spotlightAsk(events) : shownAsk;
  return (
    <div className="relative grid h-dvh w-screen grid-cols-[minmax(0,1fr)_clamp(13em,22vw,24em)] grid-rows-[auto_minmax(0,1fr)_auto] gap-[0.8em] overflow-hidden p-[0.8em] text-[clamp(11px,1.7vmin,26px)] portrait:grid-cols-1 portrait:grid-rows-[auto_minmax(0,1fr)_auto_22dvh]">
      <header className="col-span-full flex min-w-0 flex-col gap-[0.3em]">
        <h1 className="truncate text-[1.1em]">{campaign.name}</h1>
        <p className="line-clamp-2 text-[1.6em]">
          {sceneText(campaign.currentScene, t)}
        </p>
        {ask !== undefined && <DecisionBand event={ask} />}
      </header>
      {mode === "combat" && typeof map === "object" ? (
        <CombatBoard
          loaded={map}
          characters={characters.status === "ready" ? characters.value : []}
          action={
            events.status === "ready" ? lastAction(events.value) : undefined
          }
          className="row-span-2 portrait:row-span-2"
        />
      ) : mode === "scene" ? (
        <SceneScreen map={map} characters={characters} />
      ) : (
        <RestScreen
          characters={characters}
          gallery={campaign.recapCount === 0}
          className="row-span-2 portrait:row-span-2"
        />
      )}
      <NoticeColumn
        reveal={reveal}
        packId={campaign.packId}
        map={map}
        className="col-start-2 row-span-2 row-start-2 portrait:col-start-1 portrait:row-span-1 portrait:row-start-4"
      />
      {overlay !== undefined && (
        <RollOverlay
          key={overlay.event.id}
          event={overlay.event}
          stage={overlay.stage}
        />
      )}
    </div>
  );
}
