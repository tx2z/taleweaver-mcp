import { useLayoutEffect, useRef, useState } from "react"
import {
  characterClassName,
  deriveSheet,
  isStoryItem,
  signed,
  speciesName,
  type CharacterRecord,
  type CharacterSheet,
} from "@taleweaver/core"
import { ConditionList, HitPointBar } from "@/components/PartyCard"
import { PartyList } from "@/components/PartyList"
import { Sprite } from "@/components/Sprite"
import type { Loadable } from "@/lib/hooks"
import type { AskEvent } from "@/lib/overlay"
import { useStrings } from "@/lib/i18n"
import { conditionsOf, displayItemName, hitPointsLine, resourcesOf } from "@/lib/party-text"
import { portrait } from "@/lib/sprites"

const FEET_PER_SQUARE = 5

const pips = (remaining: number, max: number): string => "●".repeat(remaining) + "○".repeat(max - remaining)

const itemRank = (item: CharacterSheet["inventory"][number]): number => (item.equipped ? 0 : isStoryItem(item) ? 1 : 2)

/** The inventory, as many lines as fit in the height left to it; "+N more" stands for the ones that do not. */
function Inventory({ items }: { items: CharacterSheet["inventory"] }) {
  const t = useStrings()
  const list = useRef<HTMLUListElement>(null)
  const [fit, setFit] = useState(items.length)
  useLayoutEffect(() => {
    const element = list.current
    const first = element?.firstElementChild
    if (element === null || !(first instanceof HTMLElement)) return
    const measure = () => {
      if (first.offsetHeight === 0) return
      const gap = parseFloat(getComputedStyle(element).rowGap) || 0
      const lines = Math.floor((element.clientHeight + gap) / (first.offsetHeight + gap))
      setFit(lines >= items.length ? items.length : Math.max(0, lines - 1))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => {
      observer.disconnect()
    }
  }, [items.length])
  return (
    <section aria-label={t.carries} className="flex min-h-0 flex-1 flex-col">
      <h3 className="mb-[0.3em] text-[0.62em] text-muted-foreground">{t.carries}</h3>
      <ul
        ref={list}
        aria-label={t.inventoryLabel}
        className="grid min-h-0 flex-1 content-start gap-[0.12em] overflow-hidden text-[0.85em]"
      >
        {items.slice(0, fit).map((item) => (
          <li
            key={item.id}
            className={`truncate ${isStoryItem(item) ? "text-yellow-300" : ""}`}
            title={isStoryItem(item) ? t.storyItem : undefined}
          >
            {isStoryItem(item) ? "★ " : ""}
            {displayItemName(item, t)}
            {item.quantity > 1 ? ` ×${String(item.quantity)}` : ""}
            {item.equipped && <span className="text-accent"> ⬩ {t.equipped}</span>}
          </li>
        ))}
        {items.length > fit && <li className="text-muted-foreground">{t.moreItems(items.length - fit)}</li>}
      </ul>
    </section>
  )
}

/** One character in full: who, Hit Points, AC, initiative, speed, what they can still use, what they carry and their gold. */
function RestCard({ sheet }: { sheet: CharacterSheet }) {
  const t = useStrings()
  const result = deriveSheet(sheet)
  if (!result.ok)
    return <div className="size-full border-4 border-foreground bg-card p-[0.6em]">{t.sheetUnavailable}</div>
  const derived = result.value
  const resources = resourcesOf(derived, t)
  const items = [...sheet.inventory].sort((a, b) => itemRank(a) - itemRank(b))
  return (
    <article className="flex size-full min-w-0 flex-col gap-[0.5em] overflow-hidden border-4 border-foreground bg-card p-[0.6em]">
      <header className="flex items-center gap-[0.5em]">
        <Sprite tile={portrait(derived.species.id, derived.class.id)} size="size-[3.5em]" />
        <div className="min-w-0">
          <p className="break-words font-pixel text-[0.8em] leading-snug">{derived.name}</p>
          <p className="break-words text-[0.85em] text-muted-foreground">
            {derived.playerName} · {speciesName(derived.species.id, t.language, derived.species.name)} ·{" "}
            {characterClassName(derived.class.id, t.language, derived.class.name)} {t.levelShort(derived.level)}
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
          <h3 className="mb-[0.3em] text-[0.62em] text-muted-foreground">{t.canUse}</h3>
          <ul className="flex flex-wrap gap-[0.35em]">
            {resources.map((resource) => (
              <li key={resource.name} className="border-2 border-border px-[0.4em] py-[0.1em] text-[0.85em]">
                {resource.name}{" "}
                <span aria-label={`${String(resource.remaining)}/${String(resource.max)}`}>
                  {pips(resource.remaining, resource.max)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {items.length > 0 && <Inventory items={items} />}
      <p className="mt-auto font-semibold text-accent">{t.gold(sheet.coins.gp)}</p>
    </article>
  )
}

/** The table screen at rest: the spotlight on the player who has to decide, if any, over every character's full card side by side. */
export function RestScreen({
  characters,
  ask,
  className,
}: {
  characters: Loadable<CharacterRecord[]>
  ask: AskEvent | undefined
  className: string
}) {
  const t = useStrings()
  return (
    <div className={`flex min-h-0 min-w-0 flex-col gap-[0.6em] ${className}`}>
      {ask !== undefined && (
        <p className="border-4 border-accent bg-card px-[0.6em] py-[0.4em] text-[1.1em]">
          <span className="font-pixel text-[0.8em] text-accent">{t.turnOf(ask.payload.characterName)}</span>{" "}
          {ask.payload.question}
        </p>
      )}
      <PartyList
        characters={characters}
        className="flex-1 auto-rows-[minmax(0,1fr)] grid-cols-[repeat(auto-fit,minmax(min(100%,15em),1fr))]"
        card={(character) => <RestCard sheet={character.sheet} />}
      />
    </div>
  )
}
