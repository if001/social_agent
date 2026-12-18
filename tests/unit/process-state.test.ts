import { describe, expect, it } from "vitest";

import { buildProcessState, processStateFeeling } from "../../src/application/process-state.js";

describe("process state affect", () => {
  it("builds observable streaks, engagement, initiative and tool load without counterpart counts", () => {
    const state = buildProcessState({
      eventKind: "message-received",
      recent: [
        { eventKind: "internal", result: { output: { desire: { intention: "play" } } }, tools: [{}] },
        { eventKind: "message-received", result: { output: { desire: { intention: "rest" } } }, tools: [] },
        { eventKind: "message-received", result: { output: { desire: { intention: "play" } } }, tools: [{}, {}] },
        { eventKind: "message-received", result: { output: { desire: { intention: "play" } } }, tools: [] }
      ]
    });
    expect(state).toEqual({
      activityStreak: 3,
      recentActivityCount: 3,
      recentActivityShare: 1,
      interruptionCount: 0,
      lastIntention: "play",
      continuousEngagement: 4,
      selfInitiatedRatio: 0.2,
      toolCallLoad: 3
    });
    expect(state).not.toHaveProperty("counterpartCount");
  });

  it("detects play around a correction with window counts", () => {
    const result = (intention: string) => ({ output: { desire: { intention } } });
    const recent = [
      ...Array.from({ length: 5 }, () => ({ eventKind: "message-received", result: result("play"), tools: [] })),
      { eventKind: "message-received", result: result("challenge"), tools: [] },
      ...Array.from({ length: 5 }, () => ({ eventKind: "message-received", result: result("play"), tools: [] }))
    ];
    const state = buildProcessState({ eventKind: "message-received", recent });
    expect(state).toMatchObject({ activityStreak: 5, recentActivityCount: 10, interruptionCount: 1 });
    expect(state.recentActivityShare).toBeCloseTo(10 / 11, 6);
    expect(processStateFeeling(state, "play")).toEqual(expect.arrayContaining([{ emotion: "boredom", intensity: 5 }]));
  });

  it("amplifies repeated activity and low initiative into background feelings", () => {
    const base = { activityStreak: 2, recentActivityCount: 2, recentActivityShare: 1, interruptionCount: 0, lastIntention: "play", continuousEngagement: 3, selfInitiatedRatio: 0.2, toolCallLoad: 8 };
    expect(processStateFeeling(base, "play")).toEqual(expect.arrayContaining([
      { emotion: "boredom", intensity: 2 },
      { emotion: "anger", intensity: 1 }
    ]));
    expect(processStateFeeling(base, "explore")).not.toEqual(expect.arrayContaining([expect.objectContaining({ emotion: "boredom", intensity: 2 })]));
  });
});
