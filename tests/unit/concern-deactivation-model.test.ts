import { describe, expect, it } from "vitest";

import { ConcernReviewDecisionSchema, type ConcernReviewInput } from "../../src/application/concern-deactivation.js";
import { concernDeactivationSystemPrompt, concernReviewModelInput } from "../../src/infrastructure/agent/concern-deactivation-model.js";

const input: ConcernReviewInput = {
  agentId: "a",
  concern: { id: "c1", focus: "菌糸ネットワーク", motiveKinds: ["curiosity"], status: "active" },
  signals: { keepReviewCount: 2 }
};

describe("concern deactivation model", () => {
  it("FR-123: sends only the Concern view and deterministic signals to the model", () => {
    expect(concernReviewModelInput(input)).toEqual({ concern: { focus: "菌糸ネットワーク", motiveKinds: ["curiosity"] }, signals: input.signals });
  });

  it("FR-9: passes active EmotionEpisodes without internal IDs", () => {
    const view = concernReviewModelInput({ ...input, emotionEpisodes: [{ id: "e1", agentId: "a", emotion: "boredom", targetKind: "activity", targetLabel: "比較", causeLabel: "同じ作業の反復", sourceKinds: ["stimulation"], intensity: 80, status: "active", origin: "process", createdAt: input.signals.keepReviewCount === 2 ? "2026-12-20T00:00:00.000Z" : "2026-12-20T00:00:00.000Z", updatedAt: "2026-12-20T00:00:00.000Z" }] });
    expect(view).toMatchObject({ emotionEpisodes: [expect.objectContaining({ emotion: "boredom", targetLabel: "比較", intensity: 4, status: "active" })] });
    expect(JSON.stringify(view)).not.toContain("e1");
    expect(concernDeactivationSystemPrompt).toContain("emotionEpisodes");
  });

  it("FR-123: prompt covers keep-count stagnation and one-keep guard", () => {
    expect(concernDeactivationSystemPrompt).toContain("stagnant");
    expect(concernDeactivationSystemPrompt).toContain("bored");
    expect(concernDeactivationSystemPrompt).toContain("keepReviewCountが5回以上");
    expect(concernDeactivationSystemPrompt).toContain("bored: 同じplay・Concern・検索の反復が続く");
    expect(concernDeactivationSystemPrompt).toContain("keepReviewCountが5回以上でなくても");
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
