import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  ASK_OPTIONS_MAX,
  ASK_OPTIONS_MIN,
  ASK_OPTION_MAX,
  ASK_QUESTION_MAX,
} from "@taleweaver/core";
import { z } from "zod";
import {
  campaignIdField,
  characterField,
  registerTool,
  requireCampaign,
  resolveCharacter,
  type ToolContext,
} from "./context.js";

export function registerAskTools(server: McpServer, ctx: ToolContext): void {
  registerTool(server, {
    name: "ask",
    title: "Show a decision on the table screen",
    description:
      "Show a decision on the table screen: the named player's question and its options. Write it in the campaign language. Call it only when you offer options, before your final message: the screen holds it back while the narration is read aloud.",
    input: {
      campaign_id: campaignIdField,
      character: characterField,
      question: z
        .string()
        .trim()
        .min(1)
        .max(
          ASK_QUESTION_MAX,
          `question must be at most ${String(ASK_QUESTION_MAX)} characters: shorten it.`,
        )
        .describe(`The question for the player, at most ${String(ASK_QUESTION_MAX)} characters.`),
      options: z
        .array(
          z
            .string()
            .trim()
            .min(1)
            .max(
              ASK_OPTION_MAX,
              `each option must be at most ${String(ASK_OPTION_MAX)} characters: shorten it.`,
            ),
        )
        .min(
          ASK_OPTIONS_MIN,
          `send ${String(ASK_OPTIONS_MIN)} or ${String(ASK_OPTIONS_MAX)} options.`,
        )
        .max(
          ASK_OPTIONS_MAX,
          `send ${String(ASK_OPTIONS_MIN)} or ${String(ASK_OPTIONS_MAX)} options.`,
        )
        .describe(
          `${String(ASK_OPTIONS_MIN)} or ${String(ASK_OPTIONS_MAX)} options, each at most ${String(ASK_OPTION_MAX)} characters; never "something else", the screen adds it.`,
        ),
    },
    run: async (args, uid) => {
      const campaign = await requireCampaign(ctx, uid, args.campaign_id);
      const member = resolveCharacter(await ctx.store.listCharacters(campaign.id), args.character);
      await ctx.store.addEvent(campaign.id, {
        type: "ask",
        createdAt: ctx.now(),
        payload: {
          characterId: member.id,
          characterName: member.sheet.name,
          question: args.question,
          options: args.options,
        },
      });
      return "Sent. Next: write the whole narration as your final message, ending with this question and its options.";
    },
  });
}
