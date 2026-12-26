import type { RulesLibrary } from "./library.js";

/** Rules every `check`/`roll` depends on; start_session returns their full text, everything else as an index. */
export const ESSENTIAL_RULE_IDS: readonly string[] = [
  "d20-tests",
  "advantage-and-disadvantage",
  "ability-checks",
];

export interface RuleRef {
  id: string;
  name: string;
}

export interface RulesForLevel {
  essential: (RuleRef & { text: string })[];
  index: { category: string; rules: RuleRef[] }[];
}

/** Rules unlocked at `level` or below: the essentials in full, the rest as an id/name index per category. */
export function rulesForLevel(rules: RulesLibrary, level: number): RulesForLevel {
  const essential: RulesForLevel["essential"] = [];
  const categories = new Map<string, RuleRef[]>();
  for (const doc of rules.docs) {
    if (doc.meta.type !== "rule" || doc.meta.level > level) continue;
    const { id, name } = doc.meta;
    if (ESSENTIAL_RULE_IDS.includes(id)) {
      essential.push({ id, name, text: doc.body.replace(/^# .*\r?\n+/, "") });
      continue;
    }
    const category = doc.dir === "" ? "general" : doc.dir;
    categories.set(category, [...(categories.get(category) ?? []), { id, name }]);
  }
  essential.sort((a, b) => ESSENTIAL_RULE_IDS.indexOf(a.id) - ESSENTIAL_RULE_IDS.indexOf(b.id));
  const index = [...categories].map(([category, list]) => ({ category, rules: list }));
  return { essential, index };
}
