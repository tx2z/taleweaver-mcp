import {
  abilityIdSchema,
  attackText,
  deriveSheet,
  hitPointsText,
  signed,
  type CharacterSheet,
} from "@taleweaver/core";
import { Badge } from "@/components/ui/8bit/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/8bit/card";
import { Sprite } from "@/components/Sprite";
import { conditionName, useStrings } from "@/lib/i18n";
import {
  conditionsOf,
  displayItemName,
  hitPointsLine,
  resourcesOf,
} from "@/lib/party-text";
import { characterTile, classIcon, conditionIcon } from "@/lib/sprites";

const MAX_ATTACKS = 3;

export const NO_CHARACTERS = "No characters yet.";

/** A character as the table sees it: every value comes from the core derivation of the stored sheet. */
export function PartyCard({ sheet }: { sheet: CharacterSheet }) {
  const result = deriveSheet(sheet);
  if (!result.ok) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-[0.7em]">{sheet.name}</CardTitle>
          <CardDescription>This sheet cannot be shown.</CardDescription>
        </CardHeader>
      </Card>
    );
  }
  const derived = result.value;
  const { current, max } = derived.hitPoints;
  const keyAttacks = derived.attacks
    .filter((attack) => attack.id !== "unarmed-strike")
    .slice(0, MAX_ATTACKS);
  const conditions = conditionsOf(derived);
  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-3">
          <Sprite tile={characterTile(sheet)} size="size-[4em]" />
          <div className="flex flex-col gap-2">
            <CardTitle className="text-[0.7em]">{derived.name}</CardTitle>
            <CardDescription className="flex items-center gap-2">
              <Sprite tile={classIcon(derived.class.id)} />
              <span>
                Level {derived.level} {derived.species.name}{" "}
                {derived.class.name} (player {derived.playerName})
              </span>
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <HitPointBar current={current} max={max} />
          <p className="font-pixel text-[0.7em]">
            {hitPointsText(derived.hitPoints)}
          </p>
        </div>
        <p>
          AC <span className="font-pixel">{derived.armorClass.total}</span>
        </p>
        <ul className="grid grid-cols-6 gap-1 text-center">
          {abilityIdSchema.options.map((id) => (
            <li
              key={id}
              aria-label={`${id.toUpperCase()} modifier ${signed(derived.abilities[id].modifier)}`}
            >
              <span className="block font-pixel text-[0.5em] text-muted-foreground">
                {id.toUpperCase()}
              </span>
              <span className="block font-pixel text-[0.8em]">
                {signed(derived.abilities[id].modifier)}
              </span>
            </li>
          ))}
        </ul>
        {conditions.length > 0 && (
          <ul aria-label="Conditions" className="flex flex-wrap gap-3">
            {conditions.map((condition) => (
              <li key={condition}>
                <Badge variant="destructive" font="normal" className="gap-1">
                  <Sprite tile={conditionIcon(condition)} size="size-[1.2em]" />
                  {condition}
                </Badge>
              </li>
            ))}
          </ul>
        )}
        {keyAttacks.length > 0 && (
          <ul aria-label="Attacks">
            {keyAttacks.map((attack) => (
              <li key={attack.id}>{attackText(attack)}</li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

/** A collapsed party member: portrait, name and Hit Points, with the full card revealed on open. */
export function CollapsedPartyCard({ sheet }: { sheet: CharacterSheet }) {
  const result = deriveSheet(sheet);
  return (
    <details className="group border-4 border-foreground bg-card">
      <summary className="flex cursor-pointer items-center gap-3 p-3">
        {result.ok && <Sprite tile={characterTile(sheet)} size="size-[3em]" />}
        <span className="min-w-0 flex-1 break-words font-pixel text-[0.7em]">
          {sheet.name}
        </span>
        {result.ok && (
          <span className="font-pixel text-[0.7em]">
            {hitPointsText(result.value.hitPoints)}
          </span>
        )}
      </summary>
      <div className="p-3 pt-0">
        <PartyCard sheet={sheet} />
      </div>
    </details>
  );
}

/**
 * A party member for the table screen: portrait, full name, Hit Points, AC, conditions, spell slots and limited uses
 * left, and the inventory. It sizes itself from its parent, which must declare `container-type: size`; the resources
 * and inventory are left out when that parent is short.
 */
export function CompactPartyCard({ sheet }: { sheet: CharacterSheet }) {
  const t = useStrings();
  const result = deriveSheet(sheet);
  const derived = result.ok ? result.value : undefined;
  const resources =
    derived === undefined
      ? ""
      : resourcesOf(derived, t)
          .map(
            (resource) =>
              `${resource.name} ${String(resource.remaining)}/${String(resource.max)}`,
          )
          .join(" · ");
  const conditions = derived === undefined ? [] : conditionsOf(derived);
  return (
    <div className="flex size-full min-w-0 items-start gap-[3cqmin] overflow-hidden border-4 border-foreground bg-card p-[3cqmin]">
      {derived !== undefined && (
        <Sprite
          tile={characterTile(sheet)}
          size="size-[clamp(2em,35cqh,6em)]"
        />
      )}
      <div className="flex size-full min-w-0 flex-1 flex-col gap-[0.35em] overflow-hidden">
        <p className="line-clamp-2 font-pixel text-[clamp(0.7em,9cqh,1.3em)] leading-tight">
          {sheet.name}
        </p>
        {derived === undefined ? (
          <p className="truncate">{t.sheetUnavailable}</p>
        ) : (
          <>
            <HitPointBar
              current={derived.hitPoints.current}
              max={derived.hitPoints.max}
              label={t.hitPoints}
              className="h-[clamp(0.6em,7cqh,1.4em)] shrink-0"
            />
            <p className="flex flex-wrap gap-x-[0.8em] font-pixel text-[clamp(0.7em,8cqh,1.2em)]">
              <span>{hitPointsLine(derived.hitPoints, t)}</span>
              <span>
                {t.armorClassShort} {derived.armorClass.total}
              </span>
            </p>
            <ConditionList conditions={conditions} />
            <div className="flex min-h-0 flex-1 flex-col gap-[0.35em] overflow-hidden text-[clamp(0.8em,6.5cqh,1.1em)] leading-tight [@container(max-height:9em)]:hidden">
              {resources !== "" && <p aria-label={t.spellSlots}>{resources}</p>}
              {sheet.inventory.length > 0 && (
                <ul
                  aria-label={t.inventoryLabel}
                  className="flex min-h-0 flex-1 flex-wrap content-start gap-x-[0.8em] overflow-hidden text-muted-foreground"
                >
                  {sheet.inventory.map((item) => (
                    <li
                      key={item.id}
                      className={item.equipped ? "text-foreground" : ""}
                      title={item.equipped ? t.equipped : undefined}
                    >
                      {item.equipped ? "* " : ""}
                      {displayItemName(item, t)}
                      {item.quantity > 1 ? ` x${String(item.quantity)}` : ""}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/** The conditions of a character as icons with their names in the campaign language; nothing when there are none. */
export function ConditionList({
  conditions,
}: {
  conditions: readonly string[];
}) {
  const t = useStrings();
  if (conditions.length === 0) return null;
  return (
    <ul aria-label={t.conditionsLabel} className="flex flex-wrap gap-[0.4em]">
      {conditions.map((condition) => (
        <li key={condition} className="flex items-center gap-[0.2em]">
          <Sprite tile={conditionIcon(condition)} size="size-[1.2em]" />
          {condition.startsWith("exhaustion ")
            ? t.exhaustion(Number(condition.slice(11)))
            : conditionName(condition, t)}
        </li>
      ))}
    </ul>
  );
}

export function HitPointBar({
  current,
  max,
  label = "Hit points",
  className = "h-4",
}: {
  current: number;
  max: number;
  label?: string;
  className?: string;
}) {
  const percent =
    max > 0 ? Math.min(100, Math.max(0, (current / max) * 100)) : 0;
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={current}
      className={`${className} border-2 border-foreground bg-secondary`}
    >
      <div
        className="h-full bg-destructive motion-safe:[transition:width_1.2s_steps(8)]"
        style={{ width: `${String(percent)}%` }}
      />
    </div>
  );
}
