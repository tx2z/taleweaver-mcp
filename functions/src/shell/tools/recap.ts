import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { campaignIdField, registerTool, requireCampaign, type ToolContext } from "./context.js";

const MAX_SUMMARY = 3000;
const MAX_SCENE = 1000;
const MAX_THREADS = 10;
const MAX_THREAD = 200;

export function registerRecapTools(server: McpServer, ctx: ToolContext): void {
  registerTool(server, {
    name: "save_recap",
    title: "Save the session recap",
    description:
      "Save the session: the whole story so far, condensed (merge the previous recap shown by start_session with this session), the open threads and where the group is now. Write the summary, open threads and current scene in the campaign language. The summary must mention the rests taken and the resources spent or recovered (HP, spell slots, feature uses), so the next chat can reconcile the party state. Each save replaces the recap that start_session returns in the next chat. Call it when the session ends and at long pauses.",
    input: {
      campaign_id: campaignIdField,
      summary: z
        .string()
        .trim()
        .min(1)
        .max(
          MAX_SUMMARY,
          `summary is too long: condense the whole story to at most ${String(MAX_SUMMARY)} characters.`,
        )
        .describe(
          `The whole story so far, condensed to at most ${String(MAX_SUMMARY)} characters: merge the previous recap with this session, not just the latest events.`,
        ),
      open_threads: z
        .array(
          z
            .string()
            .trim()
            .min(1)
            .max(
              MAX_THREAD,
              `each thread must be at most ${String(MAX_THREAD)} characters: shorten it.`,
            ),
        )
        .max(
          MAX_THREADS,
          `at most ${String(MAX_THREADS)} open threads: merge or drop the least important.`,
        )
        .describe(
          `Unresolved plot threads, quests and promises: at most ${String(MAX_THREADS)}, each at most ${String(MAX_THREAD)} characters.`,
        ),
      current_scene: z
        .string()
        .trim()
        .min(1)
        .max(
          MAX_SCENE,
          `current_scene is too long: shorten it to at most ${String(MAX_SCENE)} characters.`,
        )
        .describe(
          `Where the group is and what is happening right now, at most ${String(MAX_SCENE)} characters.`,
        ),
    },
    run: async (args, uid) => {
      const campaign = await requireCampaign(ctx, uid, args.campaign_id);
      const n = await ctx.store.saveRecap(
        campaign.id,
        { summary: args.summary, openThreads: args.open_threads, currentScene: args.current_scene },
        ctx.now(),
      );
      return `Recap ${String(n)} saved. Next: tell the players the game is saved; in a new chat, start_session continues from here.`;
    },
  });
}
