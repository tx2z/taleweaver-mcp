import {
  featureUseName,
  localizedItemName,
  srdItemLabel,
  type EventData,
  type EventRecord,
} from "@taleweaver/core";
import { checkLabel, conditionName, type Strings } from "@/lib/i18n";
import { eventText, outcomeMark, rollTone, type RollTone } from "@/lib/feed";

/** One line of the table screen's notice column: plain words in the campaign language, never roll notation. */
export interface Notice {
  text: string;
  tone?: RollTone | undefined;
}

/** A notice that stands for the event `id`, or for the newest event of a group of events shown as one. */
export interface PartyNotice extends Notice {
  id: string;
}

type ChangeEvent = Extract<EventData, { type: "character_change" }>;
type Change = ChangeEvent["payload"]["changes"][number];

/** How the notices name the maps and zones of map events; `mapId` is the event's own map, absent in old events. */
export interface MapLabels {
  zone: (zone: string, mapId: string | undefined) => string;
  map: (mapId: string) => string;
}

const plainLabels: MapLabels = { zone: (zone) => zone, map: (mapId) => mapId };

/** Party XP gains with the same amount closer together than this are one notice. */
const XP_GROUP_MS = 3000;

/** The English texts the server wrote for changes before they carried structured fields; the capture is the item or condition. */
const legacyText: Partial<Record<Change["type"], RegExp>> = {
  item_add: /^added \d+ (.+?)(?: \(now \d+\))?$/,
  item_remove: /^removed \d+ (.+?)(?: \(\d+ left\))?$/,
  equip: /^equipped (.+)$/,
  unequip: /^unequipped (.+)$/,
  attune: /^attuned to (.+)$/,
  unattune: /^ended attunement with (.+)$/,
  damage: /^(?:.*= )?(\d+)(?: [a-z]+)? damage(?: halved to (\d+))?/,
  heal: /^(?:.*: )?healed (\d+) /,
  temp_hp: /^(\d+) temporary HP$/,
  condition_add: /^gained ([a-z-]+)$/,
  condition_remove: /^lost ([a-z-]+)$/,
  xp: /^\+(\d+) XP /,
  level_up: /^level (\d+) /,
};

/** What a change without structured fields names, read from its stored text (`Lyra: added 1 Rope`). */
function legacyCapture(characterName: string, change: Change): string | undefined {
  const prefix = `${characterName}: `;
  const text = change.text.startsWith(prefix) ? change.text.slice(prefix.length) : change.text;
  const match = legacyText[change.type]?.exec(text);
  return match?.[2] ?? match?.[1];
}

/** The notice of one change; a change without the structured fields of its type, or naming something outside the rules, keeps its stored text. */
function changeNotice(name: string, change: Change, t: Strings): Notice {
  const { amount, ref } = change;
  const n = t.notice;
  const fallback: Notice = { text: change.text };
  const captured = legacyCapture(name, change);
  const item =
    change.name !== undefined
      ? localizedItemName(change.name, t.language)
      : ((ref === undefined ? undefined : srdItemLabel(ref, t.language)) ??
        (captured === undefined ? undefined : localizedItemName(captured, t.language)));
  const condition = ref ?? captured;
  const count =
    (change.type === "damage" && amount !== undefined ? -amount : amount) ??
    (captured === undefined ? undefined : Number(captured));
  const feature = ref === undefined ? undefined : featureUseName(ref, t.language);
  switch (change.type) {
    case "damage":
      return count !== undefined && count > 0 ? { text: n.damage(name, count) } : fallback;
    case "heal":
      return count !== undefined && count > 0 ? { text: n.heal(name, count) } : fallback;
    case "temp_hp":
      return count !== undefined && count > 0 ? { text: n.tempHp(name, count) } : fallback;
    case "xp":
      return count === undefined ? fallback : { text: n.xp(name, count) };
    case "coins":
      if (amount === undefined) return fallback;
      return { text: amount > 0 ? n.coinsGained(name, amount) : n.coinsSpent(name, -amount) };
    case "condition_add":
      return condition === undefined
        ? fallback
        : { text: n.conditionAdded(name, conditionName(condition, t)) };
    case "condition_remove":
      return condition === undefined
        ? fallback
        : { text: n.conditionRemoved(name, conditionName(condition, t)) };
    case "exhaustion":
      return amount === undefined ? fallback : { text: n.exhaustion(name, amount) };
    case "item_add":
      return item === undefined ? fallback : { text: n.itemAdded(name, item) };
    case "item_remove":
      return item === undefined ? fallback : { text: n.itemRemoved(name, item) };
    case "equip":
      return item === undefined ? fallback : { text: n.itemEquipped(name, item) };
    case "unequip":
      return item === undefined ? fallback : { text: n.itemUnequipped(name, item) };
    case "attune":
      return item === undefined ? fallback : { text: n.itemAttuned(name, item) };
    case "unattune":
      return item === undefined ? fallback : { text: n.itemUnattuned(name, item) };
    case "level_up":
      return count === undefined ? fallback : { text: n.levelUp(name, count), tone: "critical" };
    case "use_feature":
      return feature === undefined ? fallback : { text: n.featureUsed(name, feature) };
    case "restore_feature":
      return feature === undefined ? fallback : { text: n.featureRestored(name, feature) };
    case "spend_slot":
      return amount === undefined ? fallback : { text: n.slotSpent(name, amount) };
    case "death_save": {
      const outcome =
        ref !== undefined && Object.hasOwn(n.deathSave, ref)
          ? (ref as keyof typeof n.deathSave)
          : undefined;
      if (outcome === undefined) return fallback;
      const tone =
        outcome === "success" || outcome === "stable" || outcome === "revived"
          ? "success"
          : "failure";
      return { text: n.deathSave[outcome](name), tone };
    }
    case "stabilize":
      return { text: n.stabilized(name), tone: "success" };
    case "arcane_recovery":
      return { text: n.arcaneRecovery(name) };
    case "set_spells":
      return { text: n.spellsUpdated(name) };
    case "set_portrait":
      return { text: n.portraitChanged(name) };
    case "short_rest":
      return { text: n.shortRest };
    case "long_rest":
      return { text: n.longRest };
    case "create":
      return { text: n.created(name) };
  }
}

