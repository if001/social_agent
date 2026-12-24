import { AgentRuntime } from "../../src/application/agent-runtime.js";
import { AgentCoreInputSchema } from "../../src/domain/contracts.js";
import { agentCoreInputFixture } from "../../src/testing/contract-fixtures.js";
import { InMemoryRuntimePersistence } from "../../src/testing/in-memory-runtime-persistence.js";
import { SequenceIdGenerator } from "../../src/infrastructure/system.js";
import { PeerInitiationGate } from "../../src/application/peer-initiation-gate.js";

describe("Experience Integration Runtime boundary", () => {
  it("AC-017-3: commits the response even when post-commit Integration cannot be enqueued", async () => {
    const persistence = new InMemoryRuntimePersistence((event) => { const input = agentCoreInputFixture(); input.run = { ...input.run, eventId: event.id, agentId: event.agentId }; input.state = { ...input.state, agentId: event.agentId }; return input; });
    const runtime = new AgentRuntime({ destination: "a", defaultOutputDestination: "terminal", queue: { publish: () => Promise.resolve(), subscribe: () => Promise.resolve() }, harness: { run: () => Promise.resolve({ output: { desire: { focus: "返答", intention: "express" }, action: { type: "respond", content: "返答" } }, toolExecutions: [] }) }, persistence, ids: new SequenceIdGenerator(["response"]), now: () => new Date("2026-01-01T00:00:00Z"), experienceIntegration: { enqueue: () => Promise.reject(new Error("queue unavailable")) } });
    await expect(runtime.process({ id: "event-1", agentId: "a", kind: "internal", occurredAt: "2026-01-01T00:00:00Z", payload: { targetKind: "idle", destination: "terminal" } }, new AbortController().signal)).resolves.toEqual({ type: "respond", content: "返答" });
    expect(persistence.events).toHaveLength(1);
    expect(await persistence.pendingOutbox(10)).toHaveLength(1);
  });

  it("D-04: does not persist runtime-only persistentState in Experience Integration input", async () => {
    const persistence = new InMemoryRuntimePersistence((event) => {
      const input = agentCoreInputFixture();
      input.run = { ...input.run, eventId: event.id, agentId: event.agentId };
      input.state = { ...input.state, agentId: event.agentId, concerns: [] };
      const persistentState = { ...input.state, concerns: [{ id: "concern-1", focus: "保持する関心", motiveKinds: ["self-continuity"] as const, status: "active" as const, createdAt: "2026-01-01T00:00:00.000Z" }] };
      return { ...input, persistentState };
    });
    const requests: unknown[] = [];
    const runtime = new AgentRuntime({ destination: "agent-a", defaultOutputDestination: "terminal", queue: { publish: () => Promise.resolve(), subscribe: () => Promise.resolve() }, harness: { run: () => Promise.resolve({ output: { desire: { focus: "返答", intention: "express" }, action: { type: "respond", content: "返答" } }, toolExecutions: [] }) }, persistence, ids: new SequenceIdGenerator(["response"]), now: () => new Date("2026-01-01T00:00:00Z"), experienceIntegration: { enqueue: (request) => { requests.push(request.input); return Promise.resolve(); } } });

    await runtime.process({ id: "event-1", agentId: "agent-a", kind: "internal", occurredAt: "2026-01-01T00:00:00Z", payload: { targetKind: "idle", destination: "terminal" } }, new AbortController().signal);

    expect(requests).toHaveLength(1);
    expect(AgentCoreInputSchema.parse(requests[0])).toMatchObject({ state: { concerns: [] } });
  });

  it("FR-9: strips the runtime-only attention candidate pool after the idle subject reload", async () => {
    let harnessInput: unknown;
    const persistence = new InMemoryRuntimePersistence((event) => {
      const input = agentCoreInputFixture();
      input.run = { ...input.run, eventId: event.id, agentId: event.agentId };
      input.state = { ...input.state, agentId: event.agentId, concerns: [] };
      return { ...input, persistentState: input.state, attentionCandidatePool: [{ source: "prediction" as const, kind: "prediction" as const, targetKind: "future" as const, targetLabel: "前回の予測", label: "前回の予測との差", reason: "予測", score: 0.55 }], subjectAliases: [{ subjectId: "user-main", label: "ユーザー" }] };
    });
    const runtime = new AgentRuntime({ destination: "agent-a", defaultOutputDestination: "terminal", queue: { publish: () => Promise.resolve(), subscribe: () => Promise.resolve() }, harness: { run: (input) => { harnessInput = input; return Promise.resolve({ output: { desire: { focus: "返答", intention: "express" }, action: { type: "respond", content: "返答" } }, toolExecutions: [] }); } }, persistence, ids: new SequenceIdGenerator(["response"]), now: () => new Date("2026-01-01T00:00:00Z") });

    await runtime.process({ id: "idle-pool-event", agentId: "agent-a", kind: "internal", occurredAt: "2026-01-01T00:00:00Z", payload: { targetKind: "idle", destination: "terminal" } }, new AbortController().signal);

    expect(harnessInput).toBeDefined();
    expect(harnessInput).not.toHaveProperty("attentionCandidatePool");
    expect(harnessInput).not.toHaveProperty("subjectAliases");
  });

  it("FR-9: reload for idle peer initiation carries the candidate conversation into the working-set context", async () => {
    const persistence = new InMemoryRuntimePersistence((event) => {
      const input = agentCoreInputFixture();
      input.run = { ...input.run, eventId: event.id, agentId: event.agentId };
      input.state = { ...input.state, agentId: event.agentId, concerns: [] };
      return input;
    });
    const gate = new PeerInitiationGate({ decide: () => Promise.resolve({ decision: "initiate" as const, peerName: "シロ", reason: "話したい" }) });
    const runtime = new AgentRuntime({
      destination: "agent-a", defaultOutputDestination: "terminal",
      queue: { publish: () => Promise.resolve(), subscribe: () => Promise.resolve() },
      harness: { run: () => Promise.resolve({ output: { desire: { focus: "返答", intention: "express" }, action: { type: "respond", content: "返答" } }, toolExecutions: [] }) },
      persistence, ids: new SequenceIdGenerator(["response"]), now: () => new Date("2026-01-01T00:00:00Z"),
      peerInitiationGate: gate, peers: [{ agentId: "shiro", displayName: "シロ", discordUserId: "shiro-discord", channelId: "channel" }]
    });
    await runtime.process({ id: "idle-init-event", agentId: "agent-a", kind: "internal", occurredAt: "2026-01-01T00:00:00Z", payload: { targetKind: "idle", destination: "terminal" } }, new AbortController().signal);
    expect(persistence.loadInputContexts.at(-1)?.context).toEqual({ conversation: { status: "candidate", counterpart: "シロ" } });
  });

  it("FR-95: does not pass a Focus Concern outcome to post-commit Integration", async () => {
    const persistence = new InMemoryRuntimePersistence((event) => {
      const input = agentCoreInputFixture();
      input.run = { ...input.run, eventId: event.id, agentId: event.agentId };
      input.state = { ...input.state, agentId: event.agentId, concerns: [] };
      return { ...input, persistentState: { ...input.state, concerns: [{ id: "concern-focus", focus: "展示の記録方法", motiveKinds: ["verification"] as const, status: "active" }] } };
    });
    const requests: unknown[] = [];
    const runtime = new AgentRuntime({ destination: "agent-a", defaultOutputDestination: "terminal", queue: { publish: () => Promise.resolve(), subscribe: () => Promise.resolve() }, harness: { run: () => Promise.resolve({ output: { desire: { focus: "展示の記録方法", intention: "verify" }, action: { type: "respond", content: "返答" } }, toolExecutions: [] }) }, persistence, ids: new SequenceIdGenerator(["response"]), now: () => new Date("2026-01-01T00:00:00Z"), experienceIntegration: { enqueue: (request) => { requests.push(request); return Promise.resolve(); } } });

    await runtime.process({ id: "event-1", agentId: "agent-a", kind: "internal", occurredAt: "2026-01-01T00:00:00Z", payload: { targetKind: "idle", destination: "terminal" } }, new AbortController().signal);

    expect(requests).toHaveLength(1);
    expect(requests[0]).not.toHaveProperty("focusConcern");
  });
});
