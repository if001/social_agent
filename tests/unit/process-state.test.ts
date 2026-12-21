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

  it("FR-9: does not turn tool execution volume alone into boredom", () => {
    const tools = Array.from({ length: 8 }, (_, index) => ({ tool: `tool-${String(index)}`, input: { index }, result: { value: index }, error: null }));
    const state = buildProcessState({ eventKind: "internal", recent: [{ eventKind: "internal", result: { output: { desire: { intention: "verify" } } }, tools }] });
    expect(processStateEmotionAppraisals(state, undefined, "比較")).toEqual([]);
  });

  it("FR-9: turns repeated successful tool calls with the same result into boredom", () => {
    const tools = [{ tool: "web_page", input: { url: "https://example.test/a" }, result: { content: "same result" }, error: null }];
    const state = buildProcessState({ eventKind: "internal", recent: [
      { eventKind: "internal", result: { output: { desire: { intention: "verify" } } }, tools },
      { eventKind: "internal", result: { output: { desire: { intention: "verify" } } }, tools },
      { eventKind: "internal", result: { output: { desire: { intention: "verify" } } }, tools }
    ] });
    expect(state.repeatedToolCount).toBe(2);
    expect(processStateEmotionAppraisals(state, undefined, "比較")).toContainEqual({ emotion: "boredom", targetKind: "activity", targetLabel: "比較", causeLabel: "同じTool実行の反復", sourceKinds: ["stimulation"], intensity: 1 });
  });

  it("FR-9: does not treat repeated tool calls with different results or failures as boredom", () => {
    const different = [0, 1, 2].map((value) => ({ tool: "web_page", input: { url: "https://example.test/a" }, result: { content: `new ${String(value)}` }, error: null }));
    const state = buildProcessState({ eventKind: "internal", recent: different.map((tools) => ({ eventKind: "internal", result: { output: { desire: { intention: "verify" } } }, tools: [tools] })) });
    expect(state.repeatedToolCount).toBe(0);
    expect(processStateEmotionAppraisals(state, undefined, "比較")).toEqual([]);
    const failures = [0, 1, 2].map(() => ({ tool: "web_page", input: { url: "https://example.test/a" }, result: null, error: "timeout" }));
    const failed = buildProcessState({ eventKind: "internal", recent: failures.map((tools) => ({ eventKind: "internal", result: { output: { desire: { intention: "verify" } } }, tools: [tools] })) });
    expect(failed.repeatedToolCount).toBe(0);
    expect(processStateEmotionAppraisals(failed, undefined, "比較")).toEqual([]);
  });

  it("does not emit a moodless feeling for a neutral process", () => {
    expect(processStateEmotionAppraisals(base, "explore", "別の話題")).toEqual([]);
  });

  it("turns low self-initiated engagement into a situation-targeted anger appraisal", () => {
    expect(processStateEmotionAppraisals({ ...base, continuousEngagement: 5, selfInitiatedRatio: 0 }, "connect", "会話")).toContainEqual({ emotion: "anger", targetKind: "situation", targetLabel: "現在の会話の進み方", causeLabel: "受け身のやり取りが続いている", sourceKinds: ["relationship"], intensity: 2 });
  });
});
