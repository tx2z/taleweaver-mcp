import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";
import { startHarness, type Harness, type McpSession } from "./harness.js";

let harness: Harness;
let session: McpSession;

beforeAll(async () => {
  harness = await startHarness();
  session = await harness.connect("token-alice");
});
afterAll(async () => {
  await session.close();
  await harness.close();
});

/** Paths of the properties that have no description, found anywhere in a JSON Schema. */
function undescribedProperties(schema: unknown, path: string): string[] {
  const node = z.looseObject({}).safeParse(schema);
  if (!node.success) {
    return [];
  }
  const record: Record<string, unknown> = node.data;
  const problems: string[] = [];
  const properties = z.record(z.string(), z.unknown()).safeParse(record["properties"]);
  if (properties.success) {
    for (const [name, property] of Object.entries(properties.data)) {
      const described = z
        .looseObject({ description: z.string().min(5) })
        .safeParse(property).success;
      if (!described) {
        problems.push(`${path}.${name}`);
      }
      problems.push(...undescribedProperties(property, `${path}.${name}`));
    }
  }
  const children: [string, unknown][] = [
    ["items", record["items"]],
    ["additionalProperties", record["additionalProperties"]],
    ...["anyOf", "oneOf", "allOf"].flatMap((key) => {
      const list = z.array(z.unknown()).safeParse(record[key]);
      return list.success
        ? list.data.map((item, index): [string, unknown] => [`${key}[${String(index)}]`, item])
        : [];
    }),
  ];
  for (const [key, child] of children) {
    problems.push(...undescribedProperties(child, `${path}.${key}`));
  }
  return problems;
}

describe("tool definitions", () => {
  it("describes every property of every tool input, nested ones included", async () => {
    const { tools } = await session.client.listTools();
    expect(tools.length).toBeGreaterThan(10);
    for (const tool of tools) {
      expect(undescribedProperties(tool.inputSchema, tool.name), tool.name).toEqual([]);
    }
  });

  it("marks every tool as closed-world and non-destructive, with a title and the right read-only hint", async () => {
    const { tools } = await session.client.listTools();
    const readOnly = [
      "get_character",
      "list_campaigns",
      "list_maps",
      "list_packs",
      "lookup",
      "start_session",
    ];
    for (const tool of tools) {
      expect(tool.title, tool.name).toBeTruthy();
      expect(tool.annotations, tool.name).toMatchObject({
        destructiveHint: false,
        openWorldHint: false,
        readOnlyHint: readOnly.includes(tool.name),
      });
    }
  });

  it("answers with text content only", async () => {
    const result = await session.client.callTool({ name: "list_packs", arguments: {} });
    expect(result).not.toHaveProperty("structuredContent");
  });
});
