import { describe, expect, it } from "vitest";

import { buildProcessState, processStateEmotionAppraisals } from "../../src/application/process-state.js";

const base = { activityStreak: 0, recentActivityCount: 0, recentActivityShare: 0, interruptionCount: 0, continuousEngagement: 1, selfInitiatedRatio: 1, toolCallLoad: 0 };

describe("FR-9: ProcessState emotion appraisals", () => {
  it("turns repeated intention into a target-directed boredom episode", () => {
    const state = buildProcessState({ eventKind: "message-received", recent: [
      { eventKind: "message-received", result: { output: { desire: { intention: "play" } } }, tools: [] },
      { eventKind: "message-received", result: { output: { desire: { intention: "play" } } }, tools: [] }
    ] });
    const appraisals = processStateEmotionAppraisals(state, "play", "同じ遊び");
    expect(appraisals).toContainEqual({ emotion: "boredom", targetKind: "activity", targetLabel: "同じ遊び", causeLabel: "同じ意図の反復", sourceKinds: ["stimulation"], intensity: expect.any(Number) });
  });

  it("does not emit a moodless feeling for a neutral process", () => {
    expect(processStateEmotionAppraisals(base, "explore", "別の話題")).toEqual([]);
  });

  it("turns low self-initiated engagement into a situation-targeted anger appraisal", () => {
    expect(processStateEmotionAppraisals({ ...base, continuousEngagement: 5, selfInitiatedRatio: 0 }, "connect", "会話")).toContainEqual({ emotion: "anger", targetKind: "situation", targetLabel: "現在の会話の進み方", causeLabel: "受け身のやり取りが続いている", sourceKinds: ["relationship"], intensity: 2 });
  });
});
