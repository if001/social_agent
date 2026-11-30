export type ConcernActivityProjection = {
  readonly kind?: string;
  readonly focus?: string;
  readonly direction?: string | null;
  readonly previousCloseReason?: string | null;
  readonly reason?: string | null;
  readonly sourceConcernFocus?: string;
  readonly evidenceMemoryIds?: readonly string[];
  readonly eventKind?: string | null;
  readonly eventSummary?: string | null;
  readonly occurredAt?: string;
};

export type ConcernDueProjection = {
  readonly event?: { readonly internalKind?: string | null; readonly observation?: { readonly content?: { readonly targetKind?: string } } };
  readonly run?: { readonly failureReason?: string | null } | null;
  readonly concernActivities?: readonly ConcernActivityProjection[];
};

/** Read-only view model: Activity is the durable audit trail; a signal is not. */
export function concernLineage(activities: readonly ConcernActivityProjection[]) {
  return activities.filter((item) => item.kind === "derived").map((item) => ({
    parent: item.sourceConcernFocus || "親Concernなし",
    child: item.focus || "子Concernなし",
    direction: item.direction ?? null,
    previousCloseReason: item.previousCloseReason ?? null,
    evidenceMemoryIds: item.evidenceMemoryIds || [],
    event: item.eventKind || "—",
    eventSummary: item.eventSummary || "—",
    occurredAt: item.occurredAt
  }));
}

/** A no-op or retry is a Concern re-evaluation result, never a delivery failure. */
export function concernDueOutcome(detail: ConcernDueProjection) {
  const eventKind = detail.event?.internalKind || detail.event?.observation?.content?.targetKind;
  if (eventKind !== "concern-due") return undefined;
  if (detail.run?.failureReason) {
    return { result: "再試行待ち", reason: detail.run.failureReason, delivery: "配送失敗ではなく、Concern再評価の実行失敗" };
  }
  const activities = detail.concernActivities || [];
  const deactivated = activities.find((item) => item.kind === "deactivated");
  const created = activities.find((item) => item.kind === "derived" || item.kind === "created");
  if (deactivated === undefined && created === undefined) return { result: "継続（keep）", delivery: "外部発話・配送の失敗ではない" };
  if (deactivated !== undefined && created !== undefined) return { result: "close → create を確定", closeReason: deactivated.reason ?? null, direction: created.direction ?? null, previousCloseReason: created.previousCloseReason ?? null, createdKind: created.kind, delivery: "外部発話の有無とは独立したConcern更新" };
  if (deactivated !== undefined) return { result: "close のみ（active 0）", closeReason: deactivated.reason ?? null, delivery: "次Concernは未作成" };
  return { result: "create を確定", direction: created?.direction ?? null, previousCloseReason: created?.previousCloseReason ?? null, createdKind: created?.kind, delivery: "外部発話の有無とは独立したConcern更新" };
}
