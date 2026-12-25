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
    emotions: (result?.assessment as Row | undefined)?.emotions ?? [],
    emotionResolutions: (result?.assessment as Row | undefined)?.emotionResolutions ?? [],
    desire: output?.desire ?? "なし",
    action: output?.action ?? "なし",
    failureReason: run?.failureReason
  };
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
  return { focusedConcerns: focused, outboxCreated: rows(detail.outbox).length };
}

export function eventPostProcessView(detail: Detail): Row {
  const activities = rows(detail.concernActivities);
  const concernLifecycle = activities.filter((activity) => ["deactivated", "created", "derived", "reviewed"].includes(text(activity.kind))).map((activity) => ({ kind: text(activity.kind), concernId: text(activity.concernId), focus: text(activity.focus), direction: activity.direction, reason: activity.reason, previousCloseReason: activity.previousCloseReason, at: activity.occurredAt }));
  const memoryOperations = rows(detail.memoryMutations).reduce<Record<string, number>>((counts, mutation) => { const operation = text(mutation.operation); counts[operation] = (counts[operation] ?? 0) + 1; return counts; }, {});
  return {
    concernLifecycle,
    experienceIntegration: { runs: rows(detail.experienceIntegrations).map((item) => ({ status: text(item.status), applied: item.applied, failureReason: item.failureReason })), memory: { total: rows(detail.memoryMutations).length, byOperation: memoryOperations } },
    delivery: rows(detail.outbox).map((item) => ({ status: text(item.status), attempt: count(item.attempt), destination: text((item.envelope as Row | undefined)?.destination) })),
    derivedEvents: rows(detail.derivedEvents).map((item) => ({ event: text(item.kind), summary: text((item.observation as Row | undefined)?.summary), status: text(item.status) })),
    predictions: rows(detail.predictions).map((item) => ({ id: text(item.id), createdAt: item.createdAt })),
    predictionEvaluations: rows(detail.predictionEvaluations),
    g3Tasks: rows(detail.g3Tasks).map((item) => { const input = item.input as Row | undefined; const output = item.output as Row | undefined; return { status: text(item.status), phase: text(input?.phase, 'post-response'), findings: Array.isArray(output?.findings) ? output.findings.length : 0, hypotheses: Array.isArray(output?.hypotheses) ? output.hypotheses.length : 0, failureReason: item.failureReason }; }),
    scheduledTasks: rows(detail.scheduledTasks).map((item) => ({ instruction: text(item.instruction), executeAt: item.executeAt, status: text(item.status), failureReason: item.failureReason }))
  };
}


/** Outcome-first Event header: what happened, what changed, and what needs attention. */
export function eventOutcomeView(detail: Detail): Row {
  const event = detail.event as Row;
  const run = detail.run as Row | undefined;
  const gate = detail.observationGate as Row | undefined;
  const route = detail.conversationRouteDecision as Row | undefined;
  const result = run?.result as Row | undefined;
  const action = result?.output && typeof result.output === "object" ? (result.output as Row).action as Row | undefined : undefined;
  const observation = event.observation as Row | undefined;
  const content = observation?.content as Row | undefined;
  const targetKind = text(content?.targetKind, text(event.internalKind));
  const runtimeTarget = event.kind === "internal" ? targetKind : "";
  const nonCore = ["concern-formation", "concern-due", "memory-update", "reflection", "person-review"].includes(runtimeTarget);
  const gateIgnored = gate?.decision === "ignore";
  const failureReason = typeof run?.failureReason === "string" ? run.failureReason : undefined;
  const failed = failureReason !== undefined && failureReason.trim() !== "";
  let status = text(event.status);
  if (gateIgnored || status === "ignored") status = "無視";
  else if (failed || status === "failed") status = "失敗";
  else if (status === "processing") status = "処理中";
  else if (run?.finishedAt !== undefined && run.finishedAt !== null || status === "completed") status = "完了";
  else if (run === undefined) status = nonCore ? "判断なし" : "Runなし";
  const post = eventPostProcessView(detail);
  const postRuns = post.experienceIntegration as Row;
  const eiFailures = rows(postRuns.runs).filter((item) => item.status === "failed" || typeof item.failureReason === "string" && item.failureReason.trim() !== "").length;
  const deliveryFailures = rows(post.delivery).filter((item) => item.status === "failed" || item.status !== "sent" && count(item.attempt) > 0).length;
  const g3Rows = rows(post.g3Tasks);
  const isG3Failure = (item: Row): boolean => item.status === "failed" || typeof item.failureReason === "string" && item.failureReason.trim() !== "";
  const preG3Failures = g3Rows.filter((item) => item.phase === "pre-response" && isG3Failure(item)).length;
  const g3Failures = g3Rows.filter((item) => item.phase !== "pre-response" && isG3Failure(item)).length;
  const memoryMutationFailures = rows(detail.memoryMutations).filter((item) => item.status === "failed" || typeof item.failureReason === "string" && item.failureReason.trim() !== "").length;
  const postFailures = eiFailures + deliveryFailures + g3Failures + memoryMutationFailures;
  const issues: string[] = [];
  if (runtimeTarget === "memory-update") issues.push(`Agent Core対象外: ${runtimeTarget}`);
  else if (runtimeTarget === "reflection" || runtimeTarget === "person-review") issues.push(`Agent Runtime対象外: ${runtimeTarget}`);
  else if (nonCore) issues.push(`Runtime専用分岐: ${runtimeTarget}`);
  if (typeof gate?.failureReason === "string" && gate.failureReason.trim() !== "") issues.push(`Observation Gate: ${gate.failureReason}`);
  if (typeof route?.failureReason === "string" && route.failureReason.trim() !== "") issues.push(`Conversation route: ${route.failureReason}`);
  if (failed) issues.push(`Run: ${failureReason}`);
  else if (event.status === "failed") issues.push("Event failed");
  if (event.status === "processing") issues.push("処理中");
  if (run === undefined && !nonCore && !gateIgnored && event.status !== "ignored") issues.push("Agent Runなし");
  if (run !== undefined && (run.inputSnapshot === undefined || run.inputSnapshot === null)) issues.push("保存断面なし");
  if (eiFailures > 0) issues.push(`Experience Integration失敗 ${String(eiFailures)}件`);
  if (deliveryFailures > 0) issues.push(`配送失敗 ${String(deliveryFailures)}件`);
  if (preG3Failures > 0) issues.push(`応答前G3失敗 ${String(preG3Failures)}件`);
  if (g3Failures > 0) issues.push(`G3失敗 ${String(g3Failures)}件`);
  if (memoryMutationFailures > 0) issues.push(`Memory mutation失敗 ${String(memoryMutationFailures)}件`);
  return {
    status, actionType: text(action?.type, "なし"), hasRun: run !== undefined, runtimeOnly: runtimeTarget, nonCore,
    changes: {
      stateChanges: rows(detail.stateChanges).length,
      memoryMutations: rows(detail.memoryMutations).length,
      outbox: rows(detail.outbox).length,
      concernLifecycle: rows(post.concernLifecycle).length,
      derivedEvents: rows(detail.derivedEvents).length,
      predictions: rows(detail.predictions).length
    },
    postFailures, issues
  };
}

export const eventViewScript = [rows, text, count, eventSpeakerView, eventCommitView, selectedConcernView, eventDecisionView, eventPostProcessView, eventOutcomeView].map((fn) => fn.toString()).join("\n");
