import type { CharacterRecord } from "@taleweaver/core";
import { useEffect, useState } from "react";
import { HitPointBar } from "@/components/PartyCard";
import { MapScreen } from "@/components/MapView";
import { Sprite } from "@/components/Sprite";
import {
  combatants,
  combatWindow,
  type Combatant,
  type LastAction,
} from "@/lib/combat";
import { eventLine, readableDice, rollTone, toneClasses } from "@/lib/feed";
import { useStrings } from "@/lib/i18n";
import type { LoadedMap } from "@/lib/campaign-map";
import { eventIcon, tokenSprite } from "@/lib/sprites";

const SHAKE_MS = 750;

const teamBorder = {
  foe: "border-red-500",
  neutral: "border-gray-400",
  hero: "border-emerald-500",
  ally: "border-emerald-500",
} as const;

/** True for a moment after `current` drops, so the line it belongs to can shake. */
function useHit(current: number | undefined): boolean {
  const [state, setState] = useState({ previous: current, hit: false });
  if (state.previous !== current)
    setState({
      previous: current,
      hit:
        current !== undefined &&
        state.previous !== undefined &&
        current < state.previous,
    });
  useEffect(() => {
    if (!state.hit) return;
    const timer = setTimeout(() => {
      setState((latest) => ({ ...latest, hit: false }));
    }, SHAKE_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [state.hit, state.previous]);
  return state.hit;
}

function HpLine({
  combatant,
  characters,
}: {
  combatant: Combatant;
  characters: readonly CharacterRecord[];
}) {
  const t = useStrings();
  const { hp, ac, name, token, down } = combatant;
  const hit = useHit(hp?.current);
  return (
    <li
      data-hit={hit}
      className={`grid grid-cols-[auto_minmax(0,9.5em)_4.5em_auto_auto] items-center gap-[0.4em] ${down ? "opacity-35" : ""} ${hit ? "motion-safe:animate-shake" : ""}`}
    >
      <Sprite tile={tokenSprite(token, characters)} />
      <span className="truncate leading-tight" title={name}>
        {name}
      </span>
      {hp === undefined ? (
        <span className="col-span-2" />
      ) : (
        <>
          <HitPointBar
            current={hp.current}
            max={hp.max}
            label={t.hitPoints}
            className="h-[0.8em]"
          />
          <span className="font-pixel text-[0.6em] whitespace-nowrap">
            {hp.current}/{hp.max}
          </span>
        </>
      )}
      <span className="font-pixel text-[0.6em] whitespace-nowrap text-muted-foreground">
        {ac === undefined ? "" : `${t.armorClassShort} ${String(ac)}`}
      </span>
    </li>
  );
}

function Panel({
  label,
  members,
  characters,
  className,
}: {
  label: string;
  members: Combatant[];
  characters: readonly CharacterRecord[];
  className: string;
}) {
  if (members.length === 0) return null;
  return (
    <ul
      aria-label={label}
      className={`absolute grid w-max max-w-[48%] gap-[0.3em] border-[0.25em] bg-black/90 p-[0.4em] text-[0.85em] ${className}`}
    >
      {members.map((member) => (
        <HpLine
          key={member.token.id}
          combatant={member}
          characters={characters}
        />
      ))}
    </ul>
  );
}

/** The last attack explained step by step, with the damage it dealt. */
function LastActionBox({ action }: { action: LastAction }) {
  const t = useStrings();
  const { attack, damage } = action;
  const { lead, detail, mark } = eventLine(attack, t);
  const tone =
    attack.payload.breakdown === undefined
      ? undefined
      : rollTone(attack.payload.breakdown);
  return (
    <section
      aria-label={t.combat.lastActionLabel}
      className="flex items-center gap-[0.8em] border-4 border-yellow-300 bg-card p-[0.5em]"
    >
      <Sprite tile={eventIcon(attack)} size="size-[2.5em]" />
      <div className="min-w-0 flex-1">
        <p className="text-[1.05em]">{lead}</p>
        <p
          className={`text-[1.25em] font-bold ${tone === undefined ? "" : toneClasses[tone].text}`}
        >
          {detail} {mark}
        </p>
        {damage.map((hit, index) => (
          <p
            key={`${hit.target}-${String(index)}`}
            className="text-[1.25em] font-bold"
          >
            {hit.breakdown !== undefined &&
              `${readableDice(hit.breakdown, t)} · `}
            <span className="text-red-400">{t.combat.damage(hit.amount)}</span>{" "}
            · {hit.target}
          </p>
        ))}
      </div>
    </section>
  );
}

/** The combat screen: the round and turn, the turn order, the fight on the map with the Hit Points panels, and the last action. */
export function CombatBoard({
  loaded,
  characters,
  action,
  className,
}: {
  loaded: LoadedMap;
  characters: readonly CharacterRecord[];
  action: LastAction | undefined;
  className: string;
}) {
  const t = useStrings();
  const { map, state } = loaded;
  const combat = state.combat;
  const order = combatants(map, state, characters);
  if (combat === undefined) return null;
  const currentId = combat.order[combat.turn];
  const current = order.find((combatant) => combatant.token.id === currentId);
  const foes = order.filter((combatant) => combatant.team === "foe");
  const neutrals = order.filter((combatant) => combatant.team === "neutral");
  const heroes = order.filter(
    (combatant) => combatant.team === "hero" || combatant.team === "ally",
  );
  return (
    <div className={`flex min-h-0 min-w-0 flex-col gap-[0.6em] ${className}`}>
      <div className="flex min-w-0 items-center gap-[1em]">
        <span className="border-[0.2em] border-white bg-red-600 px-[0.6em] py-[0.35em] font-pixel text-[1em] text-white">
          {t.combat.banner}
        </span>
        <span className="font-pixel text-[0.75em] text-accent">
          {t.combat.round(combat.round)}
        </span>
        {current !== undefined && (
          <span className="min-w-0 text-[1.05em]">
            {t.turnOf(current.name)}
          </span>
        )}
      </div>
      <ol
        aria-label={t.combat.orderLabel}
        className="flex items-stretch gap-[0.4em]"
      >
        {order.map((combatant) => {
          const now = combatant.token.id === currentId;
          const border = now ? "border-yellow-300" : teamBorder[combatant.team];
          return (
            <li
              key={combatant.token.id}
              aria-current={now ? "true" : undefined}
              data-down={combatant.down}
              className={`flex min-w-0 items-center gap-[0.3em] border-[0.2em] bg-card p-[0.3em] text-[0.8em] ${border} ${
                now
                  ? "flex-[1.6] border-[0.3em] text-[1.2em] font-bold shadow-[0_0_0.9em_#ffd65a]"
                  : "flex-1"
              } ${combatant.down ? "line-through opacity-35" : ""}`}
            >
              <Sprite tile={tokenSprite(combatant.token, characters)} />
              <span className="leading-tight [overflow-wrap:anywhere]">
                {combatant.name}
              </span>
            </li>
          );
        })}
      </ol>
      <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden border-[0.3em] border-foreground bg-[#0b1414] [container-type:size]">
        <MapScreen
          loaded={loaded}
          characters={characters}
          focus={combatWindow(map, state)}
        />
        <Panel
          label={t.combat.foesLabel}
          members={foes}
          characters={characters}
          className="top-[0.5em] left-[0.5em] border-red-500"
        />
        <Panel
          label={t.combat.neutralsLabel}
          members={neutrals}
          characters={characters}
          className="bottom-[0.5em] left-[0.5em] border-gray-400"
        />
        <Panel
          label={t.combat.heroesLabel}
          members={heroes}
          characters={characters}
          className="right-[0.5em] bottom-[0.5em] border-emerald-500"
        />
      </div>
      {action !== undefined && <LastActionBox action={action} />}
    </div>
  );
}
