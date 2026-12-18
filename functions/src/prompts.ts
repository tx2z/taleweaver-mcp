import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"

interface PromptSpec {
  name: string
  title: string
  description: string
  text: string
}

const prompts: readonly PromptSpec[] = [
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
]

/** Registers the optional slash-command entry points; every instruction that matters lives in the tool replies. */
export function registerPrompts(server: McpServer): void {
  for (const { name, title, description, text } of prompts) {
    server.registerPrompt(name, { title, description }, () => ({
      messages: [{ role: "user", content: { type: "text", text } }],
    }))
  }
}
