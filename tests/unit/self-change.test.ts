import { describe, expect, it } from "vitest";

import { SelfChangeReflectorOutputSchema } from "../../src/application/self-change.js";

describe("SelfChange", () => {
  it("AC-35, FR-129: requires a bounded SelfChange observation schema", () => {
    expect(SelfChangeReflectorOutputSchema.safeParse({}).success).toBe(true);
    const result = SelfChangeReflectorOutputSchema.parse({ selfChange: { changed: "Relationshipが更新された", preserved: "他の関係は維持された", reason: "経験を照合した", uncertainty: "変化の程度は不明" } });
    expect(result.selfChange?.changed).toContain("Relationship");
    expect(result.selfChange).not.toHaveProperty("before");
  });
});
