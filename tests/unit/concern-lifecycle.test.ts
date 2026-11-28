import { ConcernLifecycleService } from "../../src/application/concern-lifecycle.js";

describe("ConcernLifecycleService", () => {
  const active = { id: "current", focus: "音楽の即興性", motiveKinds: ["curiosity"] as "curiosity"[], status: "active" as const };

  it("FR-25: creates the first active Concern only when none is active", () => {
    const lifecycle = new ConcernLifecycleService();
    const result = lifecycle.applyProposals([], [{ operation: "create", focus: "鳥の航法", motiveKinds: ["curiosity"] }], () => "new");
    expect(result.concerns).toEqual([{ id: "new", focus: "鳥の航法", motiveKinds: ["curiosity"], status: "active" }]);
    expect(result.activities).toEqual([{ concernId: "new", kind: "created" }]);
  });

  it("FR-25: refuses a second independent active Concern", () => {
    const lifecycle = new ConcernLifecycleService();
    const result = lifecycle.applyProposals([active], [{ operation: "create", focus: "鳥の航法", motiveKinds: ["curiosity"] }], () => "new");
    expect(result.concerns).toEqual([active]);
    expect(result.activities).toEqual([]);
  });

  it("FR-69: deactivates a parent before its derived Concern becomes active", () => {
    const lifecycle = new ConcernLifecycleService();
    const result = lifecycle.applyProposals([active], [{ operation: "derive", sourceConcernId: "current", evidenceMemoryIds: ["memory-1"], focus: "即興演奏での予測", motiveKinds: ["curiosity"] }], () => "derived");
    expect(result.concerns).toEqual([
      { ...active, status: "inactive" },
      { id: "derived", focus: "即興演奏での予測", motiveKinds: ["curiosity"], status: "active" }
    ]);
    expect(result.activities).toEqual([
      { concernId: "current", kind: "deactivated" },
      { concernId: "derived", kind: "derived", sourceConcernId: "current", evidenceMemoryIds: ["memory-1"] }
    ]);
  });

  it("FR-26: deactivates the only current Concern without inventing a successor", () => {
    const lifecycle = new ConcernLifecycleService();
    const result = lifecycle.deactivate([active], "current");
    expect(result).toEqual({ concerns: [{ ...active, status: "inactive" }], activity: { concernId: "current", kind: "deactivated" } });
  });
});
