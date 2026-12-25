/* eslint-disable @typescript-eslint/no-implied-eval, @typescript-eslint/no-unsafe-call -- Evaluate the literal client script to exercise its pure view helpers. */
import { describe, expect, it } from "vitest";

import { debugPage } from "../../src/debug-ui/page.js";
import { eventOutcomeView } from "../../src/debug-ui/event-view.js";

function clientHelpers() {
  const match = /<script>([\s\S]*)<\/script>/u.exec(debugPage);
  if (match === null || match[1] === undefined) throw new Error("Debug UI script not found");
  const script = match[1].replace("void boot()", "");
  const document = { addEventListener: () => undefined };
  const window = { addEventListener: () => undefined };
  const factory = new Function("document", "window", `${script}\nreturn { timelineMatches, conversationNodeMatches, selectorInputHtml, selectorOutputHtml, agentCoreInputHtml, deltaHtml, expressionPolicyText, conversationBadge, toolHtml, sanitizeReflectionRows };`);
  return factory(document, window) as {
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
  });
});

  it("NFR-12: does not expose raw Tool input/output through detail views", () => {
    const client = clientHelpers();
    const html = client.toolHtml([{ name: "x", ok: true, input: { token: "secret-input-value" }, result: { secret: "secret-result-value" }, error: null, startedAt: "2026-12-05T00:00:00.000Z" }]);
    expect(html).not.toContain("secret-input-value");
    expect(html).not.toContain("secret-result-value");
    const safe = client.sanitizeReflectionRows([{ id: "reflection-1", input: { prompt: "private" }, output: { raw: "private" }, toolExecutions: [{ result: "private" }], status: "completed" }], ["input", "output", "toolExecutions"]);
    expect(JSON.stringify(safe)).not.toContain("private");
    expect(safe).toEqual([{ id: "reflection-1", status: "completed" }]);
  });
