import {
  abilityIdSchema,
  attackText,
  deriveSheet,
  hitPointsText,
  signed,
  type CharacterSheet,
  type DerivedSheet,
} from "@taleweaver/core"
import { Badge } from "@/components/ui/8bit/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/8bit/card"
import { Sprite } from "@/components/Sprite"
import { classIcon, conditionIcon, portrait } from "@/lib/sprites"

const MAX_ATTACKS = 3

export const NO_CHARACTERS = "No characters yet."

const conditionsOf = (derived: DerivedSheet): string[] => [
  ...derived.conditions,
  ...(derived.exhaustion > 0 ? [`exhaustion ${String(derived.exhaustion)}`] : []),
]

/** A character as the table sees it: every value comes from the core derivation of the stored sheet. */
export function PartyCard({ sheet }: { sheet: CharacterSheet }) {
  const result = deriveSheet(sheet)
  if (!result.ok) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-[0.7em]">{sheet.name}</CardTitle>
          <CardDescription>This sheet cannot be shown.</CardDescription>
        </CardHeader>
      </Card>
    )
  }
  const derived = result.value
  const { current, max } = derived.hitPoints
  const keyAttacks = derived.attacks.filter((attack) => attack.id !== "unarmed-strike").slice(0, MAX_ATTACKS)
  const conditions = conditionsOf(derived)
  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-3">
          <Sprite tile={portrait(derived.species.id, derived.class.id)} size="size-[4em]" />
          <div className="flex flex-col gap-2">
            <CardTitle className="text-[0.7em]">{derived.name}</CardTitle>
            <CardDescription className="flex items-center gap-2">
              <Sprite tile={classIcon(derived.class.id)} />
              <span>
                Level {derived.level} {derived.species.name} {derived.class.name} (player {derived.playerName})
              </span>
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <HitPointBar current={current} max={max} />
          <p className="font-pixel text-[0.7em]">{hitPointsText(derived.hitPoints)}</p>
        </div>
        <p>
          AC <span className="font-pixel">{derived.armorClass.total}</span>
        </p>
        <ul className="grid grid-cols-6 gap-1 text-center">
          {abilityIdSchema.options.map((id) => (
            <li key={id} aria-label={`${id.toUpperCase()} modifier ${signed(derived.abilities[id].modifier)}`}>
              <span className="block font-pixel text-[0.5em] text-muted-foreground">{id.toUpperCase()}</span>
              <span className="block font-pixel text-[0.8em]">{signed(derived.abilities[id].modifier)}</span>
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
  )
}

/** A collapsed party member: portrait, name and Hit Points, with the full card revealed on open. */
export function CollapsedPartyCard({ sheet }: { sheet: CharacterSheet }) {
  const result = deriveSheet(sheet)
  return (
    <details className="group border-4 border-foreground bg-card">
      <summary className="flex cursor-pointer items-center gap-3 p-3">
        {result.ok && <Sprite tile={portrait(result.value.species.id, result.value.class.id)} size="size-[3em]" />}
        <span className="min-w-0 flex-1 break-words font-pixel text-[0.7em]">{sheet.name}</span>
        {result.ok && <span className="font-pixel text-[0.7em]">{hitPointsText(result.value.hitPoints)}</span>}
      </summary>
      <div className="p-3 pt-0">
        <PartyCard sheet={sheet} />
      </div>
    </details>
  )
}

/**
 * A party member for the table screen. It sizes itself from its parent, which must declare `container-type: size`;
 * AC and conditions are left out when that parent is short.
 */
export function CompactPartyCard({ sheet }: { sheet: CharacterSheet }) {
  const result = deriveSheet(sheet)
  const derived = result.ok ? result.value : undefined
  return (
    <div className="flex size-full min-w-0 items-center gap-[3cqmin] overflow-hidden border-4 border-foreground bg-card p-[3cqmin]">
      {derived !== undefined && (
        <Sprite tile={portrait(derived.species.id, derived.class.id)} size="size-[clamp(2em,60cqh,6em)]" />
      )}
      <div className="flex min-w-0 flex-1 flex-col justify-center gap-[3cqh]">
        <p className="truncate font-pixel text-[clamp(0.8em,13cqh,1.6em)]">{sheet.name}</p>
        {derived === undefined ? (
          <p className="truncate">This sheet cannot be shown.</p>
        ) : (
          <>
            <HitPointBar
              current={derived.hitPoints.current}
              max={derived.hitPoints.max}
              className="h-[clamp(0.6em,9cqh,1.6em)]"
            />
            <p className="truncate font-pixel text-[clamp(0.7em,10cqh,1.3em)]">{hitPointsText(derived.hitPoints)}</p>
            <div className="flex items-center gap-[0.6em] text-[clamp(1em,10cqh,1.5em)] [@container(max-height:7em)]:hidden">
              <span className="shrink-0">
                AC <span className="font-pixel">{derived.armorClass.total}</span>
              </span>
              <ul aria-label="Conditions" className="flex min-w-0 gap-[0.3em] overflow-hidden">
                {conditionsOf(derived).map((condition) => (
                  <li key={condition} title={condition}>
                    <Sprite tile={conditionIcon(condition)} size="size-[1.2em]" />
                  </li>
                ))}
              </ul>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

function HitPointBar({ current, max, className = "h-4" }: { current: number; max: number; className?: string }) {
  const percent = max > 0 ? Math.min(100, Math.max(0, (current / max) * 100)) : 0
  return (
    <div
      role="progressbar"
      aria-label="Hit points"
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={current}
      className={`${className} border-2 border-foreground bg-secondary`}
    >
      <div className="h-full bg-destructive" style={{ width: `${String(percent)}%` }} />
    </div>
  )
}
