import { DomainError, type AffectDynamics, type ConcernActivityIntent, type CurrentAgentState, type Feeling, type ResolvedConcernProposal } from "../domain/contracts.js";
import { ConcernLifecycleService } from "./concern-lifecycle.js";
import { evolveMood } from "./affect-dynamics.js";

export type AgentStatePatchChange = {
  readonly target: "mood" | "concerns" | "relationships";
  readonly operation: "set" | "upsert" | "remove";
  readonly before: unknown;
  readonly after: unknown;
  readonly eventId: string;
};

export type AgentStatePatchResult = {
  readonly state: CurrentAgentState;
  readonly changes: readonly AgentStatePatchChange[];
  readonly concernActivities: readonly ConcernActivityIntent[];
};

export class AgentStatePatchService {
  readonly #lifecycle = new ConcernLifecycleService();
  initial(agentId: string, state: CurrentAgentState): AgentStatePatchResult {
    if (state.agentId !== agentId) throw new DomainError("VALIDATION", "Cannot update another agent's state");
    return { state, changes: [], concernActivities: [] };
  }

  applyConcernProposals(result: AgentStatePatchResult, proposals: readonly ResolvedConcernProposal[], eventId: string, nextId: () => string): AgentStatePatchResult {
    if (proposals.length === 0) return result;
    const before = result.state.concerns;
    const applied = this.#lifecycle.applyProposals(before, proposals, nextId);
    const concerns = applied.concerns;
    const activities: ConcernActivityIntent[] = applied.activities.map((activity) => activity.kind === "derived"
      ? { concernId: activity.concernId, kind: "derived", eventId, sourceConcernId: activity.sourceConcernId, evidenceMemoryIds: activity.evidenceMemoryIds }
      : { concernId: activity.concernId, kind: activity.kind === "deactivated" ? "deactivated" : "created", eventId });
    if (concerns.length === before.length && concerns.every((value, index) => value === before[index])) return result;
    return {
      ...result,
      state: { ...result.state, concerns: [...concerns] },
      changes: [...result.changes, { target: "concerns", operation: "upsert", before, after: concerns, eventId }],
      concernActivities: [...result.concernActivities, ...activities]
    };
  }

  applyFeeling(result: AgentStatePatchResult, feeling: Feeling | undefined, occurredAt: Date, dynamics: AffectDynamics, eventId: string): AgentStatePatchResult {
    const mood = evolveMood(result.state.mood, occurredAt, feeling, dynamics);
    if (JSON.stringify(mood) === JSON.stringify(result.state.mood)) return result;
    return { ...result, state: { ...result.state, mood }, changes: [...result.changes, { target: "mood", operation: "set", before: result.state.mood, after: mood, eventId }] };
  }
}
