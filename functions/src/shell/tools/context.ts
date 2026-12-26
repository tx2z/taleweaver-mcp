import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import {
  deriveSheet,
  idPattern,
  type CampaignRecord,
  type CharacterRecord,
  type CharacterSheet,
  type DerivedSheet,
  type Rng,
} from "@taleweaver/core";
import { z } from "zod";
import type { Content } from "../content.js";
import { ToolError, describeError } from "../../core/errors.js";
import type { Store } from "../store/store.js";

export interface ToolContext {
  store: Store;
  content: Content;
  rng: Rng;
  /** Public origin of the app, without a trailing slash; where the players open the web. */
  publicBaseUrl: string;
  /** Current time as an ISO 8601 string. */
  now: () => string;
}

export interface ToolSpec<S extends z.ZodRawShape> {
  name: string;
  /** Short human-readable name shown by clients. */
  title: string;
  description: string;
  input: S;
  readOnly?: boolean;
  /** Runs the tool and returns the text the AI reads. */
  run: (args: z.output<z.ZodObject<S>>, uid: string) => Promise<string>;
}

export const campaignIdField = z
  .string()
  .regex(
    idPattern,
    "campaign_id must be 1 to 64 letters, digits, '-' or '_': copy it from list_campaigns.",
  )
  .describe("Campaign id from list_campaigns or create_campaign.");
export const characterField = z
  .string()
  .trim()
  .min(1)
  .max(64, "character must be at most 64 characters: send the character's name or id.")
  .describe("Character id or name (case-insensitive).");
export const reasonField = z
  .string()
  .trim()
  .max(200, "reason must be at most 200 characters: shorten it.")
  .optional()
  .describe(
    "What the roll is for, in the campaign language. It is shown to the players on the web: never put secrets in it.",
  );

const uidSchema = z.string().min(1);

const failureText =
  "The server failed to run this tool. Try again; if it keeps failing, tell the user.";

/** Registers a tool whose handler receives the authenticated uid and reports `ToolError`s as tool errors. */
export function registerTool<S extends z.ZodRawShape>(server: McpServer, spec: ToolSpec<S>): void {
  const shape: z.ZodRawShape = spec.input;
  const inputSchema = z.object(spec.input);
  server.registerTool(
    spec.name,
    {
      title: spec.title,
      description: spec.description,
      inputSchema: shape,
      annotations: {
        title: spec.title,
        readOnlyHint: spec.readOnly === true,
        destructiveHint: false,
        openWorldHint: false,
      },
    },
    async (args, extra): Promise<CallToolResult> => {
      try {
        const uid = uidSchema.parse(extra.authInfo?.extra?.["uid"]);
        const text = await spec.run(inputSchema.parse(args), uid);
        return { content: [{ type: "text", text }] };
      } catch (error) {
        if (error instanceof ToolError) {
          return { isError: true, content: [{ type: "text", text: error.message }] };
        }
        console.error(`Tool ${spec.name} failed: ${describeError(error)}`);
        return { isError: true, content: [{ type: "text", text: failureText }] };
      }
    },
  );
}

export async function requireCampaign(
  ctx: ToolContext,
  uid: string,
  campaignId: string,
): Promise<CampaignRecord> {
  const campaign = await ctx.store.getCampaign(uid, campaignId);
  if (campaign === undefined) {
    throw new ToolError(
      `Campaign "${campaignId}" not found. Call list_campaigns for the ids of your campaigns.`,
    );
  }
  return campaign;
}

export function requirePack(ctx: ToolContext, campaign: CampaignRecord) {
  const pack = ctx.content.packs.get(campaign.packId);
  if (pack === undefined) {
    throw new ToolError(
      `The pack "${campaign.packId}" of this campaign is no longer available on the server.`,
    );
  }
  return pack;
}

/** Finds a party member by id or by name (case-insensitive); an unknown or ambiguous reference lists the party. */
export function resolveCharacter(
  party: readonly CharacterRecord[],
  reference: string,
): CharacterRecord {
  const wanted = reference.trim().toLowerCase();
  const matches = party.filter(
    (member) => member.id === reference.trim() || member.sheet.name.toLowerCase() === wanted,
  );
  const [match] = matches;
  if (matches.length === 1 && match !== undefined) {
    return match;
  }
  const names = party.map((member) => member.sheet.name).join(", ");
  const roster =
    party.length === 0
      ? "The party has no characters yet; call create_character."
      : `Party: ${names}.`;
  throw new ToolError(
    `${matches.length === 0 ? `No character "${reference}" in this campaign.` : `"${reference}" matches several characters.`} ${roster}`,
  );
}

/** The derived sheet; a stored sheet that no longer derives needs repair, which retrying cannot fix. */
export function derive(sheet: CharacterSheet): DerivedSheet {
  const derived = deriveSheet(sheet);
  if (!derived.ok) {
    throw new ToolError(
      `The stored sheet of "${sheet.name}" needs repair: ${derived.error.message} Retrying will not fix it: tell the user.`,
    );
  }
  return derived.value;
}
