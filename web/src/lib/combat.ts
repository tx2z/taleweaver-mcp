import {
  cellIndex,
  deriveSheet,
  revealedMask,
  revealedWindow,
  type CharacterRecord,
  type DiceBreakdown,
  type EventRecord,
  type GameMap,
  type MapDoc,
  type MapToken,
  type MapWindow,
} from "@taleweaver/core";

/** A token in play: `team` is `hero` for a party character, else the side of the creature. */
export interface Combatant {
  token: MapToken;
  name: string;
  team: "hero" | "foe" | "ally" | "neutral";
  hp?: { current: number; max: number };
  ac?: number;
  down: boolean;
}

function combatantOf(token: MapToken, characters: readonly CharacterRecord[]): Combatant {
  if (token.kind === "creature") {
    const { hp, ac } = token;
    return {
      token,
      name: token.label,
      team: token.side ?? "foe",
      ...(hp && { hp }),
      ...(ac !== undefined && { ac }),
      down: hp?.current === 0,
    };
  }
  const sheet = characters.find((character) => character.id === token.characterId)?.sheet;
  const derived = sheet && deriveSheet(sheet);
  if (!derived?.ok) return { token, name: sheet?.name ?? token.label, team: "hero", down: false };
  const { hitPoints, armorClass, name } = derived.value;
  return {
    token,
    name,
    team: "hero",
    hp: hitPoints,
    ac: armorClass.total,
    down: hitPoints.current === 0,
  };
}

/** The tokens in the combat's turn order that stand on revealed cells. */
function tokensInPlay(map: GameMap, state: MapDoc): MapToken[] {
  const revealed = revealedMask(map, state.revealedZones);
  return (state.combat?.order ?? []).flatMap((id) => {
    const token = state.tokens.find((candidate) => candidate.id === id);
    return token !== undefined && revealed[cellIndex(map, token.x, token.y)] === true
      ? [token]
      : [];
  });
}

/** The revealed tokens in the combat's turn order as combatants; party names and Hit Points come from their sheets, creatures' from their tokens. */
export function combatants(
  map: GameMap,
  state: MapDoc,
  characters: readonly CharacterRecord[],
): Combatant[] {
  return tokensInPlay(map, state).map((token) => combatantOf(token, characters));
}

/** Cells of padding kept around the fighters. */
const FOCUS_PADDING = 2;

/** The part of the map around the revealed tokens in play, clamped to the map; the revealed part when none is in play. */
export function combatWindow(map: GameMap, state: MapDoc): MapWindow {
  const tokens = tokensInPlay(map, state);
  if (tokens.length === 0) return revealedWindow(map, revealedMask(map, state.revealedZones));
  const minX = Math.max(0, Math.min(...tokens.map((token) => token.x)) - FOCUS_PADDING);
  const minY = Math.max(0, Math.min(...tokens.map((token) => token.y)) - FOCUS_PADDING);
  const maxX = Math.min(map.width - 1, Math.max(...tokens.map((token) => token.x)) + FOCUS_PADDING);
  const maxY = Math.min(
    map.height - 1,
    Math.max(...tokens.map((token) => token.y)) + FOCUS_PADDING,
  );
  return { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 };
}

type CheckEvent = Extract<EventRecord, { type: "check" }>;

/** An attack roll, with the damage it dealt when one followed. */
export interface LastAction {
  attack: CheckEvent;
  /** Damage events after the attack, before the next check: who took it, how much and the dice when known. */
  damage: { target: string; amount: number; breakdown?: DiceBreakdown }[];
}

const isAttack = (event: EventRecord): event is CheckEvent =>
  event.type === "check" && event.payload.breakdown?.kind === "attack_roll";

/** The damage an event records: creature hits of a `map` event or the damage changes of a `character_change`. */
function damageOf(event: EventRecord): LastAction["damage"] {
  if (event.type === "map")
    return (event.payload.hits ?? []).map(({ label, amount, breakdown }) => ({
      target: label,
      amount,
      ...(breakdown && { breakdown }),
    }));
  if (event.type === "character_change")
    return event.payload.changes.flatMap((change) =>
      change.type === "damage" && change.amount !== undefined && change.amount < 0
        ? [{ target: event.payload.characterName, amount: -change.amount }]
        : [],
    );
  return [];
}

/**
 * The latest attack roll among `events` (newest first) with the first damage that followed it before the next check;
 * `undefined` when there is no attack.
 */
export function lastAction(events: readonly EventRecord[]): LastAction | undefined {
  const index = events.findIndex(isAttack);
  const attack = events[index];
  if (attack === undefined || !isAttack(attack)) return undefined;
  const after = events.slice(0, index).reverse();
  const next = after.findIndex((event) => event.type === "check");
  const window = next < 0 ? after : after.slice(0, next);
  const damage = window.map(damageOf).find((hits) => hits.length > 0) ?? [];
  return { attack, damage };
}
