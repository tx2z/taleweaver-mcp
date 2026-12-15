import { abilityIdSchema, attackText, deriveSheet, hitPointsText, signed, type CharacterSheet } from "@taleweaver/core"
import { Badge } from "@/components/ui/8bit/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/8bit/card"
import { Sprite } from "@/components/Sprite"
import { classIcon, conditionIcon, portrait } from "@/lib/sprites"

const MAX_ATTACKS = 3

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
  const conditions = [
    ...derived.conditions,
    ...(derived.exhaustion > 0 ? [`exhaustion ${String(derived.exhaustion)}`] : []),
  ]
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

function HitPointBar({ current, max }: { current: number; max: number }) {
  const percent = max > 0 ? Math.min(100, Math.max(0, (current / max) * 100)) : 0
  return (
    <div
      role="progressbar"
      aria-label="Hit points"
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={current}
      className="h-4 border-2 border-foreground bg-secondary"
    >
      <div className="h-full bg-destructive" style={{ width: `${String(percent)}%` }} />
    </div>
  )
}
