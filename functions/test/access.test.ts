import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { idFrom, startHarness, type Harness } from "./harness.js";
import { fighter } from "./fixtures.js";
import { MCP_RATE_MAX_REQUESTS } from "../src/shell/app.js";

let harness: Harness;

beforeAll(async () => {
  harness = await startHarness();
});
afterAll(async () => {
  await harness.close();
});
beforeEach(async () => {
  await harness.clearFirestore();
});

const initialize = {
  jsonrpc: "2.0",
  id: 1,
  method: "initialize",
  params: {
    protocolVersion: "2025-03-26",
    capabilities: {},
    clientInfo: { name: "raw", version: "1" },
  },
};

function post(headers: Record<string, string>, path = "/mcp", target = harness): Promise<Response> {
  return fetch(new URL(path, target.url), {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      ...headers,
    },
    body: JSON.stringify(initialize),
  });
}

describe("authentication", () => {
  it("answers 401 with a Bearer challenge when the token is missing", async () => {
    const response = await post({});
    expect(response.status).toBe(401);
    const challenge = response.headers.get("www-authenticate") ?? "";
    expect(challenge).toContain('Bearer error="invalid_token"');
    expect(challenge).toContain(
      `resource_metadata="${new URL("/.well-known/oauth-protected-resource/mcp", harness.url).href}"`,
    );
  });

  it("answers 401 for a token that is not valid", async () => {
    const response = await post({ authorization: "Bearer nope" });
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toContain("Bearer");
  });

  it("answers 500 when the verifier throws, without leaking the error", async () => {
    const response = await post({ authorization: "Bearer token-boom" });
    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain("exploded");
  });

  it("serves a valid token and rejects other methods and paths", async () => {
    expect((await post({ authorization: "Bearer token-alice" })).status).toBe(200);
    const get = await fetch(harness.url, { headers: { authorization: "Bearer token-alice" } });
    expect(get.status).toBe(405);
    expect((await post({ authorization: "Bearer token-alice" }, "/other")).status).toBe(404);
  });
});

describe("server icons", () => {
  it("declares the icons on the public origin in the initialize result", async () => {
    const response = await post({ authorization: "Bearer token-alice" });
    const body: unknown = JSON.parse(await response.text());
    expect(body).toMatchObject({
      result: {
        serverInfo: {
          icons: [
            { src: `${harness.baseUrl}/favicon.svg`, mimeType: "image/svg+xml" },
            { src: `${harness.baseUrl}/icon-512.png`, mimeType: "image/png" },
          ],
        },
      },
    });
  });
});

describe("origin", () => {
  it("rejects any request that carries an Origin, even with a valid token", async () => {
    const response = await post({
      authorization: "Bearer token-alice",
      origin: "https://app.example",
    });
    expect(response.status).toBe(403);
  });

  it("serves requests without an Origin", async () => {
    expect((await post({ authorization: "Bearer token-alice" })).status).toBe(200);
  });
});

describe("rate limit", () => {
  it("answers 429 to a user over the limit and keeps serving the others", async () => {
    const limited = await startHarness(false, true);
    try {
      const alice = { authorization: "Bearer token-alice" };
      for (let count = 0; count < MCP_RATE_MAX_REQUESTS; count += 1) {
        expect((await post(alice, "/mcp", limited)).status).toBe(200);
      }
      expect((await post(alice, "/mcp", limited)).status).toBe(429);
      expect((await post({ authorization: "Bearer token-bob" }, "/mcp", limited)).status).toBe(200);
    } finally {
      await limited.close();
    }
  });
});

describe("tools", () => {
  it("lists every Phase 1 tool with a description", async () => {
    const session = await harness.connect("token-alice");
    const { tools } = await session.client.listTools();
    expect(tools.map((tool) => tool.name).sort()).toEqual(
      [
        "ask",
        "check",
        "create_campaign",
        "create_character",
        "get_character",
        "list_campaigns",
        "list_maps",
        "list_packs",
        "lookup",
        "map",
        "puzzle_attempt",
        "puzzle_hint",
        "roll",
        "save_recap",
        "set_tutorial",
        "start_session",
        "update_character",
      ].sort(),
    );
    expect(tools.every((tool) => (tool.description ?? "").length > 20)).toBe(true);
    await session.close();
  });

  it("lists the new and continue game prompts and returns their message", async () => {
    const session = await harness.connect("token-alice");
    const { prompts } = await session.client.listPrompts();
    expect(prompts.map((prompt) => prompt.name).sort()).toEqual([
      "continuar-partida",
      "nueva-partida",
    ]);
    const promptText = async (name: string) => {
      const prompt = await session.client.getPrompt({ name });
      const content = prompt.messages[0]?.content;
      return content?.type === "text" ? content.text : "";
    };
    expect(await promptText("nueva-partida")).toContain("list_packs");
    expect(await promptText("continuar-partida")).toContain("list_campaigns");
    await session.close();
  });
});

describe("multi-user isolation", () => {
  it("hides a campaign and its characters from other users", async () => {
    const alice = await harness.connect("token-alice");
    const bob = await harness.connect("token-bob");
    const created = await alice.call("create_campaign", {
      pack_id: "aethermoor",
      name: "Alice's game",
    });
    const campaignId = idFrom(created.text);
    await alice.call("create_character", { campaign_id: campaignId, sheet: fighter });

    expect((await bob.call("list_campaigns", {})).text).toContain("No campaigns yet");
    expect((await alice.call("list_campaigns", {})).text).toContain(campaignId);
    for (const [tool, args] of [
      ["start_session", {}],
      ["get_character", { character: "Brunhild" }],
      ["lookup", { query: "goblin" }],
      ["roll", { expression: "1d20" }],
      ["ask", { character: "Brunhild", question: "What now?", options: ["Run", "Fight"] }],
      ["list_maps", {}],
      ["map", { actions: [{ type: "load", map_id: "crystal-caves" }] }],
      ["save_recap", { summary: "x", open_threads: [], current_scene: "y" }],
      ["set_tutorial", { on: false }],
      ["create_character", { sheet: fighter }],
    ] as const) {
      const result = await bob.call(tool, { campaign_id: campaignId, ...args });
      expect(result.isError, tool).toBe(true);
      expect(result.text, tool).toContain("not found");
    }
    await alice.close();
    await bob.close();
  });

  it("rejects an unknown pack with the available ones", async () => {
    const alice = await harness.connect("token-alice");
    const result = await alice.call("create_campaign", { pack_id: "nope", name: "x" });
    expect(result.isError).toBe(true);
    expect(result.text).toContain("aethermoor");
    await alice.close();
  });
});
