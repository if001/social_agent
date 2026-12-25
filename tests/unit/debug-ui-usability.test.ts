/* eslint-disable @typescript-eslint/no-implied-eval, @typescript-eslint/no-unsafe-call -- Evaluate the literal client script to exercise its pure view helpers. */
import { describe, expect, it } from "vitest";

import { debugPage } from "../../src/debug-ui/page.js";
import { eventOutcomeView } from "../../src/debug-ui/event-view.js";

function clientHelpers() {
  const match = /<script>([\s\S]*)<\/script>/u.exec(debugPage);
  if (match === null || match[1] === undefined) throw new Error("Debug UI script not found");
  const script = match[1].replace("void boot()", "");
  const elements = new Map<string, { innerHTML: string; textContent: string; value: string; disabled: boolean; dataset: Record<string, string>; addEventListener: () => void; querySelectorAll: () => never[]; getAttribute: () => null }>();
  const element = (id: string) => ({ innerHTML: "", textContent: "", value: "", disabled: false, dataset: {}, addEventListener: () => undefined, querySelectorAll: () => [], getAttribute: () => null });
  const document = { addEventListener: () => undefined, getElementById: (id: string) => { if (!elements.has(id)) elements.set(id, element(id)); return elements.get(id); }, querySelectorAll: () => [] };
  const window = { addEventListener: () => undefined };
  const location = { search: "", pathname: "/agents/ao/timeline" };
  const history = { replaceState: (_state: unknown, _title: unknown, url: string) => { const parsed = new URL(url, "https://debug.test"); location.pathname = parsed.pathname; location.search = parsed.search; } };
  const factory = new Function("document", "window", "location", "history", `${script}\nreturn { timelineMatches, timelineQuery, jstDate, conversationNodeMatches, selectorInputHtml, selectorOutputHtml, agentCoreInputHtml, deltaHtml, expressionPolicyText, conversationBadge, toolHtml, sanitizeReflectionRows, relatedHtml, safeTraceDetail, step5BadgeOf, location };`);
  return factory(document, window, location, history) as {
    timelineMatches: (event: Record<string, unknown>, query: Record<string, unknown>) => boolean;
    conversationNodeMatches: (node: Record<string, unknown>, query: string, status: string) => boolean;
    selectorInputHtml: (snapshot: Record<string, unknown>) => string;
    selectorOutputHtml: (decision: Record<string, unknown>, snapshot: Record<string, unknown>) => string;
    agentCoreInputHtml: (snapshot: Record<string, unknown>) => string;
    deltaHtml: (value: number, previous: number, digits: number) => string;
    expressionPolicyText: (value: Record<string, unknown> | undefined) => string;
    conversationBadge: (value: Record<string, unknown>) => string;
    toolHtml: (items: readonly Record<string, unknown>[]) => string;
    sanitizeReflectionRows: (rows: readonly Record<string, unknown>[], keys: readonly string[]) => readonly Record<string, unknown>[];
    timelineQuery: (changes: Record<string, unknown>) => void;
    jstDate: (value: unknown) => string;
    relatedHtml: (rows: readonly Record<string, unknown>[]) => string;
    safeTraceDetail: (detail: Record<string, unknown>) => Record<string, unknown>;
    step5BadgeOf: (outcome: Record<string, unknown>) => string;
    location: { search: string; pathname: string };
  };
}

