import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { prompts } from "../core/prompts.js";

/** Registers the optional slash-command entry points; every instruction that matters lives in the tool replies. */
export function registerPrompts(server: McpServer): void {
  for (const { name, title, description, text } of prompts) {
    server.registerPrompt(name, { title, description }, () => ({
      messages: [{ role: "user", content: { type: "text", text } }],
    }));
  }
}
