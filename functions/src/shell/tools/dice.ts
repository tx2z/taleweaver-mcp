import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  buildD20Input,
  checkRequestSchema,
  d20Test,
  formatBreakdown,
  rollDice,
  rollInputSchema,
  type CharacterRecord,
  type CheckRequest,
  type D20Breakdown,
} from "@taleweaver/core";
import { ToolError } from "../../core/errors.js";
import {
  campaignIdField,
  characterField,
  derive,
  reasonField,
  registerTool,
  requireCampaign,
  resolveCharacter,
  type ToolContext,
} from "./context.js";

export interface CheckOutcome {
  text: string;
  /** Absent when no DC was given. */
  succeeded: boolean | undefined;
}

/** Builds the character's check with core, rolls it, logs a `check` event and describes the result. */
export async function performCheck(
  ctx: ToolContext,
  campaignId: string,
  member: CharacterRecord,
  request: CheckRequest,
  reason: string | undefined,
): Promise<CheckOutcome> {
  const built = buildD20Input(derive(member.sheet), request);
  if (!built.ok) {
    throw new ToolError(built.error.message);
  }
  const { label, autoFail, advantageSources, disadvantageSources, notes } = built.value;
  const subject = { characterId: member.id, characterName: member.sheet.name, label };
  const heading = `${member.sheet.name}: ${label}${reason === undefined ? "" : ` (${reason})`}`;

  if (autoFail !== undefined) {
    await ctx.store.addEvent(campaignId, {
      type: "check",
      createdAt: ctx.now(),
      payload: { ...subject, ...(reason === undefined ? {} : { reason }), autoFail },
    });
    return { text: `${heading}\n${autoFail} No roll is made.`, succeeded: false };
  }

  const rolled = d20Test(built.value.input, ctx.rng);
  if (!rolled.ok) {
    throw new ToolError(rolled.error.message);
  }
  const breakdown: D20Breakdown = rolled.value;
  await ctx.store.addEvent(campaignId, {
    type: "check",
    createdAt: ctx.now(),
    payload: {
      ...subject,
      ...(reason === undefined ? {} : { reason }),
      breakdown,
      ...(request.dieValues === undefined ? {} : { physical: true as const }),
    },
  });
  const sources = [
    ...(advantageSources.length > 0 ? [`Advantage from: ${advantageSources.join(", ")}.`] : []),
    ...(disadvantageSources.length > 0
      ? [`Disadvantage from: ${disadvantageSources.join(", ")}.`]
      : []),
    ...notes.map((note) => `Note: ${note}`),
  ];
  return {
    text: [heading, formatBreakdown(breakdown), ...sources].join("\n"),
    succeeded: breakdown.outcome === undefined ? undefined : breakdown.outcome === "success",
  };
}

export function registerDiceTools(server: McpServer, ctx: ToolContext): void {
  registerTool(server, {
    name: "roll",
    title: "Roll free dice",
    description:
      "Roll free dice such as 1d20, 2d6+3 or 4d6kh3 for monsters, damage, random tables and anything that is not a party character's check. Set critical for the damage of a critical hit. Party character rolls: call only after the player gave the dice values (physical) or said yes to the app roll. Players with physical dice: pass die_values. Read the breakdown aloud. The reason is shown to the players on the web, so never put secrets in it.",
    input: {
      campaign_id: campaignIdField,
      expression: rollInputSchema.shape.expression,
      critical: rollInputSchema.shape.critical,
      die_values: rollInputSchema.shape.dieValues,
      reason: reasonField,
    },
    run: async (args, uid) => {
      const campaign = await requireCampaign(ctx, uid, args.campaign_id);
      const rolled = rollDice(
        { expression: args.expression, critical: args.critical, dieValues: args.die_values },
        ctx.rng,
      );
      if (!rolled.ok) {
        throw new ToolError(rolled.error.message);
      }
      const breakdown = rolled.value;
      await ctx.store.addEvent(campaign.id, {
        type: "roll",
        createdAt: ctx.now(),
        payload: {
          ...(args.reason === undefined ? {} : { reason: args.reason }),
          breakdown,
          ...(args.die_values === undefined ? {} : { physical: true as const }),
        },
      });
      return `${args.reason === undefined ? "" : `${args.reason}: `}${formatBreakdown(breakdown)}\nNext: narrate the result; apply any damage or healing with update_character.`;
    },
  });

  registerTool(server, {
    name: "check",
    title: "Make a character check",
    description:
      "Make a party character roll an ability check, skill check, saving throw, attack or initiative. The server applies the sheet and inventory modifiers and returns the breakdown and, with dc, success or failure (for attacks, dc is the target's AC). Party character rolls: call only after the player gave the dice values (physical) or said yes to the app roll. Players with physical dice: pass die_values. For tool checks pass tool. Not for monsters: use roll. The reason is shown to the players on the web, so never put secrets in it.",
    input: {
      campaign_id: campaignIdField,
      character: characterField,
      kind: checkRequestSchema.shape.kind,
      name: checkRequestSchema.shape.name,
      dc: checkRequestSchema.shape.dc,
      advantage: checkRequestSchema.shape.advantage,
      die_values: checkRequestSchema.shape.dieValues,
      against: checkRequestSchema.shape.against,
      tool: checkRequestSchema.shape.tool,
      reason: reasonField,
    },
    run: async (args, uid) => {
      const campaign = await requireCampaign(ctx, uid, args.campaign_id);
      const member = resolveCharacter(await ctx.store.listCharacters(campaign.id), args.character);
      const outcome = await performCheck(
        ctx,
        campaign.id,
        member,
        {
          kind: args.kind,
          name: args.name,
          dc: args.dc,
          advantage: args.advantage,
          dieValues: args.die_values,
          against: args.against,
          tool: args.tool,
        },
        args.reason,
      );
      const next =
        args.kind === "attack" && outcome.succeeded === true
          ? "Next: stop and ask the player for the damage roll (physical dice values, or a yes for the app roll; a critical hit doubles the dice), then call roll (critical: true on a critical hit). A party member hit by a monster takes damage dice through update_character instead: that roll is the DM's."
          : "Next: narrate the outcome and record any change to the character with update_character.";
      return `${outcome.text}\n${next}`;
    },
  });
}