describe("Debug UI usability helpers", () => {
  const baseEvent = {
    id: "event-1", runId: "run-1", correlationId: "corr-1", kind: "message-received", agentId: "ao", source: "discord", status: "completed", occurredAt: "2026-12-05T00:00:00.000Z",
    observation: { summary: "今日の予定を確認する", actor: { id: "peer-1" }, content: { peerName: "アカ" } },
    result: { output: { desire: { focus: "予定", intention: "verify" }, action: { type: "respond", content: "確認します" } } },
    conversationStatus: "active", observationGate: { decision: "engage" }
  };
  const noFilter = { q: "", kind: "all", status: "all", from: "", to: "", anomaly: false, density: "compact" };

  it("NFR-12: filters Timeline by summary, IDs, action, status, period, and anomaly", () => {
    const client = clientHelpers();
    expect(client.timelineMatches(baseEvent, noFilter)).toBe(true);
    expect(client.timelineMatches(baseEvent, { ...noFilter, q: "予定" })).toBe(true);
    expect(client.timelineMatches(baseEvent, { ...noFilter, q: "missing" })).toBe(false);
    expect(client.timelineMatches(baseEvent, { ...noFilter, status: "完了" })).toBe(true);
    expect(client.timelineMatches(baseEvent, { ...noFilter, from: "2026-12-06" })).toBe(false);
    expect(client.timelineMatches(baseEvent, { ...noFilter, anomaly: true })).toBe(false);
    expect(client.timelineMatches({ ...baseEvent, status: "failed" }, { ...noFilter, anomaly: true })).toBe(true);
    expect(client.timelineMatches({ ...baseEvent, conversationStatus: "inactive" }, { ...noFilter, q: "inactive" })).toBe(true);
    expect(client.timelineMatches({ ...baseEvent, runId: null }, { ...noFilter, missingRun: true })).toBe(true);
    expect(client.timelineMatches(baseEvent, { ...noFilter, missingRun: true })).toBe(false);
    expect(client.timelineMatches({ ...baseEvent, runId: null, internalKind: "memory-update" }, { ...noFilter, missingRun: true })).toBe(false);
  });

  it("NFR-12: matches a threaded Conversation by own records and descendants", () => {
    const client = clientHelpers();
    const node = { messageId: "root", parentKnown: true, records: [{ text: "root text", speakerId: "peer" }], children: [{ messageId: "child", records: [{ text: "child text" }], children: [] }] };
    expect(client.conversationNodeMatches(node, "root text", "all")).toBe(true);
    expect(client.conversationNodeMatches(node, "child text", "all")).toBe(true);
    expect(client.conversationNodeMatches(node, "missing", "all")).toBe(false);
  });

  it("NFR-12: shows Desire Selector inputs and all three decisions, including expressionPolicy", () => {
    const client = clientHelpers();
    const snapshot = {
      observation: { summary: "問い合わせ" }, state: { concerns: [{ status: "active", focus: "展示", motiveKinds: ["curiosity"] }] },
      histories: [{ role: "user", content: "前回の話", occurredAt: "2026-12-04T00:00:00.000Z" }],
      currentSelf: { character: "落ち着き", values: "記録", communicationStyle: "簡潔", boundaries: "境界" },
      attentionCandidates: [{ kind: "concern", label: "展示", score: 0.9, reason: "現在の関心" }], personKnowingProfile: { basicCoverage: 0.1, topicBreadth: 0, topicDepth: 0, personModelCoverage: 0 },
      personBasicKnowledge: { stable: false }, emotionEpisodes: [{ id: "e1" }, { id: "e2" }], predictionContext: { previousPrediction: { id: "p1" } }, desirePolicy: "確認する", expressionPolicy: { tone: "calm", intensity: "low", guidance: "短く" }
    };
    const input = client.selectorInputHtml(snapshot);
    expect(input).toContain("PredictionContext");
    expect(input).toContain("感情Episode（作動集合）");
    expect(input).toContain("<span>2件</span>");
    expect(input).toContain("注意候補");
    expect(input).toContain("関係知識");
    const output = client.selectorOutputHtml({ desire: { focus: "展示", intention: "verify" } }, snapshot);
    expect(output).toContain("DesirePolicy");
    expect(output).toContain("expressionPolicy");
    expect(output).toContain("tone calm");
    expect(output).toContain("短く");
    const core = client.agentCoreInputHtml(snapshot);
    expect(core).toContain("DesirePolicy");
    expect(core).toContain("expressionPolicy");
    expect(input).toContain("<b>応答前予測</b><span>なし</span>");
    const withPre = client.selectorInputHtml({ ...snapshot, predictionContext: { previousPrediction: { id: "pre:run-1" }, g3: {} } });
    expect(withPre).toContain("<b>応答前予測</b><span>あり</span>");
    expect(withPre).toContain("<b>pre-response G3</b><span>あり</span>");
  });

  it("NFR-12: formats previous-period deltas without inventing values", () => {
    const client = clientHelpers();
    expect(client.deltaHtml(12, 10, 0)).toContain("+2");
    expect(client.deltaHtml(10, 10, 0)).toContain("±0");
    expect(client.deltaHtml(10, undefined as unknown as number, 0)).toBe("");
  });

  it("NFR-12: shows an outcome status, action, change counts, and issues", () => {
    const detail = {
      event: { id: "e", kind: "message-received", status: "completed", observation: { content: {} } },
      run: { id: "r", finishedAt: "2026-12-05T00:00:01.000Z", inputSnapshot: { observation: {} }, result: { output: { action: { type: "respond" } } } },
      stateChanges: [{ id: "s1" }], memoryMutations: [{ id: "m1" }], outbox: [], experienceIntegrations: [], g3Tasks: [], derivedEvents: [], predictions: [],
      concernActivities: [{ kind: "focused" }]
    };
    expect(eventOutcomeView(detail)).toMatchObject({ status: "完了", actionType: "respond", hasRun: true, issues: [], changes: { stateChanges: 1, memoryMutations: 1, concernLifecycle: 0 } });
    const failed = eventOutcomeView({ ...detail, run: { ...detail.run, failureReason: "timeout" } });
    expect(failed.status).toBe("失敗");
    expect(Array.isArray(failed.issues)).toBe(true);
    const runtime = eventOutcomeView({ ...detail, event: { ...detail.event, kind: "internal", observation: { content: { targetKind: "concern-formation" } } }, run: undefined });
    expect(runtime).toMatchObject({ runtimeOnly: "concern-formation", nonCore: true });
    const postFailed = eventOutcomeView({ ...detail, outbox: [{ status: "failed", attempt: 1 }], experienceIntegrations: [{ status: "failed", applied: null }], g3Tasks: [{ status: "failed", input: { phase: "post-response" } }, { status: "failed", input: { phase: "pre-response" } }] });
    expect(postFailed.postFailures).toBe(3);
    expect(postFailed.issues).toEqual(expect.arrayContaining(["Experience Integration失敗 1件", "配送失敗 1件", "G3失敗 1件", "応答前G3失敗 1件"]));
    const mutationFailed = eventOutcomeView({ ...detail, memoryMutations: [{ status: "failed", failureReason: "write failed" }] });
    expect(mutationFailed.postFailures).toBe(1);
    expect(mutationFailed.issues).toContain("Memory mutation失敗 1件");
  });
});

  it("NFR-12: does not expose raw Tool input/output through detail views", () => {
    const client = clientHelpers();
    const html = client.toolHtml([{ name: "x", ok: true, input: { token: "secret-input-value" }, result: { secret: "secret-result-value" }, error: null, startedAt: "2026-12-05T00:00:00.000Z" }]);
    expect(html).not.toContain("secret-input-value");
    expect(html).not.toContain("secret-result-value");
    const stringHtml = client.toolHtml([{ name: "y", ok: true, result: "secret-string-result", error: null }]);
    expect(stringHtml).not.toContain("secret-string-result");
    expect(stringHtml).toContain("文字列");
    const safe = client.sanitizeReflectionRows([{ id: "reflection-1", input: { prompt: "private" }, output: { raw: "private" }, toolExecutions: [{ result: "private" }], status: "completed" }], ["input", "output", "toolExecutions"]);
    expect(JSON.stringify(safe)).not.toContain("private");
    expect(safe).toEqual([{ id: "reflection-1", status: "completed" }]);
  });

