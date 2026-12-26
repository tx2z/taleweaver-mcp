import type { CharacterRecord } from "@taleweaver/core";
import type { ReactNode } from "react";
import { StatusLine } from "@/components/StatusLine";
import type { Loadable } from "@/lib/hooks";
import { useStrings } from "@/lib/i18n";

/** The party as the table screen's cards: `card` draws one character; loading, failure and an empty party show a status line. */
export function PartyList({
  characters,
  className,
  card,
}: {
  characters: Loadable<CharacterRecord[]>;
  className: string;
  card: (character: CharacterRecord) => ReactNode;
}) {
  const t = useStrings();
  if (characters.status !== "ready")
    return <StatusLine status={characters.status} subject={t.subjects.party} />;
  if (characters.value.length === 0)
    return (
      <StatusLine
        status="empty"
        subject={t.subjects.party}
        empty={t.noCharacters}
      />
    );
  return (
    <ul className={`grid min-h-0 min-w-0 gap-[0.6em] ${className}`}>
      {characters.value.map((character) => (
        <li
          key={character.id}
          className="min-h-0 min-w-0 [container-type:size]"
        >
          {card(character)}
        </li>
      ))}
    </ul>
  );
}
