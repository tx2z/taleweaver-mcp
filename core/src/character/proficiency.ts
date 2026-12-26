import type { Background, CharacterClass, SkillId, Weapon, WeaponTraining } from "../srd/index.js";
import type { CharacterSheet } from "./sheet.js";

export function isProficientWith(weapon: Weapon, training: readonly WeaponTraining[]): boolean {
  return (
    training.includes(weapon.category) ||
    (weapon.category === "martial" &&
      training.includes("martial-finesse-or-light") &&
      (weapon.properties.includes("finesse") || weapon.properties.includes("light")))
  );
}

/**
 * Skills and tools the character is proficient in from every source: class, background, species and the picks of
 * feats (Skilled). Expertise is not included.
 */
export function proficiencySources(
  sheet: CharacterSheet,
  cls: CharacterClass,
  background: Background,
): { skills: Set<SkillId>; tools: Set<string> } {
  const { species, background: picks } = sheet;
  const backgroundTool =
    background.tool.kind === "fixed" ? [background.tool.tool] : (picks.tool ?? []);
  return {
    skills: new Set<SkillId>([
      ...sheet.skills,
      ...background.skills,
      ...(species.skill === undefined ? [] : [species.skill]),
      ...picks.feat.skills,
      ...(species.feat?.skills ?? []),
    ]),
    tools: new Set<string>([
      ...cls.toolProficiencies,
      ...[backgroundTool].flat(),
      ...picks.feat.tools,
      ...(species.feat?.tools ?? []),
    ]),
  };
}
