import { AgentRuntime, OutboxDispatcher } from "../../src/application/agent-runtime.js";
import { ConversationGoalComposer } from "../../src/application/conversation-goal.js";
import { RuntimeEventPublisher } from "../../src/application/runtime-event-publisher.js";
import { ScriptedAgentHarness } from "../../src/application/scripted-agent-harness.js";
import { FixedClock, SequenceIdGenerator } from "../../src/infrastructure/system.js";
import { AddressedFileQueue } from "../../src/infrastructure/queue/addressed-file-queue.js";
import { TerminalAdapter } from "../../src/infrastructure/ui/terminal-adapter.js";
import { InMemoryRuntimePersistence } from "../../src/testing/in-memory-runtime-persistence.js";
import { agentCoreInputFixture } from "../../src/testing/contract-fixtures.js";
import { ResourceScope, temporaryDirectory } from "../../src/testing/resource-scope.js";
import { messageFixture } from "../../src/testing/contract-fixtures.js";
import { createStdoutLogger } from "../../src/observability/logger.js";

const eventually = async (assertion: () => void): Promise<void> => { for (let attempt = 0; attempt < 200; attempt += 1) { try { assertion(); return; } catch (error) { if (attempt === 199) throw error; await new Promise((resolve) => setTimeout(resolve, 10)); } } };
const conversationGoalComposer = () => new ConversationGoalComposer({ load: () => Promise.resolve({ text: "投稿", peerName: "user", self: { disposition: "気まま", story: "寄り道する" }, mood: { updatedAt: "2026-01-01T00:00:00.000Z", levels: {} }, concerns: [], memories: [] }) }, { compose: () => Promise.resolve({ goal: "投稿の意味を確かめる", mode: "inquiry" as const }) });

