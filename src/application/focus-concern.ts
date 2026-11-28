import type { AgentRunResult, Concern } from "../domain/contracts.js";

/** A derived parent already has a lifecycle transition in this Event. */
export function derivedConcernSourceIds(result: AgentRunResult): ReadonlySet<string> {
  return new Set((result.concernProposals ?? []).flatMap((proposal) => proposal.operation === "derive" && proposal.sourceConcernId !== undefined ? [proposal.sourceConcernId] : []));
}

export function focusedConcernForIntegration(result: AgentRunResult, concerns: readonly Concern[]): Concern | undefined {
  const active = concerns.find((concern) => concern.status === "active");
  return active === undefined || derivedConcernSourceIds(result).has(active.id) ? undefined : active;
}
