import { describe, expect, it } from "vitest";

import { ConcernReviewDecisionSchema, type ConcernReviewInput } from "../../src/application/concern-deactivation.js";
import { concernDeactivationSystemPrompt, concernReviewModelInput } from "../../src/infrastructure/agent/concern-deactivation-model.js";

const input: ConcernReviewInput = {
  agentId: "a",
  concern: { id: "c1", focus: "菌糸ネットワーク", motiveKinds: ["curiosity"], status: "active" },
  signals: {
    activeForDays: 40,
    createdAt: "2026-01-01T00:00:00.000Z",
  eventsSinceProgress: 2,
  lastProgressAt: "2026-01-20T00:00:00.000Z",
    recentFeelings: { boredom: 3, frustration: 1, restlessness: 1 },
    recentDesires: { avoid: 2, rest: 1, play: 0 },
    recentFailures: 2,
    sameApproachRepeats: 3,
    newMemoryCount: 0,
    sameThemeRepeats: 0,
    commitmentFlag: false,
    commitments: [],
    reviewCount: 2
  }
};

describe("concern deactivation model", () => {
  it("FR-123: sends only the Concern view and deterministic signals to the model", () => {
    expect(concernReviewModelInput(input)).toEqual({ concern: { focus: "菌糸ネットワーク", motiveKinds: ["curiosity"] }, signals: input.signals });
  });

  it("FR-123: prompt covers stagnation, boredom, repetition and the single-feeling guard", () => {
    expect(concernDeactivationSystemPrompt).toContain("stagnant");
    expect(concernDeactivationSystemPrompt).toContain("bored");
    expect(concernDeactivationSystemPrompt).toContain("単発");
    expect(concernDeactivationSystemPrompt).toContain("Commitment");
    expect(concernDeactivationSystemPrompt).toContain("eventsSinceProgress");
    expect(concernDeactivationSystemPrompt).toContain("eventsSinceProgressが5以上");
    expect(concernDeactivationSystemPrompt).toContain("satisfied:");
    expect(concernDeactivationSystemPrompt).toContain("abandoned:");
    expect(concernDeactivationSystemPrompt).toContain("superseded:");
    expect(concernDeactivationSystemPrompt).toContain("stale:");
    expect(concernDeactivationSystemPrompt).toContain("単一のFeeling、単一の件数、経過時間だけでは閉じない");
  });

  it("FR-123: close requires a closeReason; keep does not", () => {
    expect(ConcernReviewDecisionSchema.safeParse({ decision: "keep", reason: "続ける" }).success).toBe(true);
    expect(ConcernReviewDecisionSchema.safeParse({ decision: "close", reason: "閉じる" }).success).toBe(false);
    expect(ConcernReviewDecisionSchema.safeParse({ decision: "close", reason: "閉じる", closeReason: "stagnant" }).success).toBe(true);
    expect(ConcernReviewDecisionSchema.safeParse({ decision: "close", reason: "reset", closeReason: "reset" }).success).toBe(false);
  });
});
