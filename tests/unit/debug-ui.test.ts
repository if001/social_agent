import type { IncomingMessage, Server, ServerResponse } from "node:http";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { DebugUiRepository, type SqlQuery } from "../../src/debug-ui/repository.js";
import { createDebugUiServer } from "../../src/debug-ui/server.js";
import { concernDueOutcome, concernLineage } from "../../src/debug-ui/concern-reevaluation-view.js";
import { concernLifecycleHealth } from "../../src/debug-ui/concern-lifecycle-health.js";
import { conversationSummary, conversationTree, conversationTreeSummary } from "../../src/debug-ui/conversation-view.js";
import { debugPage } from "../../src/debug-ui/page.js";
import { eventCommitView, eventDecisionView, eventPostProcessView, eventSpeakerView } from "../../src/debug-ui/event-view.js";
import { personModelFieldHtml, relationshipFieldsHtml } from "../../src/debug-ui/person-model-view.js";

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

const testEscapeHtml = (value: unknown): string => {
  if (typeof value === "string") return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char] ?? char));
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return "—";
};

describe("Agent Debug UI", () => {
  it("FR-90, FR-94: presents active/inactive Conversation state without Goal/mode", () => {
    expect(conversationSummary([
      { status: "active", messageCount: 3, createdAt: "2026-11-28T00:00:00.000Z", updatedAt: "2026-11-28T00:05:00.000Z" },
      { status: "inactive", messageCount: 2 }
    ])).toEqual({
      total: 2,
      active: 1,
      recent: [
        { status: "active", messageCount: 3, createdAt: "2026-11-28T00:00:00.000Z", updatedAt: "2026-11-28T00:05:00.000Z" },
        { status: "inactive", messageCount: 2, createdAt: undefined, updatedAt: undefined }
      ]
    });
  });

  it("NFR-12, AC-27: renders every message root and joins Agent processing records", () => {
    const forest = conversationTree([
      { messageId: "root", parentKnown: true, eventId: "event-root", createdAt: "2026-11-29T00:00:00.000Z", speakerId: "aka", processingAgent: "shiro", conversationId: "shiro:root", conversationStatus: "active", conversationRootMessageId: "root", startedEventId: "event-root" },
      { messageId: "reply-a", parentKnown: true, parentMessageId: "root", runId: "run-a", createdAt: "2026-11-29T00:01:00.000Z", processingAgent: "shiro", text: "それ、どこが気になった？" },
      { messageId: "reply-a", parentKnown: true, parentMessageId: "root", sourceEventId: "event-a-peer", createdAt: "2026-11-29T00:01:00.000Z", processingAgent: "aka", text: "それ、どこが気になった？" },
      { messageId: "reply-b", parentKnown: true, parentMessageId: "reply-a", eventId: "event-b", createdAt: "2026-11-29T00:02:00.000Z", speakerId: "aka", processingAgent: "shiro", text: "結論の飛び方。" },
      { messageId: "older", parentKnown: false, parentMessageId: "deleted-parent", eventId: "event-old", createdAt: "2026-11-29T00:03:00.000Z", processingAgent: "shiro" },
      { messageId: "legacy", eventId: "event-legacy", createdAt: "2026-11-29T00:04:00.000Z", processingAgent: "shiro" },
      { messageId: "cycle-a", parentKnown: false, parentMessageId: "cycle-b", createdAt: "2026-11-29T00:05:00.000Z" },
      { messageId: "cycle-b", parentKnown: false, parentMessageId: "cycle-a", createdAt: "2026-11-29T00:06:00.000Z" },
      { messageId: "newer-root", parentKnown: true, createdAt: "2026-11-29T00:10:00.000Z" },
      { messageId: "newer-reply", parentKnown: true, parentMessageId: "newer-root", createdAt: "2026-11-29T00:11:00.000Z" }
    ]);
    expect(forest.map((root) => root.messageId)).toEqual(["newer-root", "cycle-b", "cycle-a", "legacy", "older", "root"]);
    expect(forest.find((root) => root.messageId === "root")).toMatchObject({ parentKnown: true });
    expect(forest.find((root) => root.messageId === "older")).toMatchObject({ parentKnown: false });
    expect(forest.find((root) => root.messageId === "root")?.children[0]?.children[0]).toMatchObject({ messageId: "reply-b", eventId: "event-b" });
    expect(forest.find((root) => root.messageId === "root")?.children[0]?.records).toEqual(expect.arrayContaining([expect.objectContaining({ processingAgent: "shiro", runId: "run-a" }), expect.objectContaining({ processingAgent: "aka", sourceEventId: "event-a-peer" })]));
    expect(conversationTreeSummary([{ messageId: "root", parentKnown: true }, { messageId: "reply", parentKnown: true, parentMessageId: "root" }, { messageId: "older", parentKnown: false, parentMessageId: "missing" }])).toEqual({ roots: 2, messages: 3, parentUnknownRoots: 1 });
    expect(debugPage).toContain("Conversation Tree");
    expect(debugPage).toContain("data-tree-page");
    expect(debugPage).not.toContain("tree-goal");
    expect(debugPage).not.toContain("goalsForNode(records)");
    expect(debugPage).toContain("histories.map(history=>");
    expect(debugPage).not.toContain("histories.map(h=>");
    expect(debugPage).toContain("active Conversation（bot-bot）");
    expect(debugPage).toContain("conversationTree");
    expect(debugPage).not.toContain("primary.direction");
    expect(debugPage).not.toContain("primary.parentKnown");
    expect(debugPage).toContain("node.parentKnown");
    expect(debugPage).toContain("recordLinks");
    expect(debugPage).toContain("record.runId");
    expect(debugPage).toContain("Conversation root");
  });

  it("NFR-12: renders Relationship aspects as subject-scoped fields with aspect-specific evidence", () => {
    const kvHtml = (label: string, value: string) => `<div data-field="${label}">${value}</div>`;
    const evidenceLinks = (ids: unknown) => Array.isArray(ids) && ids.length > 0 ? ` <a data-evidence>${ids.join(",")}</a>` : "";
    const html = relationshipFieldsHtml([
      { subjectId: "user-main", version: 2, aspects: [{ aspect: "character", summary: "<慎重>", evidenceEventIds: ["event-char"] }, { aspect: "stance", summary: "まず確かめる", evidenceEventIds: ["event-stance"] }] },
      { subjectId: "shiro", version: 1, aspects: [{ aspect: "values", summary: "仲間を大切にする", evidenceEventIds: [] }] }
    ], kvHtml, testEscapeHtml, evidenceLinks);
    expect(html).toContain("user-main");
    expect(html).toContain("version 2");
    expect(html).toContain('<div data-field="character">&lt;慎重&gt; <a data-evidence>event-char</a></div>');
    expect(html).toContain('<div data-field="stance">まず確かめる <a data-evidence>event-stance</a></div>');
    expect(html).toContain("shiro");
    expect(html).toContain('<div data-field="values">仲間を大切にする</div>');
    expect(html).not.toContain("description");
    expect(relationshipFieldsHtml([], kvHtml, testEscapeHtml, evidenceLinks)).toBe("");
  });

  it("NFR-12: uses the same person-model field helper for Self and Relationship", () => {
    const pageSource = readFileSync(resolve(process.cwd(), "src/debug-ui/page.ts"), "utf8");
    expect(pageSource).toContain("const proven=(field,value)=>personModelFieldHtml(");
    expect(pageSource).toContain("relationshipFieldsHtml(state.relationships||[]");
    expect(pageSource).not.toContain("<th>description</th>");
    expect(pageSource).toContain("hpanel('Relationship',relationshipHtml||empty('Relationship なし')");
    expect(pageSource).toContain("snapshot.otherPersonModels||[]");
    expect(personModelFieldHtml({ aspect: "character", summary: "<慎重>", evidenceEventIds: ["event-char"] }, (label, value) => `<div data-field="${label}">${value}</div>`, testEscapeHtml, (ids) => Array.isArray(ids) ? ` <a>${ids.join(",")}</a>` : "")).toBe('<div data-field="character">&lt;慎重&gt; <a>event-char</a></div>');
  });

  it("NFR-12: generates a syntactically valid client script", () => {
    const script = /<script>([\s\S]*)<\/script>/u.exec(debugPage)?.[1];
    expect(script).toBeDefined();
    expect(() => new Function(script ?? "")).not.toThrow();
  });

  it("NFR-12: removes PersonBasicKnowledge from Conversations and shows current Emotion in State", () => {
    const pageSource = readFileSync(resolve(process.cwd(), "src/debug-ui/page.ts"), "utf8");
    expect(pageSource).not.toContain("hpanel('PersonBasicKnowledge',basic.length");
    expect(pageSource).not.toContain("const basic=overview.personBasicKnowledge||[];");
    expect(pageSource).toContain("const emotionRows=overview.emotionEpisodes||[]");
    expect(pageSource).toContain("hpanel('Emotion',emotionHtml,emotionRows,true)");
    expect(pageSource).toContain("Emotion なし");
  });

  it("OV-06, FR-8: projects current Concern fields rather than legacy writer fields", () => {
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
    expect(concernLifecycleHealth([{ id: "active", status: "active" }, { id: "past-a", status: "inactive" }, { id: "past-b", status: "inactive" }], [{ kind: "created" }, { kind: "created" }, { kind: "derived" }, { kind: "focused" }, { kind: "reviewed" }, { kind: "deactivated" }])).toEqual({ current: { total: 3, active: 1, inactive: 2 }, activities: { created: 2, derived: 1, focused: 1, reviewed: 1, deactivated: 1 } });
  });

  it("NFR-12: renders Concern lifecycle and concern-due outcomes from durable Event and Activity fixtures", () => {
    const activities = [{
      kind: "deactivated", reason: "stagnant", focus: "親の関心", occurredAt: "2026-11-25T00:00:00.000Z"
    }, {
      kind: "derived", direction: "exploration-domain", previousCloseReason: "stagnant", focus: "子の関心", sourceConcernFocus: "親の関心",
      evidenceMemoryIds: ["memory-1"], eventKind: "concern-due", eventSummary: "新しい経験を受け取った", occurredAt: "2026-11-25T00:00:01.000Z"
    }];
    expect(concernLineage(activities)).toEqual([expect.objectContaining({ parent: "親の関心", child: "子の関心", direction: "exploration-domain", previousCloseReason: "stagnant", evidenceMemoryIds: ["memory-1"] })]);
    expect(concernDueOutcome({ event: { internalKind: "concern-due" }, concernActivities: activities })).toMatchObject({ result: "close → create を確定", closeReason: "stagnant", direction: "exploration-domain", previousCloseReason: "stagnant" });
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
      if (sql.includes("FROM agent_states WHERE")) return Promise.resolve([{ }] as T[]);
      if (sql.includes("FROM conversation_route_decisions")) return Promise.resolve([{ decision: "ignore", reason: "route" }] as T[]);
      if (sql.includes("FROM conversations c")) return Promise.resolve([{ status: "active", counterpart: "aka" }] as T[]);
      if (sql.includes("WITH RECURSIVE")) return Promise.resolve([{ messageId: "message-1" }] as T[]);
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
    expect(calls.filter(({ values }) => values[0] === "ao")).toHaveLength(24);
    expect(calls.find(({ sql }) => sql.includes("FROM concerns"))?.values).toEqual(["ao"]);
    expect(calls.find(({ sql }) => sql.includes("FROM emotion_episodes"))?.values).toEqual(["ao"]);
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
    expect(calls.find(({ sql }) => sql.includes("WITH RECURSIVE seed_messages"))?.sql).toContain("ORDER BY MAX(m.created_at) DESC");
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
    expect(overview?.state).toEqual({ concerns: [], relationships: [] });
    expect(calls.find(({ sql }) => sql.includes("FROM agent_states WHERE"))?.sql).not.toContain("mood_vector");
    expect(calls.find(({ sql }) => sql.includes("FROM agent_states WHERE"))?.sql).toContain("version");
    expect(overview?.conversations).toEqual([expect.objectContaining({ status: "active" })]);
    expect(overview?.conversationMessages).toEqual([expect.objectContaining({ messageId: "message-1" })]);
    expect(overview?.conversationRouteDecisions).toEqual([expect.objectContaining({ decision: "ignore" })]);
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
    expect(calls.every(({ sql }) => /^(?:SELECT|WITH)\b/u.test(sql.trim()))).toBe(true);
    expect(calls.every(({ sql }) => !/\b(?:INSERT|UPDATE|DELETE|MERGE|TRUNCATE|CREATE|ALTER|DROP|GRANT|REVOKE)\b/iu.test(sql))).toBe(true);
    expect(calls.find(({ sql }) => sql.includes("FROM events e LEFT JOIN LATERAL"))?.values).toEqual(["ao", 500]);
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
    expect(calls.find(({ sql }) => sql.includes("WITH current_conversations"))?.sql).toContain("conversations conv ON conv.id=cm.conversation_id AND conv.agent_id=$1");
    expect(calls.find(({ sql }) => sql.includes("FROM observation_gate_decisions WHERE event_id=$1"))?.values).toEqual(["event-1"]);
    expect(calls.filter(({ sql }) => sql.includes("source_event_id=$2")).every(({ values }) => values[0] === "ao" && values[1] === "event-1")).toBe(true);
  });

  it("NFR-12: builds Findings from bounded SELECTs scoped to the selected Agent", async () => {
    const calls: { sql: string; values: readonly unknown[] }[] = [];
    const query: SqlQuery = <T>(sql: string, values: readonly unknown[] = []) => {
      calls.push({ sql, values });
      if (sql.includes("FROM agent_runs r JOIN events e") && sql.includes("input_snapshot IS NULL")) return Promise.resolve([{ runId: "run-1", eventId: "event-1", occurredAt: new Date(), observation: { summary: "old" } }] as T[]);
      if (sql.includes("FROM experience_integrations i JOIN agent_runs r")) return Promise.resolve([{ id: "integration-1", status: "failed", failureReason: "integration failed", occurredAt: new Date(), eventId: "event-2", runId: "run-2" }] as T[]);
      if (sql.includes("FROM outbox_messages o")) return Promise.resolve([{ id: "outbox-1", status: "failed", attempt: 1, occurredAt: new Date(), eventId: "event-3", runId: "run-3" }] as T[]);
      if (sql.includes("FROM memory_mutations m LEFT JOIN events")) return Promise.resolve([{ id: "gap-1", operation: "create", sourceEventId: "missing-event", memoryId: "memory-1", createdAt: new Date() }] as T[]);
      return Promise.resolve([]);
    };
    const repository = new DebugUiRepository(query);
    const result = await repository.getFindings("ao", 200);
    expect(calls.every(({ sql }) => /^SELECT\b/u.test(sql.trim()))).toBe(true);
    expect(calls.filter(({ values }) => values[0] === "ao").length).toBeGreaterThanOrEqual(5);
    expect(calls.find(({ sql }) => sql.includes("input_snapshot IS NULL"))?.values).toEqual(["ao", 100]);
    expect(result.items.map(({ kind }) => kind)).toEqual(expect.arrayContaining(["missing-snapshot", "integration-failure", "delivery-failure", "trace-gap"]));
  });

  it("NFR-12: serves overview and returns 404 for an unknown Run", async () => {
    const repository = {
      listAgents: () => Promise.resolve([{ id: "ao", familyId: "social-agents", active: true, stateUpdatedAt: null }]),
      getOverview: () => Promise.resolve({ agent: { id: "ao" }, state: {}, scheduledTasks: [], schedules: [], reflections: [] }),
      listRuns: () => Promise.resolve([]), getRun: () => Promise.resolve(undefined), listMemories: () => Promise.resolve([])
    } as unknown as DebugUiRepository;
    const server = createDebugUiServer(repository);
    expect(JSON.parse((await request(server, "/api/agents")).body)).toEqual([{ id: "ao", familyId: "social-agents", active: true, stateUpdatedAt: null }]);
    expect((await request(server, "/api/agents/ao/runs/missing")).status).toBe(404);
    expect((await request(server, "/")).headers["content-type"]).toContain("text/html");
    expect((await request(server, "/agents/ao/timeline")).status).toBe(200);
    expect((await request(server, "/agents/ao/timeline")).headers["content-type"]).toContain("text/html");
    server.close();
  });

  it("NFR-12: ships the URL-based Debug UI shell", async () => {
    const repository = { listAgents: () => Promise.resolve([]), getOverview: () => Promise.resolve(undefined), listRuns: () => Promise.resolve([]), getRun: () => Promise.resolve(undefined), listMemories: () => Promise.resolve([]) } as unknown as DebugUiRepository;
    const server = createDebugUiServer(repository); const page = (await request(server, "/")).body;
    expect(page).toContain("const __name=(value)=>value;");
    expect(page).toContain("Agent Debug");
    expect(page).toContain("/agents/");
    expect(page).toContain("Timeline");
    expect(page).toContain("Conversations");
    expect(page).toContain("State");
    expect(page).toContain("Metrics");
    expect(page).toContain("renderMetrics");
    expect(page).toContain("stable=");
    expect(page).toContain("gap base");
    expect(page).toContain("PersonKnowingProfile");
    expect(page).toContain("personDeficit");
    expect(page).toContain("basicDeficit");
    expect(page).toContain("displayStage");
    expect(page).toContain("clusterCount");
    expect(page).toContain("topicCount");
    expect(page).toContain("snapshot.personKnowingProfile===undefined?'なし'");
    expect(page).toContain("basic '+Number(snapshot.personKnowingProfile.basicCoverage).toFixed(3)");
    expect(page).toContain("Number(c.score).toFixed(3)");
    expect(page).toContain("c.reason");
    expect(page).toContain("function selectorInputHtml");
    expect(page).toContain("function agentCoreInputHtml");
    expect(page).toContain("metrics-days");
    expect(page).toContain("/metrics?days=");
    expect(page).toContain("user-main (active/total)");
    expect(page).toContain("engage → no-external-action");
    expect(page).toContain("history.pushState");
    expect(page).toContain("popstate");
    expect(page).toContain("data-link");
    expect(page).toContain("function conversationTree");
    expect(page).toContain("親不明root");
    expect(page).toContain("function h(value)");
    expect(page).toContain("function eventPurpose(item)");
    expect(page).toContain("function kv(label,value)");
    expect(page).toContain("function hpanel(title,summaryHtml");
    expect(page).toContain("function empty(text)");
    expect(page).toContain("function eventDecisionView");
    expect(page).toContain("function eventCommitView");
    expect(page).toContain("function eventPostProcessView");
    expect(page).toContain("1. Event");
    expect(page).toContain("3. Desire Selector");
    expect(page).toContain("4. Agent Core");
    expect(page).toContain("5. Core後処理");
    expect(page).toContain("Runtime専用分岐");
    expect(page).toContain("active conversation");
    expect(page).toContain("conversationBadge");
    expect(page).not.toContain("primary.direction");
    expect(page).toContain("実行なし");
    expect(page).toContain("kvHtml");
    expect(page).toContain("class=\"chip\"");
    expect(page).toContain("Commit（内部処理）");
    expect(page).toContain("item.name||item.tool");
    expect(page).toContain("status==='ignored'");
    expect(page).toContain("events?limit=500");
    expect(page).toContain("step-");
    expect(page).toContain("読み取り専用");
    expect(page).toContain("内部思考");
    expect(page).not.toContain("MutationObserver");
    expect(page).not.toContain("setInterval");
    server.close();
  });

  it("NFR-12: maps the Tool execution column to name", async () => {
    const calls: string[] = [];
    const repository = new DebugUiRepository(<T>(sql: string) => {
      calls.push(sql);
      if (sql.includes("FROM events")) return Promise.resolve([{ id: "event-1", kind: "internal", observation: {}, source: "scheduler" }] as T[]);
      if (sql.includes("FROM agent_runs")) return Promise.resolve([{ id: "run-1" }] as T[]);
      if (sql.includes("FROM tool_executions")) return Promise.resolve([{ id: "tool-1", name: "self_get", ok: true }] as T[]);
      return Promise.resolve([]);
    });
    await repository.getEventTrace("ao", "event-1");
    expect(calls.find((sql) => sql.includes("FROM tool_executions"))).toContain('tool AS "name"');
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

  it("NFR-12: serves SQL metrics for the selected Agent", async () => {
    const metrics = { windowDays: 7, generatedAt: new Date("2026-01-01T00:00:00.000Z"), concern: { active: 1, total: 2 }, conversation: { total: 1 }, self: {}, memory: {}, relationship: {}, autonomy: {} };
    const repository = { getMetrics: (agentId: string, days: number) => { expect(agentId).toBe("ao"); expect(days).toBe(7); return Promise.resolve(metrics); } } as unknown as DebugUiRepository;
    const server = createDebugUiServer(repository);
    const response = await request(server, "/api/agents/ao/metrics?days=7");
    expect(response.status).toBe(200);
    expect(JSON.parse(response.body)).toMatchObject({ windowDays: 7, concern: { active: 1 } });
    server.close();
  });

  it("NFR-12: follows memory-update payload source to its applied memory mutations", async () => {
    const calls: { sql: string; values: readonly unknown[] }[] = [];
    const repository = new DebugUiRepository(<T>(sql: string, values: readonly unknown[] = []) => {
      calls.push({ sql, values });
      if (sql.includes("FROM events WHERE agent_id=$1 AND id=$2")) return Promise.resolve([{ id: "memory-update-event", kind: "internal", observation: { content: { targetKind: "memory-update", sourceKind: "agent-run", sourceId: "source-event", sourceEventId: "source-event" } } }] as T[]);
      return Promise.resolve([]);
    });
    await repository.getEventTrace("ao", "memory-update-event");
    expect(calls.find(({ sql }) => sql.includes("FROM memory_mutations WHERE agent_id=$1"))?.values).toEqual(["ao", "memory-update-event", "agent-run", "source-event"]);
  });

  it("NFR-12: serves the Findings read API", async () => {
    const repository = { getFindings: (agentId: string, limit: number) => { expect(agentId).toBe("ao"); expect(limit).toBe(40); return Promise.resolve({ generatedAt: new Date("2026-01-01T00:00:00.000Z"), items: [{ id: "run-failure:event-1", kind: "run-failure", title: "Run失敗", reason: "timeout", occurredAt: "2026-01-01T00:00:00.000Z", eventId: "event-1", status: "failed" }] }); } } as unknown as DebugUiRepository;
    const server = createDebugUiServer(repository);
    const response = await request(server, "/api/agents/ao/findings?limit=40");
    expect(response.status).toBe(200);
    expect(JSON.parse(response.body)).toMatchObject({ items: [{ kind: "run-failure", eventId: "event-1" }] });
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
      ],
      stateChanges: [
        { target: "concerns", operation: "progress", before: { id: "concern-1", focus: "同じ" }, after: { id: "concern-1", focus: "同じ" }, evidenceIds: [] }
      ],
      memoryMutations: [{ operation: "create" }, { operation: "update" }],
      outbox: [{ status: "sent", attempt: 0, envelope: { destination: "discord" } }],
      experienceIntegrations: [{ status: "completed", applied: { memory: 1 }, failureReason: null }],
      derivedEvents: [], predictions: [], predictionEvaluations: [], g3Tasks: [], scheduledTasks: []
    };
    const snapshot = { state: { concerns: [{ id: "concern-1", focus: "穴の二層モデルを確かめたい", status: "active" }] } };
    const run = { result: { assessment: { emotions: [{ emotion: "relief", targetKind: "event", targetLabel: "確認", sourceKinds: ["external"], intensity: 3 }] }, output: { desire: { focus: "確認", intention: "verify" }, action: { type: "respond", content: "了解" } } }, failureReason: undefined };
    expect(eventDecisionView({ ...detail, run }, snapshot)).toMatchObject({ selectedConcern: { id: "concern-1" }, emotions: [{ emotion: "relief", intensity: 3 }], action: { type: "respond" } });
    const commit = eventCommitView({ ...detail, run });
    expect(commit.focusedConcerns).toEqual([expect.objectContaining({ id: "concern-1" })]);
    expect(commit.outboxCreated).toBe(1);
    const post = eventPostProcessView({ ...detail, run });
    expect(post.concernLifecycle).toEqual([]);
    expect(post.experienceIntegration).toMatchObject({ memory: { total: 2, byOperation: { create: 1, update: 1 } } });
    expect(post.experienceIntegration).not.toHaveProperty("relationshipChanges");
    expect(post.delivery).toEqual([{ status: "sent", attempt: 0, destination: "discord" }]);
  });


  it("NFR-12: separates the message speaker from the processing Agent in Event views", () => {
    expect(eventSpeakerView({ kind: "message-received", agentId: "shiro", observation: { actor: { id: "discord-peer-1", type: "agent" }, content: { peerName: "アカ", subjectId: "aka" } } })).toEqual({ speaker: "アカ", processor: "shiro", messageEvent: true });
    expect(eventSpeakerView({ kind: "message-received", agentId: "shiro", observation: { actor: { id: "discord-peer-1", type: "agent" }, content: { subjectId: "aka" } } })).toEqual({ speaker: "discord-peer-1", processor: "shiro", messageEvent: true });
    expect(eventSpeakerView({ kind: "user-message", agentId: "shiro", observation: { actor: { id: "discord-user-1", type: "human" }, content: { text: "こんにちは" } } })).toEqual({ speaker: "discord-user-1", processor: "shiro", messageEvent: true });
    expect(eventSpeakerView({ kind: "internal", agentId: "shiro", observation: { content: { targetKind: "idle" } } })).toEqual({ speaker: null, processor: "shiro", messageEvent: false });
  });
});
