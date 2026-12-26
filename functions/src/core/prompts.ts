export interface PromptSpec {
  name: string;
  title: string;
  description: string;
  text: string;
}

export const prompts: readonly PromptSpec[] = [
  {
    name: "nueva-partida",
    title: "Nueva partida",
    description: "Start a new TaleWeaver game, guided step by step.",
    text: "Start a new TaleWeaver game: call list_packs and follow the tool replies step by step. Talk to the players in their language.",
  },
  {
    name: "continuar-partida",
    title: "Continuar partida",
    description: "Continue a saved TaleWeaver game.",
    text: "Continue a TaleWeaver game: call list_campaigns, ask the players which one, then call start_session and follow its next step. Talk to the players in their language.",
  },
];
