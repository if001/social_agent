import { describe, expect, it } from "vitest";

import { ConcernReviewDecisionSchema, type ConcernReviewInput } from "../../src/application/concern-deactivation.js";
import { concernDeactivationSystemPrompt, concernReviewModelInput } from "../../src/infrastructure/agent/concern-deactivation-model.js";

const input: ConcernReviewInput = {
  agentId: "a",
  concern: { id: "c1", focus: "菌糸ネットワーク", motiveKinds: ["curiosity"], status: "active" },
  signals: { keepReviewCount: 2, mood: { updatedAt: "2026-01-01T00:00:00.000Z", levels: {} } }
};

describe("concern deactivation model", () => {
  it("FR-123: sends only the Concern view and deterministic signals to the model", () => {
    expect(concernReviewModelInput(input)).toEqual({ concern: { focus: "菌糸ネットワーク", motiveKinds: ["curiosity"] }, signals: input.signals });
    expect(concernReviewModelInput(input)).toMatchObject({ signals: { mood: { levels: {} } } });
  });

  it("FR-123: prompt covers keep-count stagnation and one-keep guard", () => {
    expect(concernDeactivationSystemPrompt).toContain("stagnant");
    expect(concernDeactivationSystemPrompt).toContain("bored");
    expect(concernDeactivationSystemPrompt).toContain("keepReviewCountが5回以上");
    expect(concernDeactivationSystemPrompt).toContain("boredはMoodのboredomが高い");
    expect(concernDeactivationSystemPrompt).toContain("keepReviewCountが5回以上でなくても");
    expect(concernDeactivationSystemPrompt).toContain("Commitment");
    expect(concernDeactivationSystemPrompt).toContain("satisfied:");
    expect(concernDeactivationSystemPrompt).toContain("abandoned:");
    expect(concernDeactivationSystemPrompt).toContain("superseded:");
    expect(concernDeactivationSystemPrompt).toContain("stale:");
  });

  it("FR-123: close requires a closeReason; keep does not", () => {
    expect(ConcernReviewDecisionSchema.safeParse({ decision: "keep", reason: "続ける" }).success).toBe(true);
    expect(ConcernReviewDecisionSchema.safeParse({ decision: "close", reason: "閉じる" }).success).toBe(false);
    expect(ConcernReviewDecisionSchema.safeParse({ decision: "close", reason: "閉じる", closeReason: "stagnant" }).success).toBe(true);
    expect(ConcernReviewDecisionSchema.safeParse({ decision: "close", reason: "reset", closeReason: "reset" }).success).toBe(false);
  });
});
