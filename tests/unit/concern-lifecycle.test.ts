import { ConcernLifecycleService } from "../../src/application/concern-lifecycle.js";

describe("ConcernLifecycleService", () => {
  const active = { id: "current", focus: "音楽の即興性", motiveKinds: ["curiosity"] as "curiosity"[], status: "active" as const };

  it("FR-26: records progress without inventing a successor", () => {
    const lifecycle = new ConcernLifecycleService();
    expect(lifecycle.applyOutcome([active], "current")).toEqual({ concerns: [active], activity: { concernId: "current", kind: "progressed" } });
  });

  it("FR-24: reconciles upserts with an auditable reviewed activity", () => {
    const lifecycle = new ConcernLifecycleService();
    expect(lifecycle.reconcile([active], [{ operation: "upsert", concern: { ...active, focus: "即興演奏の予測" } }])).toEqual({
      concerns: [{ ...active, focus: "即興演奏の予測" }],
      activities: [{ concernId: "current", kind: "reviewed" }]
    });
  });
});