/**
 * The notice of an event in the language of `t`; `undefined` for an event the column does not show (a token move).
 * `labels` turns the map and zone names of a map event into the ones shown.
 */
export function noticeFor(
  event: EventData,
  t: Strings,
  labels: MapLabels = plainLabels,
): Notice | undefined {
  switch (event.type) {
    case "campaign":
      return { text: t.campaignStarted(event.payload.name) };
    case "roll": {
      const { reason, breakdown } = event.payload;
      return { text: `${reason ?? t.notice.roll} · ${String(breakdown.total)}` };
    }
    case "check": {
      const { characterName, label, breakdown } = event.payload;
      const head = `${characterName} · ${checkLabel(label, t)}`;
      if (breakdown === undefined) {
        return { text: `${head} · ${t.autoFailShort} ${outcomeMark("failure")}`, tone: "failure" };
      }
      const mark = outcomeMark(breakdown.outcome);
      const critical = breakdown.critical === "hit" ? ` · ${t.naturalCritical}` : "";
      return {
        text: `${head} · ${String(breakdown.total)}${mark === "" ? "" : ` ${mark}`}${critical}`,
        tone: rollTone(breakdown),
      };
    }
    case "character_change": {
      const { characterName, changes } = event.payload;
      const notices = changes.map((change) => changeNotice(characterName, change, t));
      return {
        text: notices.map((notice) => notice.text).join("; "),
        tone: notices.find((n) => n.tone)?.tone,
      };
    }
    case "puzzle": {
      const { action } = event.payload;
      const tone =
        action === "attempt_correct"
          ? "success"
          : action === "attempt_incorrect"
            ? "failure"
            : undefined;
      return { text: eventText(event, t), tone };
    }
    case "recap":
      return { text: t.sessionSaved };
    case "ask":
      return undefined;
    case "map": {
      const { mapId, loaded, revealed = [] } = event.payload;
      if (loaded === true && mapId !== undefined)
        return { text: t.notice.newMap(labels.map(mapId)) };
      return revealed.length === 0
        ? undefined
        : { text: t.notice.newZones(revealed.map((zone) => labels.zone(zone, mapId)).join(", ")) };
    }
  }
}

function xpGain(event: EventData): { characterId: string; amount: number } | undefined {
  if (event.type !== "character_change") return undefined;
  const [only, ...rest] = event.payload.changes;
  return only?.type === "xp" && only.amount !== undefined && rest.length === 0
    ? { characterId: event.payload.characterId, amount: only.amount }
    : undefined;
}

/**
 * The notices of `events` (newest first), skipping the events that have none. Gains of the same XP by different
 * characters within `XP_GROUP_MS` become one party notice carrying the id of the newest of them.
 */
export function noticesFor(
  events: readonly EventRecord[],
  t: Strings,
  labels: MapLabels = plainLabels,
): PartyNotice[] {
  const notices: PartyNotice[] = [];
  let group:
    { amount: number; at: number; characters: Set<string>; notice: PartyNotice } | undefined;
  for (const event of events) {
    const xp = xpGain(event);
    const at = Date.parse(event.createdAt);
    if (
      xp !== undefined &&
      group?.amount === xp.amount &&
      !group.characters.has(xp.characterId) &&
      Math.abs(group.at - at) <= XP_GROUP_MS
    ) {
      group.characters.add(xp.characterId);
      group.notice.text = t.notice.partyXp(xp.amount);
      continue;
    }
    const notice = noticeFor(event, t, labels);
    group = undefined;
    if (notice === undefined) continue;
    const partyNotice = { id: event.id, ...notice };
    notices.push(partyNotice);
    if (xp !== undefined)
      group = { amount: xp.amount, at, characters: new Set([xp.characterId]), notice: partyNotice };
  }
  return notices;
}
