import { describe, expect, it } from "vitest";

import { AgentRuntime } from "../../src/application/agent-runtime.js";
import { PredictionLoop } from "../../src/application/prediction-loop.js";
import { ScriptedAgentHarness } from "../../src/application/scripted-agent-harness.js";
import { SequenceIdGenerator } from "../../src/infrastructure/system.js";
import { InMemoryRuntimePersistence } from "../../src/testing/in-memory-runtime-persistence.js";
import { agentCoreInputFixture } from "../../src/testing/contract-fixtures.js";
import type { PredictionModel, PredictionRecord, PredictionRepository } from "../../src/application/prediction.js";
import type { AgentCoreInput, DomainEvent, PredictionOutput } from "../../src/domain/contracts.js";

const output: PredictionOutput = {
  predictions: {
    g1: { candidates: [{ feature: "語彙", content: "次は技術の話を聞く", expectation: "medium", contextSummary: "技術の話題", rationale: "直前の話題" }] },
    g2: { candidates: [{ speechAct: "質問", content: "技術について質問する", expectation: "medium", contextSummary: "技術の話題", rationale: "関心が続く" }] }
  },
  predictionEvaluations: [{ group: "g2", match: "primary", surprise: "none", interpretation: "話題を続けたい" }]
};

const event = { id: "event-1", agentId: "a", kind: "message-received", occurredAt: "2026-10-31T00:00:00+00:00", payload: { addressing: "direct", subjectId: "user-main" }, correlationId: "c" } as unknown as DomainEvent;
const input = { run: { runId: "run-1" }, observation: { summary: "技術の話をした", facts: [] }, recentExperiences: [] } as unknown as AgentCoreInput;

const repository = (latest?: PredictionRecord) => {
  const saved: PredictionRecord[] = [];
  const subjects: (string | undefined)[] = [];
  const repo: PredictionRepository = {
    save: (record) => { saved.push(record); return Promise.resolve(); },
    latest: (_agentId, subjectId) => { subjects.push(subjectId); return Promise.resolve(latest); },
    context: () => Promise.resolve(undefined)
  };
  return { repo, saved, subjects };
};

const model = (value: PredictionOutput): PredictionModel => ({ predict: () => Promise.resolve(value) });

