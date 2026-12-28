import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerAskTools } from "./tools/ask.js";
import { registerCampaignTools } from "./tools/campaigns.js";
import { registerCharacterTools } from "./tools/characters.js";
import type { ToolContext } from "./tools/context.js";
import { registerDiceTools } from "./tools/dice.js";
import { registerMapTools } from "./tools/map.js";
import { registerPrompts } from "./prompts.js";
import { registerPuzzleTools } from "./tools/puzzles.js";
import { registerRecapTools } from "./tools/recap.js";

export function createMcpServer(ctx: ToolContext): McpServer {
  const server = new McpServer({
    name: "taleweaver",
    version: "0.1.0",
    icons: [
      { src: `${ctx.publicBaseUrl}/favicon.svg`, mimeType: "image/svg+xml", sizes: ["any"] },
      { src: `${ctx.publicBaseUrl}/icon-512.png`, mimeType: "image/png", sizes: ["512x512"] },
    ],
  });
  registerAskTools(server, ctx);
  registerCampaignTools(server, ctx);
  registerCharacterTools(server, ctx);
  registerDiceTools(server, ctx);
  registerMapTools(server, ctx);
  registerPuzzleTools(server, ctx);
  registerRecapTools(server, ctx);
  registerPrompts(server);
  return server;
}
