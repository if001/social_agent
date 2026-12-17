import { DomainError, type AffectDynamics, type ConcernActivityIntent, type CurrentAgentState, type Feeling } from "../domain/contracts.js";
import { evolveMood } from "./affect-dynamics.js";

export type AgentStatePatchChange = {
  readonly target: "mood" | "concerns";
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
  initial(agentId: string, state: CurrentAgentState): AgentStatePatchResult {
    if (state.agentId !== agentId) throw new DomainError("VALIDATION", "Cannot update another agent's state");
    return { state, changes: [], concernActivities: [] };
  }

  applyFeeling(result: AgentStatePatchResult, feeling: Feeling | undefined, occurredAt: Date, dynamics: AffectDynamics, eventId: string, background: readonly { readonly emotion: Feeling[number]["emotion"]; readonly intensity: number }[] = []): AgentStatePatchResult {
    const mood = evolveMood(result.state.mood, occurredAt, feeling, dynamics, background);
    if (JSON.stringify(mood) === JSON.stringify(result.state.mood)) return result;
    return { ...result, state: { ...result.state, mood }, changes: [...result.changes, { target: "mood", operation: "set", before: result.state.mood, after: mood, eventId }] };
  }
}
