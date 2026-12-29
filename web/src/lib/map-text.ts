import type { Strings } from "@/lib/i18n";

type Line = (match: RegExpExecArray, t: Strings) => string;

const text = (match: RegExpExecArray, index: number): string => match[index] ?? "";

/** The lines the server writes for a map event, in English, each with the text it becomes in the campaign language. */
const mapLines: readonly [RegExp, Line][] = [
  [
    /^(.+) moved to (\d+,\d+) \((\d+) squares?(?:, (.+))?\)$/,
    (m, t) =>
      t.mapLines.moved(
        text(m, 1),
        text(m, 2),
        Number(text(m, 3)),
        text(m, 4)
          .split(", ")
          .filter((note) => note !== "")
          .map((note) => t.mapLines.notes[note] ?? note),
      ),
  ],
  [/^(.+) moved out of sight$/, (m, t) => t.mapLines.movedOutOfSight(text(m, 1))],
  [/^(.+) \(t\d+\) placed at (\d+,\d+)$/, (m, t) => t.mapLines.placed(text(m, 1), text(m, 2))],
  [/^reveals (.+)$/, (m, t) => t.mapLines.reveals(text(m, 1))],
  [/^(.+) takes (\d+) damage$/, (m, t) => t.mapLines.takesDamage(text(m, 1), Number(text(m, 2)))],
  [/^(.+) defeated$/, (m, t) => t.mapLines.defeated(text(m, 1))],
  [/^(.+) regains (\d+) HP$/, (m, t) => t.mapLines.regains(text(m, 1), Number(text(m, 2)))],
  [/^Combat: (.+)$/, (m, t) => t.mapLines.combat(text(m, 1))],
  [/^(.+) removed$/, (m, t) => t.mapLines.removed(text(m, 1))],
  [/^(.+) revealed$/, (m, t) => t.notice.newZones(text(m, 1))],
];

/** The text of a map event, whose lines the server joins with `; `, with each known line in the language of `t`. */
export function mapEventText(eventText: string, t: Strings): string {
  return eventText
    .split("; ")
    .map((line) => {
      for (const [pattern, render] of mapLines) {
        const match = pattern.exec(line);
        if (match !== null) return render(match, t);
      }
      return line;
    })
    .join("; ");
}