describe("ST-01 Terminal round trip", () => {
  it("FR-17, FR-39: routes time and memory review through the normal autonomous decision", async () => {
    const clock = new FixedClock(new Date("2026-01-02T03:04:05Z"));
    const persistence = new InMemoryRuntimePersistence((event) => {
      const input = agentCoreInputFixture();
      input.run = { ...input.run, eventId: event.id, agentId: event.agentId };
      input.observation = { ...input.observation, eventId: event.id, content: event.payload };
      return input;
    });
    let harnessCalls = 0;
    const runtime = new AgentRuntime({
      destination: "agent-a",
      defaultOutputDestination: "terminal",
      queue: { publish: () => Promise.resolve(), subscribe: () => Promise.resolve() },
      harness: { run: () => { harnessCalls += 1; return Promise.resolve({ output: { desire: { focus: "状態", intention: "verify" }, action: { type: "respond", content: "今は別の手掛かりが増えるまで保留する" } }, toolExecutions: [] }); } },
      persistence,
      ids: new SequenceIdGenerator(["autonomous-notification"]),
      now: () => clock.now()
    });
    const action = await runtime.process({ id: "state-review-event", agentId: "agent-a", kind: "internal", occurredAt: clock.now().toISOString(), payload: { targetKind: "state-review", schedulerGenerated: true, reason: "Review persistent state", destination: "terminal" } }, new AbortController().signal);
    expect(action).toEqual({ type: "respond", content: "今は別の手掛かりが増えるまで保留する" });
    expect(harnessCalls).toBe(1);
    expect(persistence.events).toHaveLength(1);
  });

  it("FR-19, FR-21: does not mark an autonomous Event successful without a destination", async () => {
    const persistence = new InMemoryRuntimePersistence(() => agentCoreInputFixture());
    const runtime = new AgentRuntime({ destination: "agent-a", defaultOutputDestination: "", queue: { publish: () => Promise.resolve(), subscribe: () => Promise.resolve() }, harness: new ScriptedAgentHarness([]), persistence, ids: new SequenceIdGenerator([]), now: () => new Date("2026-01-01T00:00:00Z") });
    await expect(runtime.process({ id: "autonomous-event", agentId: "agent-a", kind: "internal", occurredAt: "2026-01-01T00:00:00Z", payload: { targetKind: "idle" } }, new AbortController().signal)).rejects.toMatchObject({ code: "VALIDATION" });
    expect(persistence.events).toHaveLength(0);
  });

  it("FR-1, FR-2, FR-17, NFR-9: continues a conversation, commits once, dispatches outbox, and drains", async () => {
    const scope = new ResourceScope(); const root = await temporaryDirectory(scope); const clock = new FixedClock(new Date("2026-01-01T00:00:00Z"));
    const queue = new AddressedFileQueue(root, { now: () => clock.now() });
    const terminal = new TerminalAdapter(queue, clock, new SequenceIdGenerator(["input-1", "input-2"]));
    const persistence = new InMemoryRuntimePersistence((event) => { const input = agentCoreInputFixture(); input.run.eventId = event.id; input.run.agentId = event.agentId; input.observation.eventId = event.id; return input; });
    const harness = new ScriptedAgentHarness([
      { desire: { focus: "this event", intention: "express" }, action: { type: "respond", content: "First" } },
      { desire: { focus: "this event", intention: "express" }, action: { type: "respond", content: "Second" } }
    ]);
    const logLines: string[] = []; const logger = createStdoutLogger({ botId: "agent-a" }, (line) => { logLines.push(line); }, () => clock.now());
    const runtime = new AgentRuntime({ destination: "agent-a", defaultOutputDestination: "terminal", queue, harness, persistence, conversationGoalComposer: conversationGoalComposer(), ids: new SequenceIdGenerator(["event-1", "output-1", "event-2", "output-2"]), logger, now: () => clock.now() });
    const controller = new AbortController(); const responses: string[] = [];
    const running = runtime.start(controller.signal); const receiving = terminal.receive((message) => { responses.push(message.text); return Promise.resolve(); }, controller.signal);
    const dispatcher = new OutboxDispatcher(persistence, queue, logger);
    await terminal.send("agent-a", "hello"); await eventually(() => { expect(persistence.events).toHaveLength(1); }); await dispatcher.dispatch(); await eventually(() => { expect(responses).toEqual(["First"]); });
    await queue.publish(messageFixture({ id: "input-1", destination: "agent-a", replyTo: "terminal", sentAt: "2026-01-01T00:00:00.000Z", availableAt: "2026-01-01T00:00:00.000Z", expiresAt: "2026-01-02T00:00:00.000Z", payload: { type: "user-message", text: "hello" } }));
    await new Promise((resolve) => setTimeout(resolve, 50)); expect(persistence.events).toHaveLength(1);
    await terminal.send("agent-a", "again"); await eventually(() => { expect(persistence.events).toHaveLength(2); }); await dispatcher.dispatch(); await eventually(() => { expect(responses).toEqual(["First", "Second"]); });
    expect(persistence.updates[0]?.changes).toEqual([]);
    const steps = logLines.map((line) => (JSON.parse(line) as { step: string }).step); expect(steps).toEqual(expect.arrayContaining(["message.received", "event.created", "context.loading", "context.loaded", "agent_core.started", "agent_core.completed", "event.committed", "outbox.delivery_started", "outbox.delivery_completed"]));
    controller.abort(); await Promise.all([running, receiving]); await runtime.drain(); await scope.close();
  });

  it("NFR-9: does not publish or mark an outbox record when publish fails", async () => {
    const lines: string[] = []; const logger = createStdoutLogger({}, (line) => { lines.push(line); });
    const persistence = new InMemoryRuntimePersistence(() => agentCoreInputFixture());
    const message = { id: "out", destination: "terminal", source: "agent-a", sentAt: "2026-01-01T00:00:00Z", availableAt: "2026-01-01T00:00:00Z", expiresAt: "2026-01-02T00:00:00Z", attempt: 0, hop: 0, payload: {} };
    await persistence.commit(message, { id: "e", agentId: "agent-a", kind: "internal", occurredAt: "2026-01-01T00:00:00Z", payload: {} }, agentCoreInputFixture(), { output: { desire: { focus: "tool work", intention: "avoid" }, action: { type: "no-external-action", reason: "test" } }, toolExecutions: [] }, { state: agentCoreInputFixture().state, changes: [], concernActivities: [] }, [message]);
    const queue = { publish: () => Promise.reject(new Error("down")), subscribe: () => Promise.resolve() };
    await expect(new OutboxDispatcher(persistence, queue, logger).dispatch()).rejects.toThrow("down");
    expect(await persistence.pendingOutbox(10)).toHaveLength(1);
    expect(lines.map((line) => JSON.parse(line) as { step: string; operation?: string })).toEqual(expect.arrayContaining([expect.objectContaining({ step: "outbox.queue_publish_failed", operation: "queue-publish" })]));
  });

  it("NFR-7, NFR-9: identifies the failing outbox I/O stage in structured logs", async () => {
    const lines: string[] = [];
    const logger = createStdoutLogger({}, (line) => { lines.push(line); });
    const persistence = new InMemoryRuntimePersistence(() => agentCoreInputFixture());
    const readTimeout = Object.assign(new Error("read ETIMEDOUT"), { code: "ETIMEDOUT" });
    persistence.pendingOutbox = () => Promise.reject(readTimeout);
    const queue = { publish: () => Promise.resolve(), subscribe: () => Promise.resolve() };

    await expect(new OutboxDispatcher(persistence, queue, logger).dispatch()).rejects.toBe(readTimeout);

    expect(JSON.parse(lines[0] ?? "{}")).toMatchObject({ step: "outbox.pending_load_failed", operation: "database-select", errorCode: "ETIMEDOUT", errorMessage: "read ETIMEDOUT" });
  });

  it("NFR-7, NFR-9: identifies a database update failure after queue publication", async () => {
    const lines: string[] = []; const logger = createStdoutLogger({}, (line) => { lines.push(line); });
    const persistence = new InMemoryRuntimePersistence(() => agentCoreInputFixture());
    const message = { id: "out", destination: "terminal", source: "agent-a", sentAt: "2026-01-01T00:00:00Z", availableAt: "2026-01-01T00:00:00Z", expiresAt: "2026-01-02T00:00:00Z", attempt: 0, hop: 0, payload: {} };
    await persistence.commit(message, { id: "e", agentId: "agent-a", kind: "internal", occurredAt: "2026-01-01T00:00:00Z", payload: {} }, agentCoreInputFixture(), { output: { desire: { focus: "finish", intention: "avoid" }, action: { type: "no-external-action", reason: "test" } }, toolExecutions: [] }, { state: agentCoreInputFixture().state, changes: [], concernActivities: [] }, [message]);
    const updateTimeout = Object.assign(new Error("read ETIMEDOUT"), { code: "ETIMEDOUT" });
    persistence.markOutboxSent = () => Promise.reject(updateTimeout);
    const queue = { publish: () => Promise.resolve(), subscribe: () => Promise.resolve() };

    await expect(new OutboxDispatcher(persistence, queue, logger).dispatch()).rejects.toBe(updateTimeout);

    expect(lines.map((line) => JSON.parse(line) as { step: string; operation?: string })).toEqual(expect.arrayContaining([expect.objectContaining({ step: "outbox.sent_mark_failed", operation: "database-update", errorCode: "ETIMEDOUT" })]));
  });

  it("FR-1: accepts External, Time and System Events through the production queue contract", async () => {
    const scope = new ResourceScope(); const root = await temporaryDirectory(scope); const clock = new FixedClock(new Date("2026-01-01T00:00:00Z")); const queue = new AddressedFileQueue(root, { now: () => clock.now() });
    const persistence = new InMemoryRuntimePersistence((event) => { const input = agentCoreInputFixture(); input.run.eventId = event.id; input.run.agentId = event.agentId; input.observation.eventId = event.id; return input; });
    const noAction = { desire: { focus: "this event", intention: "avoid" as const }, action: { type: "no-external-action" as const, reason: "Observed" } };
    const runtime = new AgentRuntime({ destination: "agent-a", defaultOutputDestination: "terminal", queue, harness: new ScriptedAgentHarness([noAction, noAction, noAction]), persistence, ids: new SequenceIdGenerator(["external-domain-event", "time-domain-event", "system-domain-event"]), now: () => clock.now() });
    const publisher = new RuntimeEventPublisher(queue, clock, new SequenceIdGenerator(["external-message", "time-message", "system-message"])); const controller = new AbortController(); const running = runtime.start(controller.signal);
    await publisher.publishExternal("agent-a", { text: "A build completed", sourceId: "ci", facts: ["status=success"], resultOfActionId: "prior-run", correlationId: "conversation" });
    await publisher.publishTime("agent-a", "Daily review", new Date("2026-01-01T01:00:00Z"));
    await publisher.publishSystem("agent-a", "Permissions changed", { capability: "web_list" });
    await eventually(() => { expect(persistence.events).toHaveLength(3); });
    const eventsByKind = new Map(persistence.events.map((event) => [event.kind, event]));
    expect([...eventsByKind.keys()].sort()).toEqual(["external", "system", "time"]);
    expect(eventsByKind.get("external")?.payload.facts).toEqual(["status=success"]);
    expect(eventsByKind.get("external")).toMatchObject({ causationId: "prior-run", correlationId: "conversation" });
    expect(eventsByKind.get("time")?.occurredAt).toBe("2026-01-01T01:00:00.000Z");
    controller.abort(); await running; await runtime.drain(); await scope.close();
  });
});

