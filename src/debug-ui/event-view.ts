type Row = Readonly<Record<string, unknown>>;
type Detail = Readonly<Record<string, unknown>>;

function rows(value: unknown): readonly Row[] { return Array.isArray(value) ? value.filter((item): item is Row => typeof item === "object" && item !== null) : []; }
function text(value: unknown, fallback = "—"): string { return typeof value === "string" && value.trim() !== "" ? value : fallback; }
function count(value: unknown): number { return typeof value === "number" && Number.isFinite(value) ? value : 0; }

export function selectedConcernView(detail: Detail, snapshot: Row | undefined): Row | undefined {
  const focused = rows(detail.concernActivities).find((activity) => activity.kind === "focused");
  const concernId = focused?.concernId;
  const stateConcern = rows(snapshot?.state && (snapshot.state as Row).concerns).find((concern) => concern.id === concernId || (concernId === undefined && concern.status === "active"));
  if (focused !== undefined) return { id: text(concernId), focus: text(focused.focus, text(stateConcern?.focus)), status: text(stateConcern?.status, text(focused.status)) };
  return stateConcern === undefined ? undefined : { id: text(stateConcern.id), focus: text(stateConcern.focus), status: text(stateConcern.status) };
}

export function eventDecisionView(detail: Detail, snapshot: Row | undefined): Row {
  const run = detail.run as Row | undefined;
  const result = run?.result as Row | undefined;
  const output = result?.output as Row | undefined;
  return {
    selectedConcern: selectedConcernView(detail, snapshot) ?? "なし",
    feeling: (result?.assessment as Row | undefined)?.feeling ?? [],
    desire: output?.desire ?? "なし",
    action: output?.action ?? "なし",
    failureReason: run?.failureReason
  };
}

export function moodChanges(detail: Detail): readonly Row[] {
  const changes: Row[] = [];
  for (const change of rows(detail.stateChanges).filter((item) => item.target === "mood")) {
    const before = (change.before as Row | undefined)?.levels as Row | undefined;
    const after = (change.after as Row | undefined)?.levels as Row | undefined;
    const emotions = [...new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})])];
    for (const emotion of emotions) {
      const beforeValue = count(before?.[emotion]);
      const afterValue = count(after?.[emotion]);
      if (beforeValue === afterValue) continue;
      changes.push({ emotion, before: beforeValue, after: afterValue, delta: Number((afterValue - beforeValue).toFixed(3)) });
    }
  }
  return changes;
}

export function eventSpeakerView(event: Row): Row {
  const kind = text(event.kind);
  const processor = text(event.agentId);
  if (kind !== "message-received" && kind !== "user-message") return { speaker: null, processor, messageEvent: false };
  const observation = event.observation as Row | undefined;
  const content = observation?.content as Row | undefined;
  const peerName = typeof content?.peerName === "string" && content.peerName.trim() !== "" ? content.peerName : undefined;
  const actor = observation?.actor as Row | undefined;
  const actorId = typeof actor?.id === "string" && actor.id.trim() !== "" ? actor.id : undefined;
  return { speaker: peerName ?? actorId ?? null, processor, messageEvent: true };
}

export function eventCommitView(detail: Detail): Row {
  const focused = rows(detail.concernActivities).filter((activity) => activity.kind === "focused").map((activity) => ({ id: text(activity.concernId), focus: text(activity.focus), at: activity.occurredAt }));
  return { mood: moodChanges(detail), focusedConcerns: focused, outboxCreated: rows(detail.outbox).length };
}

export function eventPostProcessView(detail: Detail): Row {
  const activities = rows(detail.concernActivities);
  const concernLifecycle = activities.filter((activity) => ["deactivated", "created", "derived", "reviewed"].includes(text(activity.kind))).map((activity) => ({ kind: text(activity.kind), concernId: text(activity.concernId), focus: text(activity.focus), direction: activity.direction, reason: activity.reason, previousCloseReason: activity.previousCloseReason, at: activity.occurredAt }));
  const relationshipChanges = rows(detail.stateChanges).filter((change) => change.target === "relationships").length;
  const memoryOperations = rows(detail.memoryMutations).reduce<Record<string, number>>((counts, mutation) => { const operation = text(mutation.operation); counts[operation] = (counts[operation] ?? 0) + 1; return counts; }, {});
  return {
    concernLifecycle,
    experienceIntegration: { runs: rows(detail.experienceIntegrations).map((item) => ({ status: text(item.status), applied: item.applied, failureReason: item.failureReason })), memory: { total: rows(detail.memoryMutations).length, byOperation: memoryOperations }, relationshipChanges },
    delivery: rows(detail.outbox).map((item) => ({ status: text(item.status), attempt: count(item.attempt), destination: text((item.envelope as Row | undefined)?.destination) })),
    derivedEvents: rows(detail.derivedEvents).map((item) => ({ event: text(item.kind), summary: text((item.observation as Row | undefined)?.summary), status: text(item.status) })),
    predictions: rows(detail.predictions).map((item) => ({ id: text(item.id), createdAt: item.createdAt })),
    predictionEvaluations: rows(detail.predictionEvaluations),
    g3Tasks: rows(detail.g3Tasks).map((item) => { const input = item.input as Row | undefined; const output = item.output as Row | undefined; return { status: text(item.status), phase: text(input?.phase, 'post-response'), findings: Array.isArray(output?.findings) ? output.findings.length : 0, hypotheses: Array.isArray(output?.hypotheses) ? output.hypotheses.length : 0, failureReason: item.failureReason }; }),
    scheduledTasks: rows(detail.scheduledTasks).map((item) => ({ instruction: text(item.instruction), executeAt: item.executeAt, status: text(item.status), failureReason: item.failureReason }))
  };
}

export const eventViewScript = [rows, text, count, eventSpeakerView, moodChanges, eventCommitView, selectedConcernView, eventDecisionView, eventPostProcessView].map((fn) => fn.toString()).join("\n");