describe("FR-48, FR-49, FR-63, FR-64, NFR-16, AC-11, AC-18: G1/G2 prediction loop", () => {
  it("FR-48, FR-49: saves one prediction after a user response and filters evaluations to the previous record", async () => {
    const previous: PredictionRecord = { id: "previous", agentId: "a", sourceEventId: "old", sourceRunId: "old-run", output: { ...output, predictionEvaluations: [] }, createdAt: "2026-10-30T00:00:00+00:00" };
    const { repo, saved, subjects } = repository(previous);
    const loop = new PredictionLoop({ repository: repo, model: model(output), ids: { next: () => "new-prediction" }, now: () => new Date("2026-10-31T01:00:00+00:00"), limits: { deadlineMs: 1_000, maxAttempts: 1 } });
    await loop.afterResponse({ event, input }, new AbortController().signal);
    expect(saved).toHaveLength(1);
    expect(subjects).toEqual(["user-main"]);
    expect(saved[0]?.output.predictionEvaluations).toEqual(output.predictionEvaluations);
  });

  it("FR-64: exposes only prediction entry points and no old post-processing stage", () => {
    expect(Object.getOwnPropertyNames(PredictionLoop.prototype).sort()).toEqual(["afterResponse", "beforeResponse", "constructor"]);
  });

  it("FR-64: stores only prediction records and emits no Memory candidates", async () => {
    const { repo, saved } = repository();
    const loop = new PredictionLoop({ repository: repo, model: model(output), ids: { next: () => "new-prediction" }, now: () => new Date("2026-10-31T01:00:00+00:00"), limits: { deadlineMs: 1_000, maxAttempts: 1 } });
    await loop.afterResponse({ event, input }, new AbortController().signal);
    expect(saved).toHaveLength(1);
    expect(Object.keys(saved[0]?.output ?? {}).sort()).toEqual(["predictionEvaluations", "predictions"]);
  });

  it("FR-48: passes only the previous prediction source Action to G1/G2", async () => {
    const previous: PredictionRecord = {
      id: "previous", agentId: "a", sourceEventId: "old", sourceRunId: "old-run",
      output, sourceAction: { type: "respond", content: "前回の返答" }, createdAt: "2026-10-30T00:00:00+00:00"
    };
    const { repo } = repository(previous);
    let received: Parameters<PredictionModel["predict"]>[0] | undefined;
    const loop = new PredictionLoop({ repository: repo, model: { predict: (value) => { received = value; return Promise.resolve(output); } }, ids: { next: () => "new-prediction" }, now: () => new Date("2026-10-31T01:00:00+00:00"), limits: { deadlineMs: 1_000, maxAttempts: 1 } });
    await loop.afterResponse({ event, input }, new AbortController().signal);
    expect(received?.previousAction).toEqual({ type: "respond", content: "前回の返答" });
  });

  it("FR-33, FR-51: passes the Runtime-selected active Concern to G3 without exposing a Concern Tool", async () => {
    const { repo } = repository();
    const enqueued: unknown[] = [];
    const inputWithConcern = {
      ...input,
      state: { concerns: [{ id: "concern-1", focus: "展示記録の変質", motiveKinds: ["curiosity"], status: "active" }] }
    } as unknown as AgentCoreInput;
    const loop = new PredictionLoop({ repository: repo, model: model({ ...output, investigation: { reason: "意図の不確かさを確かめる" } }), ids: { next: () => "new-prediction" }, now: () => new Date("2026-10-31T01:00:00+00:00"), g3Sink: { enqueue: (value) => { enqueued.push(value); return Promise.resolve(); } }, limits: { deadlineMs: 1_000, maxAttempts: 1 } });
    await loop.afterResponse({ event, input: inputWithConcern }, new AbortController().signal);
    expect(enqueued).toEqual([expect.objectContaining({ currentConcern: "関心: 展示記録の変質\n動機: 知りたい" })]);
  });

  it("FR-52: continues G1/G2 after a G3 result without re-enqueuing G3", async () => {
    const g3Event = { ...event, kind: "internal", payload: { targetKind: "prediction-g3-result", subjectId: "user-main" } } as unknown as DomainEvent;
    const { repo, saved } = repository();
    let g3Calls = 0;
    const loop = new PredictionLoop({ repository: repo, model: model({ ...output, investigation: { reason: "still uncertain" } }), ids: { next: () => "new-prediction" }, now: () => new Date("2026-10-31T01:00:00+00:00"), g3Sink: { enqueue: () => { g3Calls += 1; return Promise.resolve(); } }, limits: { deadlineMs: 1_000, maxAttempts: 1 } });
    await loop.afterResponse({ event: g3Event, input }, new AbortController().signal);
    expect(saved).toHaveLength(1);
    expect(g3Calls).toBe(0);
  });

  it("FR-48: prepares a prediction before response and reuses it after commit", async () => {
    const { repo, saved } = repository();
    let calls = 0;
    const loop = new PredictionLoop({ repository: repo, model: { predict: () => { calls += 1; return Promise.resolve(output); } }, ids: { next: () => "new-prediction" }, now: () => new Date("2026-10-31T01:00:00+00:00"), limits: { deadlineMs: 1_000, maxAttempts: 1 } });
    const prepared = await loop.beforeResponse({ event, input }, new AbortController().signal);
    expect(prepared?.prediction).toEqual(output);
    await loop.afterResponse({ event, input }, new AbortController().signal);
    expect(calls).toBe(1);
    expect(saved).toHaveLength(1);
  });

  it("FR-51: runs G3 synchronously before response when investigation is present", async () => {
    const { repo } = repository();
    const investigations: unknown[] = [];
    const loop = new PredictionLoop({ repository: repo, model: model({ ...output, investigation: { reason: "intent uncertainty" } }), ids: { next: () => "new-prediction" }, now: () => new Date("2026-10-31T01:00:00+00:00"), g3: { investigate: (value) => { investigations.push(value); return Promise.resolve({ findings: ["found"], hypotheses: ["h"], evaluations: [] }); } }, limits: { deadlineMs: 1_000, maxAttempts: 1 } });
    const prepared = await loop.beforeResponse({ event, input }, new AbortController().signal);
    expect(investigations).toHaveLength(1);
    expect(prepared?.g3?.findings).toEqual(["found"]);
  });

  it("FR-63, AC-11: skips non-user events and does not throw when the model fails", async () => {
    const { repo, saved } = repository();
    const loop = new PredictionLoop({ repository: repo, model: { predict: () => Promise.reject(new Error("provider")) }, ids: { next: () => "new" }, now: () => new Date(), limits: { deadlineMs: 1_000, maxAttempts: 1 } });
    await expect(loop.afterResponse({ event: { ...event, kind: "internal" }, input }, new AbortController().signal)).resolves.toBeUndefined();
    expect(saved).toHaveLength(0);
    await expect(loop.afterResponse({ event, input }, new AbortController().signal)).resolves.toBeUndefined();
    expect(saved).toHaveLength(0);
  });

  it("FR-48, AC-11: runs the prediction service after a committed response and does not roll it back on failure", async () => {
    const persistence = new InMemoryRuntimePersistence((event) => { const value = agentCoreInputFixture(); value.run = { ...value.run, eventId: event.id, agentId: event.agentId }; value.observation = { ...value.observation, eventId: event.id, content: event.payload }; return value; });
    let calls = 0;
    const runtime = new AgentRuntime({ destination: "agent-a", defaultOutputDestination: "terminal", queue: { publish: () => Promise.resolve(), subscribe: () => Promise.resolve() }, harness: new ScriptedAgentHarness([{ desire: { focus: "応答", intention: "express" }, action: { type: "respond", content: "了解しました" } }]), persistence, ids: new SequenceIdGenerator(["prediction-event", "prediction-output"]), now: () => new Date("2026-10-31T00:00:00Z"), prediction: { afterResponse: () => { calls += 1; return Promise.reject(new Error("prediction unavailable")); } } });
    const action = await runtime.process({ id: "prediction-event", agentId: "agent-a", kind: "internal", occurredAt: "2026-10-31T00:00:00Z", payload: { targetKind: "state-review", reason: "test", destination: "terminal" } }, new AbortController().signal);
    expect(action).toEqual({ type: "respond", content: "了解しました" });
    expect(calls).toBe(1);
    expect(persistence.events).toHaveLength(1);
  });

  it("FR-63, NFR-16: enforces the prediction deadline even if the provider ignores the signal", async () => {
    const { repo, saved } = repository();
    const loop = new PredictionLoop({ repository: repo, model: { predict: () => new Promise<PredictionOutput>(() => undefined) }, ids: { next: () => "new" }, now: () => new Date(), limits: { deadlineMs: 10, maxAttempts: 1 } });
    await expect(loop.afterResponse({ event, input }, new AbortController().signal)).resolves.toBeUndefined();
    expect(saved).toHaveLength(0);
  });

  it("FR-63, NFR-16: retries within the configured call budget", async () => {
    const { repo, saved } = repository();
    let calls = 0;
    const loop = new PredictionLoop({ repository: repo, model: { predict: () => { calls += 1; return calls === 1 ? Promise.reject(new Error("temporary")) : Promise.resolve(output); } }, ids: { next: () => "new" }, now: () => new Date(), limits: { deadlineMs: 1_000, maxAttempts: 2 } });
    await loop.afterResponse({ event, input }, new AbortController().signal);
    expect(calls).toBe(2);
    expect(saved).toHaveLength(1);
  });
});
