import type { IncomingMessage, Server, ServerResponse } from "node:http";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { DebugUiRepository, type SqlQuery } from "../../src/debug-ui/repository.js";
import { createDebugUiServer } from "../../src/debug-ui/server.js";
import { concernDueOutcome, concernLineage } from "../../src/debug-ui/concern-reevaluation-view.js";
import { concernLifecycleHealth } from "../../src/debug-ui/concern-lifecycle-health.js";
import { conversationCompositionSummary, conversationSummary, conversationTree, conversationTreeSummary } from "../../src/debug-ui/conversation-view.js";
import { debugPage } from "../../src/debug-ui/page.js";
import { eventDecisionView, eventPostProcessView, eventStateChangeView } from "../../src/debug-ui/event-view.js";

async function request(server: Server, url: string): Promise<{ readonly status: number; readonly headers: Readonly<Record<string, string>>; readonly body: string }> {
  return new Promise((resolve) => {
    let status = 200; let headers: Readonly<Record<string, string>> = {};
    const response = {
      writeHead(nextStatus: number, nextHeaders: Readonly<Record<string, string>> = {}) { status = nextStatus; headers = nextHeaders; return this; },
      end(body: string = "") { resolve({ status, headers, body }); return this; }
    } as unknown as ServerResponse;
    server.emit("request", { method: "GET", url } as IncomingMessage, response);
  });
}

