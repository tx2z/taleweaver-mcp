import { useLayoutEffect, useRef, useState } from "react";
import {
  characterClassName,
  deriveSheet,
  isStoryItem,
  signed,
  speciesName,
  type CharacterRecord,
  type CharacterSheet,
} from "@taleweaver/core";
import { ConditionList, HitPointBar } from "@/components/PartyCard";
import { PartyList } from "@/components/PartyList";
import { PortraitGallery } from "@/components/PortraitGallery";
import { Sprite } from "@/components/Sprite";
import type { Loadable } from "@/lib/hooks";
import type { AskEvent } from "@/lib/overlay";
import { useStrings } from "@/lib/i18n";
import {
  conditionsOf,
  displayItemName,
  hitPointsLine,
  resourcesOf,
} from "@/lib/party-text";
import { characterTile } from "@/lib/sprites";

const FEET_PER_SQUARE = 5;

const pips = (remaining: number, max: number): string =>
  "●".repeat(remaining) + "○".repeat(max - remaining);

const itemRank = (item: CharacterSheet["inventory"][number]): number =>
  item.equipped ? 0 : isStoryItem(item) ? 1 : 2;

/** The inventory: every line the height left to it holds, and "+N more" for the lines that are clipped. */
export function Inventory({ items }: { items: CharacterSheet["inventory"] }) {
  const t = useStrings();
  const list = useRef<HTMLUListElement>(null);
  const [hidden, setHidden] = useState(0);
  useLayoutEffect(() => {
    const element = list.current;
    if (element === null) return;
    const measure = () => {
      let clipped = 0;
      for (const line of Array.from(element.children)) {
        if (!(line instanceof HTMLElement)) continue;
        const isClipped =
          line.offsetTop + line.offsetHeight > element.clientHeight;
        line.style.visibility = isClipped ? "hidden" : "";
        if (isClipped) clipped += 1;
      }
      setHidden(clipped);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, [items.length]);
  return (
    <section aria-label={t.carries} className="flex min-h-0 flex-1 flex-col">
      <h3 className="mb-[0.3em] text-[0.62em] text-muted-foreground">
        {t.carries}
      </h3>
      <ul
        ref={list}
        aria-label={t.inventoryLabel}
        className="relative flex min-h-0 flex-1 flex-col gap-[0.12em] overflow-hidden text-[0.85em]"
      >
        {items.map((item) => (
          <li
            key={item.id}
            className={`shrink-0 truncate ${isStoryItem(item) ? "text-yellow-300" : ""}`}
            title={isStoryItem(item) ? t.storyItem : undefined}
          >
            {isStoryItem(item) ? "★ " : ""}
            {displayItemName(item, t)}
            {item.quantity > 1 ? ` ×${String(item.quantity)}` : ""}
            {item.equipped && (
              <span className="text-accent"> ⬩ {t.equipped}</span>
            )}
          </li>
        ))}
      </ul>
      {hidden > 0 && (
        <p className="text-[0.85em] text-muted-foreground">
          {t.moreItems(hidden)}
        </p>
      )}
    </section>
  );
}

/** One character in full: who, Hit Points, AC, initiative, speed, what they can still use, what they carry and their gold. */
function RestCard({ sheet }: { sheet: CharacterSheet }) {
  const t = useStrings();
  const result = deriveSheet(sheet);
  if (!result.ok)
    return (
      <div className="size-full border-4 border-foreground bg-card p-[0.6em]">
        {t.sheetUnavailable}
      </div>
    );
  const derived = result.value;
  const resources = resourcesOf(derived, t);
  const items = [...sheet.inventory].sort((a, b) => itemRank(a) - itemRank(b));
  return (
    <article className="flex size-full min-w-0 flex-col gap-[0.5em] overflow-hidden border-4 border-foreground bg-card p-[0.6em]">
      <header className="flex items-center gap-[0.5em]">
        <Sprite tile={characterTile(sheet)} size="size-[3.5em]" />
        <div className="min-w-0">
          <p className="break-words font-pixel text-[0.8em] leading-snug">
            {derived.name}
          </p>
          <p className="break-words text-[0.85em] text-muted-foreground">
            {derived.playerName} ·{" "}
            {speciesName(derived.species.id, t.language, derived.species.name)}{" "}
            ·{" "}
            {characterClassName(
              derived.class.id,
              t.language,
              derived.class.name,
            )}{" "}
            {t.levelShort(derived.level)}
          </p>
        </div>
      </header>
      <HitPointBar
        current={derived.hitPoints.current}
        max={derived.hitPoints.max}
        label={t.hitPoints}
        className="h-[1em] shrink-0"
      />
      <p className="flex flex-wrap gap-x-[0.8em] font-pixel text-[0.7em]">
        <span>{hitPointsLine(derived.hitPoints, t)}</span>
        <span>
          {t.armorClassShort} {derived.armorClass.total}
        </span>
        <span>
          {t.initiativeShort} {signed(derived.initiative.modifier)}
        </span>
        <span>{t.speedSquares(derived.speed.walk / FEET_PER_SQUARE)}</span>
      </p>
      <ConditionList conditions={conditionsOf(derived)} />
      {resources.length > 0 && (
        <section aria-label={t.canUse}>
          <h3 className="mb-[0.3em] text-[0.62em] text-muted-foreground">
            {t.canUse}
          </h3>
          <ul className="flex flex-wrap gap-[0.35em]">
            {resources.map((resource) => (
              <li
                key={resource.name}
                className="border-2 border-border px-[0.4em] py-[0.1em] text-[0.85em]"
              >
                {resource.name}{" "}
                <span
                  aria-label={`${String(resource.remaining)}/${String(resource.max)}`}
                >
                  {pips(resource.remaining, resource.max)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {items.length > 0 && <Inventory items={items} />}
      <p className="mt-auto font-semibold text-accent">
        {t.gold(sheet.coins.gp)}
      </p>
    </article>
  );
}

/** The table screen at rest: the spotlight on the player who has to decide, if any, over every character's full card side by side. */
export function RestScreen({
  characters,
  ask,
  gallery,
  className,
}: {
  characters: Loadable<CharacterRecord[]>;
  ask: AskEvent | undefined;
  /** Whether the story has not started, so the players still pick their look from the numbered gallery. */
  gallery: boolean;
  className: string;
}) {
  const t = useStrings();
  return (
    <div className={`flex min-h-0 min-w-0 flex-col gap-[0.6em] ${className}`}>
      {ask !== undefined && (
        <p className="border-4 border-accent bg-card px-[0.6em] py-[0.4em] text-[1.1em]">
          <span className="font-pixel text-[0.8em] text-accent">
            {t.turnOf(ask.payload.characterName)}
          </span>{" "}
          {ask.payload.question}
        </p>
      )}
      {gallery && (
        <PortraitGallery
          characters={characters.status === "ready" ? characters.value : []}
          className="flex-[3]"
        />
      )}
      <PartyList
        characters={characters}
        className={`auto-rows-[minmax(0,1fr)] grid-cols-[repeat(auto-fit,minmax(min(100%,15em),1fr))] ${gallery ? "flex-[2]" : "flex-1"}`}
        card={(character) => <RestCard sheet={character.sheet} />}
      />
    </div>
  );
}
