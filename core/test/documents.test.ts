import { describe, expect, it } from "vitest";
import { campaignSchema } from "../src/documents.js";

describe("campaignSchema", () => {
  it("reads a campaign stored without a reading pace as normal", () => {
    const stored = {
      ownerUid: "alice",
      packId: "aethermoor",
      name: "The Lost Crown",
      language: "en",
      createdAt: "2026-12-13T10:00:00.000Z",
      currentScene: "",
      recapCount: 0,
    };
    expect(campaignSchema.parse(stored).readingPace).toBe("normal");
  });
});