describe("Agent Debug UI", () => {
  it("FR-90, FR-94: presents persisted Conversation goals and mode as an inspectable conversation state", () => {
    expect(conversationSummary([
      { goal: "相手の見方を少し知る", mode: "know-peer", status: "active", messageCount: 3, createdAt: "2026-11-28T00:00:00.000Z", updatedAt: "2026-11-28T00:05:00.000Z" },
      { goal: "論文の差分を伝える", mode: "share", status: "completed", messageCount: 2 }
    ])).toEqual({
      total: 2,
      active: 1,
      recent: [
        { goal: "相手の見方を少し知る", mode: "相手の見方や好みを少し知る", status: "active", messageCount: 3, createdAt: "2026-11-28T00:00:00.000Z", updatedAt: "2026-11-28T00:05:00.000Z" },
        { goal: "論文の差分を伝える", mode: "自分が得たことを伝える", status: "completed", messageCount: 2, createdAt: undefined, updatedAt: undefined }
      ]
    });
    expect(conversationCompositionSummary({ source: "peer-observed", goal: "相手の見方を少し知る", mode: "know-peer", modelCalls: 1, retrievalCount: 2, createdAt: "2026-11-28T00:00:00.000Z" })).toEqual({
      status: "作成", source: "peer-observed", goal: "相手の見方を少し知る", mode: "相手の見方や好みを少し知る", modelCalls: 1, retrievalCount: 2, failureReason: undefined, createdAt: "2026-11-28T00:00:00.000Z"
    });
  });

  it("NFR-12, AC-27: renders only reply rallies as a Conversation Tree, newest root first", () => {
    const forest = conversationTree([
      { messageId: "root", parentKnown: true, direction: "inbound", eventId: "event-root", createdAt: "2026-11-29T00:00:00.000Z", speakerId: "agent:aka", processingAgent: "shiro", goal: "相手の見方を少し知る", mode: "know-peer", conversationStatus: "active", startedEventId: "event-root", composerReason: "相手の話をもう少し知りたい" },
      { messageId: "reply-a", parentKnown: true, parentMessageId: "root", direction: "outbound", runId: "run-a", createdAt: "2026-11-29T00:01:00.000Z", processingAgent: "shiro", text: "それ、どこが気になった？" },
      { messageId: "reply-a", parentKnown: true, parentMessageId: "root", direction: "outbound", sourceEventId: "event-a-peer", createdAt: "2026-11-29T00:01:00.000Z", processingAgent: "aka", text: "それ、どこが気になった？" },
      { messageId: "reply-b", parentKnown: true, parentMessageId: "reply-a", direction: "inbound", eventId: "event-b", createdAt: "2026-11-29T00:02:00.000Z", speakerId: "agent:aka", processingAgent: "shiro", text: "結論の飛び方。" },
      { messageId: "older", parentKnown: false, parentMessageId: "deleted-parent", direction: "inbound", eventId: "event-old", createdAt: "2026-11-29T00:03:00.000Z", processingAgent: "shiro" },
      { messageId: "legacy", direction: "inbound", eventId: "event-legacy", createdAt: "2026-11-29T00:04:00.000Z", processingAgent: "shiro" },
      { messageId: "cycle-a", parentKnown: true, parentMessageId: "cycle-b", createdAt: "2026-11-29T00:05:00.000Z" },
      { messageId: "cycle-b", parentKnown: true, parentMessageId: "cycle-a", createdAt: "2026-11-29T00:06:00.000Z" },
      { messageId: "newer-root", parentKnown: true, direction: "inbound", createdAt: "2026-11-29T00:10:00.000Z" },
      { messageId: "newer-reply", parentKnown: true, parentMessageId: "newer-root", direction: "outbound", createdAt: "2026-11-29T00:11:00.000Z" }
    ]);
    expect(forest).toHaveLength(2);
    expect(forest[0]).toMatchObject({ messageId: "newer-root" });
    expect(forest[1]).toMatchObject({ messageId: "root", parentKnown: true, goal: "相手の見方を少し知る", composerReason: "相手の話をもう少し知りたい" });
    expect(forest[1]?.children[0]?.children[0]).toMatchObject({ messageId: "reply-b", eventId: "event-b" });
    expect(forest[1]?.children[0]?.records).toEqual(expect.arrayContaining([expect.objectContaining({ processingAgent: "shiro", runId: "run-a" }), expect.objectContaining({ processingAgent: "aka", sourceEventId: "event-a-peer" })]));
    expect(conversationTreeSummary([{ messageId: "root", parentKnown: true }, { messageId: "reply", parentKnown: true, parentMessageId: "root" }, { messageId: "older", parentKnown: true, parentMessageId: "missing" }])).toEqual({ roots: 1, messages: 2, parentUnknownRoots: 0 });
    expect(debugPage).toContain("record.goal&&source===start");
    expect(debugPage).toContain("開始 Goal（");
    expect(debugPage).toContain("record.direction==='outbound'&&record.processingAgent===goal.agent");
  });

  it("C-06, FR-8: projects current Concern fields rather than legacy writer fields", () => {
    expect(debugPage).toContain("motiveKinds");
    expect(debugPage).not.toContain("whyItMatters");
    expect(debugPage).not.toContain("reconsiderAt");
    expect(debugPage).not.toContain("derivationReason");
    expect(debugPage).not.toContain("m.importance");
    const pageSource = readFileSync(resolve(process.cwd(), "src/debug-ui/page.ts"), "utf8");
    expect(pageSource).not.toContain(".replaceAll(");
    expect(pageSource).not.toContain("m.importance");
    expect(pageSource).not.toContain("derivationReason");
  });

  it("FR-25: summarizes lifecycle activity and active/inactive counts without a threshold", () => {
    expect(concernLifecycleHealth([{ id: "active", status: "active" }, { id: "past-a", status: "inactive" }, { id: "past-b", status: "inactive" }], [{ kind: "created" }, { kind: "created" }, { kind: "derived" }, { kind: "focused" }, { kind: "reviewed" }, { kind: "deactivated" }])).toEqual({ current: { total: 3, active: 1, inactive: 2 }, activities: { created: 2, derived: 1, focused: 1, progressed: 0, reviewed: 1, deactivated: 1 } });
  });

  it("NFR-12: renders Concern lifecycle and concern-due outcomes from durable Event and Activity fixtures", () => {
    const activities = [{
      kind: "deactivated", reason: "stagnant", focus: "親の関心", occurredAt: "2026-11-25T00:00:00.000Z"
    }, {
      kind: "derived", direction: "bridge", previousCloseReason: "stagnant", focus: "子の関心", sourceConcernFocus: "親の関心",
      evidenceMemoryIds: ["memory-1"], eventKind: "concern-due", eventSummary: "新しい経験を受け取った", occurredAt: "2026-11-25T00:00:01.000Z"
    }];
    expect(concernLineage(activities)).toEqual([expect.objectContaining({ parent: "親の関心", child: "子の関心", direction: "bridge", previousCloseReason: "stagnant", evidenceMemoryIds: ["memory-1"] })]);
    expect(concernDueOutcome({ event: { internalKind: "concern-due" }, concernActivities: activities })).toMatchObject({ result: "close → create を確定", closeReason: "stagnant", direction: "bridge", previousCloseReason: "stagnant" });
    expect(concernDueOutcome({ event: { internalKind: "concern-due" }, concernActivities: [] })).toMatchObject({ result: "継続（keep）" });
    expect(concernDueOutcome({ event: { internalKind: "concern-due" }, concernActivities: activities.slice(0, 1) })).toMatchObject({ result: "close のみ（active 0）", closeReason: "stagnant" });
    const failedOutcome = concernDueOutcome({ event: { internalKind: "concern-due" }, run: { failureReason: "model timeout" } });
    expect(failedOutcome).toBeDefined();
    if (failedOutcome === undefined) throw new Error("expected concern-due failure outcome");
    expect(failedOutcome.result).toBe("再試行待ち");
    expect(failedOutcome.delivery).toContain("配送失敗ではなく");
  });

  it("NFR-12: uses only bounded SELECT queries and keeps Agent ownership filters", async () => {
    const calls: { sql: string; values: readonly unknown[] }[] = [];
    const query: SqlQuery = <T>(sql: string, values: readonly unknown[] = []) => {
      calls.push({ sql, values });
      if (sql.includes("FROM agents a JOIN")) return Promise.resolve([{ id: "ao" }] as T[]);
      if (sql.includes("FROM agent_states WHERE")) return Promise.resolve([{ mood: { updatedAt: "2026-01-01T00:00:00.000Z", levels: {} } }] as T[]);
      if (sql.includes("FROM concern_activities")) return Promise.resolve([{
        concernId: "child-1", kind: "derived", focus: "子の関心", sourceConcernId: "parent-1", sourceConcernFocus: "親の関心",
        evidenceMemoryIds: ["memory-1"], eventKind: "concern-due", eventSummary: "新しい経験を受け取った"
      }] as T[]);
      return Promise.resolve([]);
    };
    const repository = new DebugUiRepository(query);
    const overview = await repository.getOverview("ao");
    await repository.listRuns("ao", 999);
    await repository.listMemories("ao", 0);
    expect(calls.every(({ sql }) => /^(?:SELECT|WITH RECURSIVE)\b/u.test(sql.trim()))).toBe(true);
    expect(calls.filter(({ values }) => values[0] === "ao")).toHaveLength(20);
    expect(calls.find(({ sql }) => sql.includes("FROM concerns"))?.values).toEqual(["ao"]);
    expect(calls.find(({ sql }) => sql.includes("FROM reflection_attempts a"))?.values).toEqual(["ao"]);
    expect(calls.find(({ sql }) => sql.includes("FROM reflection_memory_batches b"))?.values).toEqual(["ao"]);
    expect(calls.find(({ sql }) => sql.includes("FROM reflection_tool_executions t"))?.values).toEqual(["ao"]);
    expect(calls.find(({ sql }) => sql.includes("FROM reflection_resolutions x"))?.values).toEqual(["ao"]);
    expect(calls.find(({ sql }) => sql.includes("FROM concern_activities"))?.values).toEqual(["ao"]);
    expect(calls.find(({ sql }) => sql.includes("FROM concern_activities"))?.sql).toContain('AS "eventKind"');
    expect(calls.find(({ sql }) => sql.includes("FROM concern_activities"))?.sql).toContain('AS "sourceConcernFocus"');
    expect(calls.find(({ sql }) => sql.includes("lifecycle activity totals"))?.values).toEqual(["ao"]);
    expect(calls.find(({ sql }) => sql.includes("dormant active Concerns"))?.values).toEqual(["ao"]);
    expect(calls.find(({ sql }) => sql.includes("embedding-neighbor Concern candidates"))?.values).toEqual(["ao"]);
    expect(calls.find(({ sql }) => sql.includes("FROM conversations c"))?.values).toEqual(["ao"]);
    expect(calls.find(({ sql }) => sql.includes("FROM conversations c"))?.sql).not.toContain("ended_reason");
    expect(calls.find(({ sql }) => sql.includes("WITH RECURSIVE seed_messages"))?.values).toEqual(["ao"]);
    expect(calls.find(({ sql }) => sql.includes("WITH RECURSIVE seed_messages"))?.sql).toContain('AS "parentMessageId"');
    expect(calls.find(({ sql }) => sql.includes("WITH RECURSIVE seed_messages"))?.sql).not.toContain("cm.correlation_id IN");
    expect(calls.find(({ sql }) => sql.includes("WITH RECURSIVE seed_messages"))?.sql).toContain("ORDER BY MAX(created_at) DESC");
    expect(calls.find(({ sql }) => sql.includes("FROM scheduled_tasks"))?.values).toEqual(["ao"]);
    expect(calls.find(({ sql }) => sql.includes("FROM scheduled_tasks"))?.sql).toContain('source_event_id AS "sourceEventId"');
    expect(calls.filter(({ sql }) => sql.includes("FROM scheduled_tasks")).every(({ sql }) => !/\breason\b|\bdestination\b/u.test(sql))).toBe(true);
    expect(calls.find(({ sql }) => sql.includes("FROM concern_activities"))?.sql).toContain("ca.reason");
    expect(calls.find(({ sql }) => sql.includes("FROM concern_activities"))?.sql).toContain("ca.direction");
    expect(calls.find(({ sql }) => sql.includes("FROM concern_activities"))?.sql).toContain("previous_close_reason");
    expect(calls.find(({ sql }) => sql.includes("FROM autonomous_schedules"))?.sql).not.toContain("exploration_mode");
    expect(calls.find(({ sql }) => sql.includes("FROM autonomous_schedules"))?.sql).not.toContain("exploration_cursor");
    expect(calls.find(({ sql, values }) => sql.includes("FROM agent_runs") && values.length === 2)?.values).toEqual(["ao", 100]);
    expect(calls.find(({ sql, values }) => sql.includes("FROM agent_runs") && values.length === 2)?.sql).toContain("e.observation#>>'{content,targetKind}'");
    expect(overview?.state).toEqual({ mood: { updatedAt: "2026-01-01T00:00:00.000Z", levels: {} }, concerns: [] });
    expect(overview?.concernActivities).toEqual([expect.objectContaining({
      kind: "derived", focus: "子の関心", sourceConcernFocus: "親の関心", eventKind: "concern-due", evidenceMemoryIds: ["memory-1"]
    })]);
    expect(calls.find(({ sql }) => sql.includes("FROM memories"))?.values).toEqual(["ao", 1]);
  });

  it("NFR-12: scopes Event trace and trace-gap reads to the selected Agent", async () => {
    const calls: { sql: string; values: readonly unknown[] }[] = [];
    const query: SqlQuery = <T>(sql: string, values: readonly unknown[] = []) => {
      calls.push({ sql, values });
      if (sql.includes("FROM events WHERE agent_id=$1 AND id=$2")) return Promise.resolve([{ id: "event-1" }] as T[]);
      if (sql.includes("FROM agent_runs WHERE agent_id=$1 AND event_id=$2")) return Promise.resolve([{ id: "run-1" }] as T[]);
      return Promise.resolve([]);
    };
    const repository = new DebugUiRepository(query);
    await repository.listEvents("ao", 999);
    await repository.getEventTrace("ao", "event-1");
    await repository.listTraceGaps("ao", 0);
    expect(calls.every(({ sql }) => /^SELECT\b/u.test(sql.trim()))).toBe(true);
    expect(calls.find(({ sql }) => sql.includes("FROM events e LEFT JOIN LATERAL"))?.values).toEqual(["ao", 100]);
    expect(calls.find(({ sql }) => sql.includes("FROM events e LEFT JOIN LATERAL"))?.sql).toContain("e.kind<>'tool-result'");
    expect(calls.find(({ sql }) => sql.includes("FROM events e LEFT JOIN LATERAL"))?.sql).toContain("observation_gate_decisions");
    expect(calls.find(({ sql }) => sql.includes("FROM events e LEFT JOIN LATERAL"))?.sql).toContain("THEN 'ignored'");
    expect(calls.find(({ sql }) => sql.includes("FROM events e LEFT JOIN LATERAL"))?.sql).toContain('e.agent_id AS "agentId"');
    expect(calls.find(({ sql }) => sql.includes("FROM memory_mutations m LEFT JOIN events"))?.values).toEqual(["ao", 1]);
    expect(calls.filter(({ sql }) => sql.includes("FROM memory_mutations")).every(({ sql }) => !/\bintent\b/u.test(sql))).toBe(true);
    expect(calls.filter(({ sql }) => sql.includes("FROM state_changes")).every(({ sql }) => !/\breason\b/u.test(sql))).toBe(true);
    expect(calls.filter(({ sql }) => sql.includes("FROM agent_runs WHERE agent_id=$1 AND event_id=$2"))[0]?.values).toEqual(["ao", "event-1"]);
    expect(calls.find(({ sql }) => sql.includes("FROM tool_executions"))?.sql).toContain("error IS NULL AS ok");
    expect(calls.find(({ sql }) => sql.includes("FROM prediction_records p LEFT JOIN agent_runs"))?.values).toEqual(["ao", "event-1"]);
    expect(calls.find(({ sql }) => sql.includes("e.causation_id=$2"))?.sql).toContain("e.kind<>'tool-result'");
    expect(calls.find(({ sql }) => sql.includes("FROM observation_gate_decisions WHERE event_id=$1"))?.values).toEqual(["event-1"]);
    expect(calls.filter(({ sql }) => sql.includes("source_event_id=$2")).every(({ values }) => values[0] === "ao" && values[1] === "event-1")).toBe(true);
  });

  it("NFR-12: serves overview and returns 404 for an unknown Run", async () => {
    const repository = {
      listAgents: () => Promise.resolve([{ id: "ao", identity: "アオ", familyId: "social-agents", active: true, stateUpdatedAt: null }]),
      getOverview: () => Promise.resolve({ agent: { id: "ao" }, state: {}, scheduledTasks: [], schedules: [], reflections: [] }),
      listRuns: () => Promise.resolve([]), getRun: () => Promise.resolve(undefined), listMemories: () => Promise.resolve([])
    } as unknown as DebugUiRepository;
    const server = createDebugUiServer(repository);
    expect(JSON.parse((await request(server, "/api/agents")).body)).toEqual([{ id: "ao", identity: "アオ", familyId: "social-agents", active: true, stateUpdatedAt: null }]);
    expect((await request(server, "/api/agents/ao/runs/missing")).status).toBe(404);
    expect((await request(server, "/")).headers["content-type"]).toContain("text/html");
    server.close();
  });

  it("NFR-12: ships browser-side HTML escaping before rendering database values", async () => {
    const repository = { listAgents: () => Promise.resolve([]), getOverview: () => Promise.resolve(undefined), listRuns: () => Promise.resolve([]), getRun: () => Promise.resolve(undefined), listMemories: () => Promise.resolve([]) } as unknown as DebugUiRepository;
    const server = createDebugUiServer(repository); const page = (await request(server, "/")).body;
    expect(page).toContain("const __name=(value)=>value;"); expect(page.indexOf("const __name=(value)=>value;")).toBeLessThan(page.indexOf("function conversationTree")); expect(page).toContain("overview.conversations"); expect(page).toContain("overview.conversationMessages"); expect(page).toContain("Conversations"); expect(page).toContain("Conversation Tree"); expect(page).toContain("function conversationTree"); expect(page).toContain("parentMessageId"); expect(page).toContain("親不明root"); expect(page).toContain("function conversationSummary"); expect(page).toContain("Conversation Goal Composer"); expect(page).toContain("現在の Concern"); expect(page).not.toContain("Active Concerns"); expect(page).toContain("function decisionSummary(item)"); expect(page).toContain("cell.textContent=decisionSummary(event)");
    expect(page).toContain("function escapeHtml"); expect(page).toContain("function eventOf(item)"); expect(page).toContain("関心形成（concern-formation）"); expect(page).toContain("Eventの役割・Concern経路"); expect(page).toContain("explorationCandidates"); expect(page).toContain("sourceConcernId"); expect(page).toContain("item.kind==='internal'&&item.internalKind"); expect(page).toContain("判断入力（Run開始時の保存断面）"); expect(page).toContain("function inputSummary(snapshot)"); expect(page).toContain("function toolActivity(item)"); expect(page).toContain("function eventPostProcessView(detail)"); expect(page).toContain("predictionEvaluations"); expect(page).toContain("experienceIntegration"); expect(page).toContain("1. Event 発生"); expect(page).toContain("2. Agent Core 前処理"); expect(page).toContain("3. Agent Core"); expect(page).toContain("4. Commit / State 変化"); expect(page).toContain("5. Core後処理"); expect(page).toContain("data-stage"); expect(page).toContain("id=\"stage-"); expect(page).toContain("5-1. 配送"); expect(page).toContain("5-2. Experience Integration"); expect(page).toContain("5-3. 派生 Event"); expect(page).toContain("5-4. 予測 / G3"); expect(page).toContain("5-5. Scheduled Task"); expect(page).toContain("詳細を表示"); expect(page).toContain("State・Concern・Memory の変更"); expect(page).toContain("モデルの内部思考過程"); expect(page).toContain("overview.state"); expect(page).toContain("overview.reflections"); expect(page).toContain("現在の Self / State"); expect(page).toContain("function selfStateSummary(state,agent)"); expect(page).toContain("function concernActivitySummary(activity,concerns)"); expect(page).toContain("function concernLineage"); expect(page).toContain("Concernの系譜"); expect(page).toContain("function concernDueOutcome"); expect(page).toContain("継続（keep）"); expect(page).toContain("cultureStance"); expect(page).toContain("previousCloseReason"); expect(page).toContain("direction"); expect(page).toContain("再試行待ち"); expect(page).toContain("予約されたタスク"); expect(page).toContain("全取得件数"); expect(page).toContain("実行日時順の直近8件"); expect(page).toContain("function scheduledTaskSummary(task)"); expect(page).toContain("function scheduledTaskCounts(tasks)"); expect(page).toContain("overview.scheduledTasks"); expect(page).toContain("function reflectionView(item)"); expect(page).toContain("function reflectionAttemptView(item)"); expect(page).toContain("function reflectionMemoryBatchView(item)"); expect(page).toContain("Memory batch"); expect(page).toContain("memoryEvidence"); expect(page).toContain("executedAt:item.createdAt"); expect(page).toContain("detail.derivedEvents"); expect(page).toContain("timeZone:'Asia/Tokyo'"); expect(page).toContain("const jst=value=>"); expect(page).toContain("String(value??'—').replace"); expect(page).toContain("JSON.stringify(display(value),null,2)??'—'"); expect(page).toContain("function eventParticipants(item)"); expect(page).toContain("発話者 / 処理担当"); expect(page).toContain("function participantHtml(item)"); expect(page).toContain("'&lt;'"); expect(page).not.toContain("MutationObserver"); expect(page).not.toContain("setInterval"); server.close();
  });

  it("NFR-12: serves an Event timeline and trace, including Events without a Run", async () => {
    const repository = {
      listAgents: () => Promise.resolve([]), getOverview: () => Promise.resolve(undefined), listRuns: () => Promise.resolve([]), getRun: () => Promise.resolve(undefined), listMemories: () => Promise.resolve([]),
      listEvents: () => Promise.resolve([{ id: "memory-update-event", kind: "internal", runId: null }]), listTraceGaps: () => Promise.resolve([{ id: "mutation-gap" }]),
      getEventTrace: (_agentId: string, eventId: string) => Promise.resolve(eventId === "memory-update-event" ? { event: { id: "memory-update-event" }, run: undefined, stateChanges: [], toolExecutions: [], memoryMutations: [{ id: "mutation-1" }], predictions: [], predictionEvaluations: [], g3Tasks: [], scheduledTasks: [], outbox: [], derivedEvents: [] } : undefined)
    } as unknown as DebugUiRepository;
    const server = createDebugUiServer(repository);
    expect(JSON.parse((await request(server, "/api/agents/ao/events")).body)).toEqual([{ id: "memory-update-event", kind: "internal", runId: null }]);
    expect(JSON.parse((await request(server, "/api/agents/ao/trace-gaps")).body)).toEqual([{ id: "mutation-gap" }]);
    expect(JSON.parse((await request(server, "/api/agents/ao/events/memory-update-event")).body)).toMatchObject({ event: { id: "memory-update-event" }, memoryMutations: [{ id: "mutation-1" }] });
    expect((await request(server, "/api/agents/ao/events/missing")).status).toBe(404);
    server.close();
  });

  it("NFR-12: serves prediction, memory-update, background and G3 views", async () => {
    const repository = {
      listAgents: () => Promise.resolve([]), getOverview: () => Promise.resolve(undefined), listRuns: () => Promise.resolve([]), getRun: () => Promise.resolve(undefined), listMemories: () => Promise.resolve([]),
      listPredictions: () => Promise.resolve([{ id: "prediction-1" }]), listMemoryUpdates: () => Promise.resolve([{ id: "mutation-1" }]), listBackgroundExperiences: () => Promise.resolve([{ id: "aka-exp-0001" }]), listG3Tasks: () => Promise.resolve([{ id: "g3-1" }])
    } as unknown as DebugUiRepository;
    const server = createDebugUiServer(repository);
    expect(JSON.parse((await request(server, "/api/agents/ao/predictions")).body)).toEqual([{ id: "prediction-1" }]);
    expect(JSON.parse((await request(server, "/api/agents/ao/memory-updates")).body)).toEqual([{ id: "mutation-1" }]);
    expect(JSON.parse((await request(server, "/api/agents/ao/background-experiences")).body)).toEqual([{ id: "aka-exp-0001" }]);
    expect(JSON.parse((await request(server, "/api/agents/ao/g3")).body)).toEqual([{ id: "g3-1" }]);
    server.close();
  });

  it("NFR-12: returns 500 without crashing when a repository query fails", async () => {
    const repository = { listAgents: () => Promise.reject(new Error("query failed")), getOverview: () => Promise.resolve(undefined), listRuns: () => Promise.resolve([]), getRun: () => Promise.resolve(undefined), listMemories: () => Promise.resolve([]), listPredictions: () => Promise.resolve([]), listMemoryUpdates: () => Promise.resolve([]), listBackgroundExperiences: () => Promise.resolve([]), listG3Tasks: () => Promise.resolve([]) } as unknown as DebugUiRepository;
    const server = createDebugUiServer(repository);
    const response = await request(server, "/api/agents");
    expect(response.status).toBe(500);
    expect(JSON.parse(response.body)).toEqual({ error: "query failed" });
    server.close();
  });
  it("NFR-12: separates Agent Core decision, state changes, and post-processing", () => {
    const detail = {
      concernActivities: [
        { concernId: "concern-1", kind: "focused", focus: "穴の二層モデルを確かめたい", status: "active", occurredAt: "2026-12-02T08:57:43.000Z" },
        { concernId: "concern-1", kind: "progressed", focus: "穴の二層モデルを確かめたい", status: "active", occurredAt: "2026-12-02T08:58:12.000Z" }
      ],
      stateChanges: [
        { target: "mood", operation: "set", before: { levels: { joy: 2, relief: 4 } }, after: { levels: { joy: 5, relief: 4 } }, evidenceIds: [] },
        { target: "concerns", operation: "progress", before: { id: "concern-1", focus: "同じ" }, after: { id: "concern-1", focus: "同じ" }, evidenceIds: [] }
      ],
      memoryMutations: [{ operation: "create" }, { operation: "update" }],
      outbox: [{ status: "sent", attempt: 0, envelope: { destination: "discord" } }],
      experienceIntegrations: [{ status: "completed", applied: { memory: 1 }, failureReason: null }],
      derivedEvents: [], predictions: [], predictionEvaluations: [], g3Tasks: [], scheduledTasks: []
    };
    const snapshot = { state: { concerns: [{ id: "concern-1", focus: "穴の二層モデルを確かめたい", status: "active" }] } };
    const run = { result: { assessment: { feeling: [{ emotion: "relief", intensity: 3 }] }, output: { desire: { focus: "確認", intention: "verify" }, action: { type: "respond", content: "了解" } } }, failureReason: undefined };
    expect(eventDecisionView({ ...detail, run }, snapshot)).toMatchObject({ selectedConcern: { id: "concern-1" }, feeling: [{ emotion: "relief", intensity: 3 }], action: { type: "respond" } });
    const changes = eventStateChangeView({ ...detail, run });
    expect(changes.mood).toEqual([{ emotion: "joy", before: 2, after: 5, delta: 3 }]);
    expect(changes.concerns).toEqual([expect.objectContaining({ concernId: "concern-1", activities: [expect.objectContaining({ kind: "focused" }), expect.objectContaining({ kind: "progressed", note: "内容変更なし（進展マーカー）" })] })]);
    expect(changes.memory).toEqual({ total: 2, byOperation: { create: 1, update: 1 } });
    expect(eventPostProcessView({ ...detail, run })).toMatchObject({ delivery: [{ status: "sent", destination: "discord" }], experienceIntegration: [{ status: "completed" }] });
  });

});