describe("Debug UI review regressions", () => {
  it("NFR-12: keeps density=all and a literal all search in the URL state", () => {
    const client = clientHelpers();
    client.location.search = "";
    client.timelineQuery({ density: "all", q: "all" });
    const params = new URLSearchParams(client.location.search);
    expect(params.get("density")).toBe("all");
    expect(params.get("q")).toBe("all");
  });

  it("NFR-12: compares date filters using Asia/Tokyo calendar dates", () => {
    const client = clientHelpers();
    expect(client.jstDate("2026-12-04T15:30:00.000Z")).toBe("2026-12-05");
    const event = { id: "e-midnight", agentId: "ao", kind: "message-received", occurredAt: "2026-12-04T15:30:00.000Z", observation: { summary: "深夜" }, conversationStatus: null };
    expect(client.timelineMatches(event, { q: "", kind: "all", status: "all", from: "2026-12-05", to: "2026-12-05", anomaly: false, density: "compact" })).toBe(true);
  });

  it("NFR-12: shows only the newest 20 related Events in the summary", () => {
    const client = clientHelpers();
    const rows = Array.from({ length: 21 }, (_, index) => ({ id: `related-${String(index)}`, kind: "internal", occurredAt: new Date(Date.UTC(2026, 11, index + 1)).toISOString(), observation: { summary: `event ${String(index)}` }, relation: "derived", status: "completed" }));
    const html = client.relatedHtml(rows);
    expect(html).toContain("related-20");
    expect(html).not.toContain("related-0<");
  });

  it("NFR-12: keeps Tool input and result out of Compare raw detail too", () => {
    const client = clientHelpers();
    const safe = client.safeTraceDetail({ toolExecutions: [{ name: "x", input: { token: "secret-input" }, result: { value: "secret-result" }, error: null }], run: { result: { toolExecutions: [{ name: "nested", input: { token: "nested-secret-input" }, result: { value: "nested-secret-result" }, error: null }], output: { action: { type: "respond" } } } } });
    expect(JSON.stringify(safe)).not.toContain("secret");
    expect(JSON.stringify(safe)).toContain("nested");
  });
});

describe("Debug UI Step 5 badge", () => {
  it("NFR-12: a failed memory-update Event is failed, not executed", () => {
    const client = clientHelpers();
    expect(client.step5BadgeOf({ postFailures: 0, status: "失敗", runtimeOnly: "memory-update", hasRun: false })).toContain(">失敗<");
    expect(client.step5BadgeOf({ postFailures: 0, status: "失敗", runtimeOnly: "", hasRun: true })).toContain(">未実行<");
    expect(client.step5BadgeOf({ postFailures: 0, status: "完了", runtimeOnly: "memory-update", hasRun: false })).toContain(">実行<");
  });
});
