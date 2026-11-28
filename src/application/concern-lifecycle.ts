import type { Concern, ConcernActivityKind, ResolvedConcernProposal } from "../domain/contracts.js";

export type ConcernLifecycleActivity = { readonly concernId: string; readonly kind: ConcernActivityKind };
export type ConcernReconciliationChange =
  | { readonly operation: "upsert"; readonly concern: Concern }
  | { readonly operation: "deactivate"; readonly id: string };

/**
 * Pure lifecycle transitions. Persistence supplies evidence, ownership,
 * transaction and idempotency; this service owns only valid state changes and
 * their required activity semantics.
 */
export class ConcernLifecycleService {
  focus(concernId: string): ConcernLifecycleActivity { return { concernId, kind: "focused" }; }
  progress(concernId: string): ConcernLifecycleActivity { return { concernId, kind: "progressed" }; }

  applyProposals(current: readonly Concern[], proposals: readonly ResolvedConcernProposal[], nextId: () => string): { readonly concerns: readonly Concern[]; readonly activities: readonly (ConcernLifecycleActivity & Pick<ResolvedConcernProposal, "sourceConcernId" | "evidenceMemoryIds">)[] } {
    const concerns = [...current];
    const activities: (ConcernLifecycleActivity & Pick<ResolvedConcernProposal, "sourceConcernId" | "evidenceMemoryIds">)[] = [];
    for (const proposal of proposals) {
      const active = concerns.find((concern) => concern.status === "active");
      if (proposal.operation === "derive") {
        const source = concerns.find(({ id }) => id === proposal.sourceConcernId);
        if (source === undefined || source.status !== "active" || active?.id !== source.id) continue;
        const sourceIndex = concerns.findIndex(({ id }) => id === source.id);
        concerns[sourceIndex] = { ...source, status: "inactive" };
        activities.push({ concernId: source.id, kind: "deactivated" });
      } else if (active !== undefined) {
        continue;
      }
      const id = nextId();
      concerns.push({ id, focus: proposal.focus, motiveKinds: proposal.motiveKinds, status: "active" });
      activities.push(proposal.operation === "derive"
        ? { concernId: id, kind: "derived", sourceConcernId: proposal.sourceConcernId, evidenceMemoryIds: proposal.evidenceMemoryIds }
        : { concernId: id, kind: "created" });
    }
    return { concerns, activities };
  }

  deactivate(current: readonly Concern[], concernId: string): { readonly concerns: readonly Concern[]; readonly activity: ConcernLifecycleActivity } | undefined {
    const concern = current.find((value) => value.id === concernId && value.status === "active");
    if (concern === undefined) return undefined;
    return { concerns: current.map((value) => value.id === concernId ? { ...value, status: "inactive" } : value), activity: { concernId, kind: "deactivated" } };
  }

  reconcile(current: readonly Concern[], changes: readonly ConcernReconciliationChange[]): { readonly concerns: readonly Concern[]; readonly activities: readonly ConcernLifecycleActivity[] } {
    const values = new Map(current.map((value) => [value.id, value]));
    const activities: ConcernLifecycleActivity[] = [];
    for (const change of changes) {
      if (change.operation === "deactivate") {
        const before = values.get(change.id);
        if (before?.status === "active") {
          values.set(change.id, { ...before, status: "inactive" });
          activities.push({ concernId: change.id, kind: "deactivated" });
        }
        continue;
      }
      const before = values.get(change.concern.id);
      values.set(change.concern.id, change.concern);
      activities.push({ concernId: change.concern.id, kind: "reviewed" });
      if (before?.status === "active" && change.concern.status === "inactive") activities.push({ concernId: change.concern.id, kind: "deactivated" });
    }
    return { concerns: [...values.values()], activities };
  }

  applyOutcome(current: readonly Concern[], concernId: string, outcome: "progress" | "deactivate"): { readonly concerns: readonly Concern[]; readonly activity: ConcernLifecycleActivity } | undefined {
    const focus = current.find((concern) => concern.id === concernId && concern.status === "active");
    if (focus === undefined) return undefined;
    if (outcome === "deactivate") return this.deactivate(current, concernId);
    return { concerns: current, activity: { concernId: focus.id, kind: "progressed" } };
  }
}
