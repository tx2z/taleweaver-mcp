import { z } from "zod";

export const levelXpThresholdSchema = z.object({ level: z.int().min(2), xp: z.int().min(0) });
export type LevelXpThreshold = z.infer<typeof levelXpThresholdSchema>;

/** Experience points needed to reach each character level from 2 to 3 (SRD Character Advancement table). */
export const levelXpThresholds: readonly LevelXpThreshold[] = [
  { level: 2, xp: 300 },
  { level: 3, xp: 900 },
];

export const abilityScoreGenerationSchema = z.object({
  standardArray: z.array(z.int()).length(6),
  pointBuy: z.object({
    budget: z.int(),
    costs: z.array(z.object({ score: z.int(), cost: z.int() })),
  }),
});
export type AbilityScoreGeneration = z.infer<typeof abilityScoreGenerationSchema>;

export const abilityScoreGeneration: AbilityScoreGeneration = {
  standardArray: [15, 14, 13, 12, 10, 8],
  pointBuy: {
    budget: 27,
    costs: [
      { score: 8, cost: 0 },
      { score: 9, cost: 1 },
      { score: 10, cost: 2 },
      { score: 11, cost: 3 },
      { score: 12, cost: 4 },
      { score: 13, cost: 5 },
      { score: 14, cost: 7 },
      { score: 15, cost: 9 },
    ],
  },
};

/** Background ability score increase: one of these distributions over the background's three abilities, capped at `maxScore`. */
export const backgroundAbilityIncreaseSchema = z.object({
  distributions: z.array(z.array(z.int().min(1)).min(1)),
  maxScore: z.int(),
});
export type BackgroundAbilityIncrease = z.infer<typeof backgroundAbilityIncreaseSchema>;

export const backgroundAbilityIncrease: BackgroundAbilityIncrease = {
  distributions: [
    [2, 1],
    [1, 1, 1],
  ],
  maxScore: 20,
};
