import { ConcernLifecycleService } from "../../src/application/concern-lifecycle.js";

describe("ConcernLifecycleService", () => {
  const active = { id: "current", focus: "音楽の即興性", motiveKinds: ["curiosity"] as "curiosity"[], status: "active" as const };

  it("FR-26: deactivates the only current Concern without inventing a successor", () => {
    const lifecycle = new ConcernLifecycleService();
    const result = lifecycle.deactivate([active], "current");
    expect(result).toEqual({ concerns: [{ ...active, status: "inactive" }], activity: { concernId: "current", kind: "deactivated" } });
  });
});
