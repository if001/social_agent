import { AgentStatePatchService } from "../../src/application/agent-state-patch.js";
import type { CurrentAgentState } from "../../src/domain/contracts.js";

const state: CurrentAgentState = { agentId: "a", mood: { updatedAt: "2026-01-01T00:00:00.000Z", levels: {} }, concerns: [], relationships: [], updatedAt: "2026-01-01T00:00:00Z" };

describe("AgentStatePatchService", () => {
  it("FR-23: keeps ordinary persistent fields untouched until Experience Integration", () => {
    const result = new AgentStatePatchService().initial("a", state);
    expect(result).toEqual({ state, changes: [], concernActivities: [] });
  });

  it("FR-9: applies only structured Feeling to the Runtime-owned Mood vector", () => {
    const initial = new AgentStatePatchService().initial("a", state);
    const updated = new AgentStatePatchService().applyFeeling(initial, [{ emotion: "anger", intensity: 3 }], new Date("2026-01-01T00:00:00.000Z"), { default: { halfLifeMs: 60_000, gain: 2, maxLevel: 20 }, emotions: {} }, "event-feeling");
    expect(updated.state.mood).toEqual({ updatedAt: "2026-01-01T00:00:00.000Z", levels: { anger: 6 } });
    expect(updated.changes).toEqual([expect.objectContaining({ target: "mood", operation: "set", eventId: "event-feeling" })]);
  });

  it("FR-23, NFR-1: removes owned relationships and rejects another agent", () => {
    const populated: CurrentAgentState = { ...state, concerns: [{ id: "done", focus: "done", motiveKinds: ["commitment"], status: "inactive" }], relationships: [{ subjectId: "old", description: "old context" }] };
    const initial = new AgentStatePatchService().initial("a", populated);
    expect(initial.state.relationships).toEqual([{ subjectId: "old", description: "old context" }]);
    expect(() => new AgentStatePatchService().initial("b", state)).toThrow("another agent");
  });

  it("FR-24: commits deferred Concern proposals only when the runtime applies a successful result", () => {
    const service = new AgentStatePatchService();
    const populated: CurrentAgentState = { ...state, concerns: [{ id: "focus", focus: "調査対象", motiveKinds: ["verification"], status: "active" }] };
    const patched = service.initial("a", populated);
    const committed = service.applyConcernProposals(patched, [{ operation: "derive", sourceConcernId: "focus", evidenceMemoryIds: ["memory-5"], explorationMode: "deepen", transition: "fork", focus: "検証方法", motiveKinds: ["verification"] }], "event-5", () => "successor");
    expect(committed.state.concerns).toMatchObject([{ id: "focus", status: "inactive" }, { id: "successor", status: "active", focus: "検証方法", motiveKinds: ["verification"] }]);
    expect(committed.changes.at(-1)).toMatchObject({ target: "concerns", before: [{ id: "focus", status: "active" }] });
    expect(committed.concernActivities).toEqual([
      { concernId: "focus", kind: "deactivated", eventId: "event-5" },
      { concernId: "successor", kind: "derived", eventId: "event-5", sourceConcernId: "focus", evidenceMemoryIds: ["memory-5"] }
    ]);
    expect(patched.state.concerns).toMatchObject([{ id: "focus", status: "active" }]);
  });

  it("FR-67: makes the derived Concern current even when transition is omitted", () => {
    const service = new AgentStatePatchService();
    const populated: CurrentAgentState = { ...state, concerns: [{ id: "focus", focus: "調査対象", motiveKinds: ["verification"], status: "active" }] };
    const patched = service.initial("a", populated);
    const committed = service.applyConcernProposals(patched, [{ operation: "derive", sourceConcernId: "focus", evidenceMemoryIds: ["memory-6"], explorationMode: "bridge", focus: "別領域の比較対象", motiveKinds: ["curiosity", "verification"] }], "event-6", () => "parallel");
    expect(committed.state.concerns).toMatchObject([{ id: "focus", status: "inactive" }, { id: "parallel", status: "active" }]);
    expect(committed.concernActivities).toEqual([
      { concernId: "focus", kind: "deactivated", eventId: "event-6" },
      { concernId: "parallel", kind: "derived", eventId: "event-6", sourceConcernId: "focus", evidenceMemoryIds: ["memory-6"] }
    ]);
  });

  it("FR-25: records a creation as Concern Activity without asking the model for timestamps", () => {
    const service = new AgentStatePatchService();
    const patched = service.initial("a", state);
    const committed = service.applyConcernProposals(patched, [{ operation: "create", focus: "新しい対象", motiveKinds: ["curiosity"] }], "event-7", () => "created");
    expect(committed.concernActivities).toEqual([{ concernId: "created", kind: "created", eventId: "event-7" }]);
  });
});