describe("autonomous response outbox", () => {
  it("NFR-8: skips a committed internal Event before rerunning Agent Core or Tools", async () => {
    const persistence = new InMemoryRuntimePersistence(() => agentCoreInputFixture());
    let harnessCalls = 0;
    const runtime = new AgentRuntime({ destination: "agent-a", defaultOutputDestination: "terminal", queue: { publish: () => Promise.resolve(), subscribe: () => Promise.resolve() }, persistence, ids: new SequenceIdGenerator([]), now: () => new Date("2026-01-01T00:00:00Z"), harness: { run: () => { harnessCalls += 1; return Promise.resolve({ output: { desire: { focus: "結果", intention: "verify" }, action: { type: "no-external-action" as const, reason: "配送不要" } }, toolExecutions: [] }); } } });
    const event = { id: "prediction:g3-result", agentId: "agent-a", kind: "internal" as const, occurredAt: "2026-01-01T00:00:00Z", payload: { targetKind: "prediction-g3-result" } };
    await runtime.process(event, new AbortController().signal);
    await expect(runtime.process(event, new AbortController().signal)).resolves.toEqual({ type: "no-external-action", reason: "Internal Event was already committed" });
    expect(harnessCalls).toBe(1);
  });

  it("FR-20, FR-21: commits an autonomous decision not to speak without requiring a Tool", async () => {
    const persistence = new InMemoryRuntimePersistence(() => agentCoreInputFixture());
    const queue = { publish: () => Promise.resolve(), subscribe: () => Promise.resolve() };
    const action = { desire: { focus: "今", intention: "rest" as const }, action: { type: "no-external-action" as const, reason: "夜間で緊急性がない" } };
    const runtime = new AgentRuntime({ destination: "agent-a", defaultOutputDestination: "terminal", queue, persistence, ids: new SequenceIdGenerator([]), now: () => new Date("2026-01-01T00:00:00Z"), harness: new ScriptedAgentHarness([action]) });
    await expect(runtime.process({ id: "quiet-event", agentId: "agent-a", kind: "internal", occurredAt: "2026-01-01T00:00:00Z", payload: { targetKind: "idle" } }, new AbortController().signal)).resolves.toEqual(action.action);
    expect(persistence.events).toHaveLength(1);
    expect(await persistence.pendingOutbox(10)).toHaveLength(0);
  });

  it("FR-17, NFR-9: retains an autonomous response across delivery failure with its routing context", async () => {
    const input = agentCoreInputFixture();
    const persistence = new InMemoryRuntimePersistence(() => input);
    const queue = { publish: () => Promise.resolve(), subscribe: () => Promise.resolve() };
    const runtime = new AgentRuntime({ destination: "agent-a", defaultOutputDestination: "terminal", queue, persistence, ids: new SequenceIdGenerator(["autonomous-output"]), now: () => new Date("2026-01-01T00:00:00Z"), harness: new ScriptedAgentHarness([{ desire: { focus: "発見", intention: "express" }, action: { type: "respond", content: "発見を共有する" } }]) });
    await runtime.process({ id: "autonomous-event", agentId: "agent-a", kind: "internal", occurredAt: "2026-01-01T00:00:00Z", payload: { targetKind: "autonomy-review", destination: "discord", replyContext: { channelId: "channel" } } }, new AbortController().signal);
    const pending = await persistence.pendingOutbox(10);
    expect(pending).toHaveLength(1);
    expect(pending[0]?.envelope).toMatchObject({ id: "autonomous-output", destination: "discord", correlationId: "autonomous-event", causationId: input.run.runId, payload: { autonomous: true, replyContext: { channelId: "channel" } } });
    await expect(new OutboxDispatcher(persistence, { ...queue, publish: () => Promise.reject(new Error("offline")) }).dispatch()).rejects.toThrow("offline");
    expect(await persistence.pendingOutbox(10)).toHaveLength(1);
    expect(await new OutboxDispatcher(persistence, queue).dispatch()).toBe(1);
    expect(await new OutboxDispatcher(persistence, queue).dispatch()).toBe(0);
  });

  it("delivers a scheduled task response to the configured Discord channel when the task has no reply context", async () => {
    const input = agentCoreInputFixture();
    const persistence = new InMemoryRuntimePersistence(() => input);
    const queue = { publish: () => Promise.resolve(), subscribe: () => Promise.resolve() };
    const runtime = new AgentRuntime({
      destination: "agent-a", defaultOutputDestination: "discord:agent-a", ownerDiscordUserId: "owner", defaultOutputChannelId: "channel",
      queue, persistence, ids: new SequenceIdGenerator(["scheduled-task-output"]), now: () => new Date("2026-01-01T00:00:00Z"),
      harness: new ScriptedAgentHarness([{ desire: { focus: "報告", intention: "express" }, action: { type: "respond", recipient: "user", content: "報告です" } }])
    });

    await runtime.process({ id: "scheduled-task-event", agentId: "agent-a", kind: "system", occurredAt: "2026-01-01T00:00:00Z", payload: { targetKind: "scheduled-task", instruction: "報告する" } }, new AbortController().signal);

    const [pending] = await persistence.pendingOutbox(10);
    expect(pending?.envelope).toMatchObject({
      destination: "discord:agent-a",
      payload: { text: "報告です", user: { discordUserId: "owner" }, replyContext: { channelId: "channel" } }
    });
  });

  it.each([
    ["autonomy-review", "internal"],
    ["scheduled-task", "system"]
  ] as const)("FR-17: delivers a refusal-shaped response for %s", async (targetKind, kind) => {
    const input = agentCoreInputFixture();
    const persistence = new InMemoryRuntimePersistence(() => input);
    const queue = { publish: () => Promise.resolve(), subscribe: () => Promise.resolve() };
    const refusal = { desire: { focus: "依頼", intention: "avoid" as const }, action: { type: "respond" as const, content: "今回は引き受けられません。" } };
    const runtime = new AgentRuntime({ destination: "agent-a", defaultOutputDestination: "terminal", queue, persistence, ids: new SequenceIdGenerator([`${targetKind}-output`]), now: () => new Date("2026-01-01T00:00:00Z"), harness: new ScriptedAgentHarness([refusal]) });
    await runtime.process({ id: `${targetKind}-event`, agentId: "agent-a", kind, occurredAt: "2026-01-01T00:00:00Z", payload: { targetKind, destination: "terminal" } }, new AbortController().signal);
    const [pending] = await persistence.pendingOutbox(10);
    expect(pending?.envelope.payload).toMatchObject({ text: "今回は引き受けられません。", action: { type: "respond" } });
  });
});
