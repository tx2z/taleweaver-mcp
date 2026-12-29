import { useState } from "react";
import { CampaignBoard } from "@/components/CampaignBoard";
import { CampaignLoader } from "@/components/CampaignLoader";
import { PackCover } from "@/components/PackCover";
import { PartyCard } from "@/components/PartyCard";
import { Button } from "@/components/ui/8bit/button";
import {
  chooseCharacter,
  signOut,
  type CampaignRecord,
  type CharacterRecord,
  type PlayerDoc,
  type User,
} from "@/lib/data";
import { useCharacters, useMembership, type Loadable } from "@/lib/hooks";
import { PaceProvider } from "@/lib/pace";
import { usePackTheme } from "@/lib/packs";

/** The player's view of a campaign they joined: pick a character, then the shared board with theirs highlighted. */
export function PlayPage({
  campaignId,
  user,
}: {
  campaignId: string;
  user: User | null;
}) {
  if (user?.anonymous !== true)
    return <p>Open the invite link you were given to join this campaign.</p>;
  return <Member key={campaignId} campaignId={campaignId} uid={user.uid} />;
}

function Member({ campaignId, uid }: { campaignId: string; uid: string }) {
  const membership = useMembership(campaignId, uid);
  if (membership.status === "loading") return <p>Loading...</p>;
  if (membership.status === "error" || membership.value === undefined) {
    return (
      <p role="alert">
        You are not part of this campaign, or the owner removed your access. Ask
        for a new invite link.
      </p>
    );
  }
  const { value } = membership;
  return (
    <PaceProvider>
      <CampaignLoader
        campaignId={campaignId}
        notFound={<p>Campaign not found.</p>}
      >
        {(campaign) => <PlayerView campaign={campaign} membership={value} />}
      </CampaignLoader>
    </PaceProvider>
  );
}

function PlayerView({
  campaign,
  membership,
}: {
  campaign: CampaignRecord;
  membership: PlayerDoc;
}) {
  usePackTheme(campaign.packId);
  // Read once for the picker and the board, so choosing never reopens what the board shows.
  const characters = useCharacters(campaign.id);
  const [changing, setChanging] = useState(false);
  const choosing = membership.characterId === undefined || changing;
  return (
    <div className="flex flex-col gap-6">
      <PackCover packId={campaign.packId} />
      <h1 className="text-[0.8em]">{campaign.name}</h1>
      {choosing ? (
        <CharacterPicker
          campaignId={campaign.id}
          characters={characters}
          currentId={membership.characterId}
          onDone={() => {
            setChanging(false);
          }}
        />
      ) : (
        <div className="flex flex-wrap gap-3">
          <Button
            type="button"
            size="sm"
            onClick={() => {
              setChanging(true);
            }}
          >
            Change character
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              void signOut();
            }}
          >
            Leave
          </Button>
        </div>
      )}
      <div hidden={choosing}>
        <CampaignBoard
          campaignId={campaign.id}
          scene={campaign.currentScene}
          characters={characters}
          highlightId={membership.characterId}
        />
      </div>
    </div>
  );
}

function CharacterPicker({
  campaignId,
  characters,
  currentId,
  onDone,
}: {
  campaignId: string;
  characters: Loadable<CharacterRecord[]>;
  currentId: string | undefined;
  onDone: () => void;
}) {
  const [problem, setProblem] = useState<"taken" | "failed" | undefined>();

  const pick = (characterId: string) => {
    setProblem(undefined);
    chooseCharacter(campaignId, characterId)
      .then((chosen) => {
        if (chosen) onDone();
        else setProblem("taken");
      })
      .catch(() => {
        setProblem("failed");
      });
  };

  if (characters.status === "loading") return <p>Loading the characters...</p>;
  if (characters.status === "error")
    return <p role="alert">The characters could not be loaded.</p>;
  return (
    <section aria-label="Choose your character" className="flex flex-col gap-4">
      <h2 className="text-sm">Choose your character</h2>
      {characters.value.length === 0 && (
        <p>
          The party has no characters yet. Ask the dungeon master to create
          yours.
        </p>
      )}
      {problem === "taken" && (
        <p role="alert">
          Another player already picked that character. Choose a different one.
        </p>
      )}
      {problem === "failed" && (
        <p role="alert">That did not work. Try again.</p>
      )}
      <ul className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        {characters.value.map((character) => (
          <li key={character.id} className="flex flex-col gap-3">
            <PartyCard sheet={character.sheet} />
            <div>
              <Button
                type="button"
                size="sm"
                disabled={character.id === currentId}
                onClick={() => {
                  pick(character.id);
                }}
              >
                {character.id === currentId
                  ? "Your character"
                  : `Play ${character.sheet.name}`}
              </Button>
            </div>
          </li>
        ))}
      </ul>
      {currentId !== undefined && (
        <div>
          <Button type="button" size="sm" variant="outline" onClick={onDone}>
            Cancel
          </Button>
        </div>
      )}
    </section>
  );
}
