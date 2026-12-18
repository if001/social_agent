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
      lastIntention: "play",
      continuousEngagement: 4,
      selfInitiatedRatio: 0.2,
      toolCallLoad: 3
    });
    expect(state).not.toHaveProperty("counterpartCount");
  });

  it("amplifies repeated activity and low initiative into background feelings", () => {
    const base = { activityStreak: 2, lastIntention: "play", continuousEngagement: 3, selfInitiatedRatio: 0.2, toolCallLoad: 8 };
    expect(processStateFeeling(base, "play")).toEqual(expect.arrayContaining([
      { emotion: "boredom", intensity: 2 },
      { emotion: "anger", intensity: 1 }
    ]));
    expect(processStateFeeling(base, "explore")).not.toEqual(expect.arrayContaining([expect.objectContaining({ emotion: "boredom", intensity: 2 })]));
  });
});
