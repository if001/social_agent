import { describe, expect, it } from "vitest";

import { ObservationGate, type ObservationGateDecision, type ObservationGateModel } from "../../src/application/observation-gate.js";
import { normalizeObservationGateDecision, observationGatePayload, observationGateSystemPrompt } from "../../src/infrastructure/agent/observation-gate-model.js";
import type { DomainEvent } from "../../src/domain/contracts.js";

const event: DomainEvent = { id: "observed-1", agentId: "shiro", kind: "message-received", occurredAt: "2026-11-21T00:00:00.000Z", payload: { text: "噂の変質まわりを読んでいる", senderKind: "peer", addressing: "observed", peerName: "aka", subjectId: "aka" } };

describe("ObservationGate", () => {
  it("FR-91: frames engagement as the Agent's own curiosity and feeling, not a reply obligation", () => {
    expect(observationGateSystemPrompt).toContain("自分の好奇心");
    expect(observationGateSystemPrompt).toContain("現在のMood");
    expect(observationGateSystemPrompt).toContain("会話の目的");
    expect(observationGateSystemPrompt).toContain("具体的な未解決の問い");
    expect(observationGateSystemPrompt).toContain("decisionとreasonだけを必ず返す");
  });

  it("FR-91: allows play and peer curiosity as concrete engagement reasons", () => {
    expect(observationGateSystemPrompt).toContain("相手の反応を試す");
    expect(observationGateSystemPrompt).toContain("相手への興味");
    expect(observationGateSystemPrompt).toContain("具体的な遊びの対象");
  });

  it("FR-91: passes addressedTo and replyTo into the bounded Gate payload", () => {
    const payload = observationGatePayload({ text: "投稿", peerName: "aka", self: { character: "好奇心", values: "観察する", communicationStyle: "", boundaries: "" }, mood: { updatedAt: "2026-01-01T00:00:00.000Z", levels: {} }, concerns: [], memories: [], addressedTo: "user", replyTo: { speakerName: "aka", addressedTo: "user" } });
    expect(payload).toMatchObject({ addressedTo: "user", replyTo: { speakerName: "aka", addressedTo: "user" } });
    expect(observationGatePayload({ text: "投稿", peerName: "aka", self: { character: "好奇心", values: "観察する", communicationStyle: "", boundaries: "" }, mood: { updatedAt: "2026-01-01T00:00:00.000Z", levels: {} }, concerns: [], memories: [] })).not.toHaveProperty("addressedTo");
  });

  it("FR-91: explains addressedTo/replyTo values and self-addressing precedence", () => {
    expect(observationGateSystemPrompt).toContain("self=自分");
    expect(observationGateSystemPrompt).toContain("user=owner human");
    expect(observationGateSystemPrompt).toContain("replyTo.speakerName");
    expect(observationGateSystemPrompt).toContain("親投稿の宛先");
    expect(observationGateSystemPrompt).toContain("addressedTo=self なら自分宛");
    expect(observationGateSystemPrompt).toContain("addressedTo=user または peer なら自分宛ではない");
    expect(observationGateSystemPrompt).toContain("unknownの場合は、本文から自分宛と推測しない");
  });

  it("FR-91: excludes progress reports and plan refinements from engagement", () => {
    expect(observationGateSystemPrompt).toContain("進捗報告");
    expect(observationGateSystemPrompt).toContain("手順の詳細化");
    expect(observationGateSystemPrompt).toContain("新しい外部事実・反証・境界変更");
    expect(observationGateSystemPrompt).toContain("自分宛でない投稿");
  });

  it("FR-91, NFR-21: retains an ignore decision when only its audit reason is omitted", () => {
    expect(normalizeObservationGateDecision({ decision: "ignore" })).toEqual({ decision: "ignore", reason: "具体的な発話動機を見出さないと判断した" });
    expect(normalizeObservationGateDecision({ decision: "engage", reason: "気になる" })).toEqual({ decision: "engage", reason: "気になる" });
    expect(normalizeObservationGateDecision({ decision: "ignore", arbitrary: true })).toEqual({ decision: "ignore", reason: "具体的な発話動機を見出さないと判断した" });
  });

  it("FR-91, NFR-21: passes only bounded ID-free social context to the one-shot model", async () => {
    let received: unknown;
    const gate = new ObservationGate({ load: () => Promise.resolve({ text: "噂の変質まわりを読んでいる", peerName: "aka", self: { character: "好奇心が強い", values: "議論の食い違いを面白がる", communicationStyle: "", boundaries: "" }, mood: { updatedAt: "2026-01-01T00:00:00.000Z", levels: {} }, peerPersonModel: "character: 議論すると面白い相手", concerns: ["出典の変質が気になる"], memories: ["akaとの前の話で実験を参照した"] }) }, { decide: (input) => { received = input; return Promise.resolve({ decision: "engage", reason: "前の議論に接続する" }); } });
    await expect(gate.decide(event, new AbortController().signal)).resolves.toEqual({ decision: "engage", reason: "前の議論に接続する", input: { text: "噂の変質まわりを読んでいる", peerName: "aka", self: { character: "好奇心が強い", values: "議論の食い違いを面白がる", communicationStyle: "", boundaries: "" }, mood: { updatedAt: "2026-01-01T00:00:00.000Z", levels: {} }, peerPersonModel: "character: 議論すると面白い相手", concerns: ["出典の変質が気になる"], memories: ["akaとの前の話で実験を参照した"] }, modelCalls: 1, retrievalCount: 1 });
    expect(received).toEqual(expect.objectContaining({ peerName: "aka", mood: { updatedAt: "2026-01-01T00:00:00.000Z", levels: {} }, self: { character: "好奇心が強い", values: "議論の食い違いを面白がる", communicationStyle: "", boundaries: "" }, peerPersonModel: "character: 議論すると面白い相手" }));
    expect(JSON.stringify(received)).not.toContain("observed-1");
    expect(JSON.stringify(received)).not.toContain("agent:");
  });

  it("FR-91, NFR-21: fails closed when an optional observed-post Gate cannot decide", async () => {
    const gate = new ObservationGate({ load: () => Promise.reject(new Error("database unavailable")) }, { decide: () => Promise.resolve({ decision: "ignore", reason: "unused" }) });
    await expect(gate.decide(event, new AbortController().signal)).resolves.toMatchObject({ decision: "ignore", modelCalls: 0, retrievalCount: 0, failureReason: "database unavailable" });
  });

  it("FR-91, NFR-21: fails closed when the Gate provider rejects or returns schema-invalid output", async () => {
    const input = { text: "案を採用する", peerName: "aka", self: { character: "気まま", values: "気になる差分を追う", communicationStyle: "", boundaries: "" }, mood: { updatedAt: "2026-01-01T00:00:00.000Z", levels: {} }, concerns: [], memories: [] };
    const models: readonly ObservationGateModel[] = [
      { decide: () => Promise.reject(new Error("provider unavailable")) },
      { decide: () => Promise.resolve({ decision: "engage" } as unknown as ObservationGateDecision) }
    ];
    for (const model of models) {
      const gate = new ObservationGate({ load: () => Promise.resolve(input) }, model);
      const result = await gate.decide(event, new AbortController().signal);
      expect(result).toMatchObject({ decision: "ignore", modelCalls: 1, retrievalCount: 1 });
      expect(typeof result.failureReason).toBe("string");
    }
  });
});
