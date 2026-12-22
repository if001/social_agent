import { describe, expect, it } from "vitest";

import { AgentRuntime } from "../../src/application/agent-runtime.js";
import { IdleConversationGate } from "../../src/application/idle-conversation-gate.js";
import { ScriptedAgentHarness } from "../../src/application/scripted-agent-harness.js";
import { SequenceIdGenerator } from "../../src/infrastructure/system.js";
import { InMemoryRuntimePersistence } from "../../src/testing/in-memory-runtime-persistence.js";
import { agentCoreInputFixture } from "../../src/testing/contract-fixtures.js";
import type { AgentCoreInput } from "../../src/domain/contracts.js";

describe("idle conversation resume", () => {
  it("AC-32, FR-126: routes an idle resume to the saved conversation and replies to the last inbound", async () => {
    const loadedSubjects: (string | undefined)[] = [];
    const seenInputs: AgentCoreInput[] = [];
    const persistence = new InMemoryRuntimePersistence((event) => { loadedSubjects.push(typeof event.payload.subjectId === "string" ? event.payload.subjectId : undefined); const input = agentCoreInputFixture(); input.run = { ...input.run, eventId: event.id, agentId: event.agentId }; input.observation = { ...input.observation, eventId: event.id, content: event.payload }; input.runtimeConstraints = [typeof event.payload.subjectId === "string" ? event.payload.subjectId : "none"]; return input; });
    Object.assign(persistence, { resumableConversations: () => Promise.resolve([{ peerName: "aka", lastMessage: { sender: "counterpart" as const, content: "それ、どうなった？" }, lastActivityAt: "2026-01-01T00:00:00Z", remainingTurns: 14, burstRemaining: 4, replyTo: "inbound-1", peerAgentId: "aka", conversationId: "conv-1" }]), activePeerAgentIds: () => Promise.resolve([]) });
    const gate = new IdleConversationGate({ decide: () => Promise.resolve({ decision: "resume" as const, candidateIndex: 1, reason: "未解決の問いがある" }) }, undefined, persistence as unknown as import("../../src/application/idle-conversation-gate.js").GateConversationReader);
    const runtime = new AgentRuntime({ destination: "agent-a", defaultOutputDestination: "discord", queue: { publish: () => Promise.resolve(), subscribe: () => Promise.resolve() }, persistence, harness: new ScriptedAgentHarness([(input) => { seenInputs.push(input); return { desire: { focus: "続き", intention: "connect" }, action: { type: "respond", content: "それで、どうなった？" } }; }]), ids: new SequenceIdGenerator(["out"]), now: () => new Date("2026-01-01T00:00:00Z"), idleConversationGate: gate, peers: [{ agentId: "aka", displayName: "aka", discordUserId: "discord-aka", channelId: "channel" }] });
    await expect(runtime.process({ id: "idle-event", agentId: "agent-a", kind: "internal", occurredAt: "2026-01-01T00:00:00Z", payload: { targetKind: "idle" } }, new AbortController().signal)).resolves.toEqual({ type: "respond", content: "それで、どうなった？" });
    const pending = await persistence.pendingOutbox(10);
    expect(pending).toHaveLength(1);
    expect(pending[0]?.envelope.payload).toMatchObject({ replyContext: { channelId: "channel", messageId: "inbound-1" } });
    expect(loadedSubjects).toEqual([undefined, "aka"]);
    expect(persistence.events[0]?.payload.subjectId).toBe("aka");
    expect(seenInputs[0]?.runtimeConstraints).toEqual(["aka"]);
    expect(seenInputs[0]?.conversation).toEqual({ status: "active", counterpart: "aka" });
    expect(persistence.conversationIds[0]).toBe("conv-1");
  });

  it("FR-125: excludes a peer with an active Conversation from idle initiate candidates", async () => {
    const loadedSubjects: (string | undefined)[] = [];
    const persistence = new InMemoryRuntimePersistence((event) => { loadedSubjects.push(typeof event.payload.subjectId === "string" ? event.payload.subjectId : undefined); const input = agentCoreInputFixture(); input.run = { ...input.run, eventId: event.id, agentId: event.agentId }; input.observation = { ...input.observation, eventId: event.id, content: event.payload }; return input; });
    Object.assign(persistence, { resumableConversations: () => Promise.resolve([]), activePeerAgentIds: () => Promise.resolve(["aka"]) });
    const seen: unknown[] = [];
    const gate = new IdleConversationGate({ decide: (_input, _candidates, peers) => { seen.push(peers); return Promise.resolve({ decision: "ignore" as const, reason: "active peer を除外" }); } }, undefined, persistence as unknown as import("../../src/application/idle-conversation-gate.js").GateConversationReader);
    const runtime = new AgentRuntime({ destination: "agent-a", defaultOutputDestination: "terminal", queue: { publish: () => Promise.resolve(), subscribe: () => Promise.resolve() }, persistence, harness: new ScriptedAgentHarness([{ desire: { focus: "共有", intention: "express" }, action: { type: "respond", content: "共有する" } }]), ids: new SequenceIdGenerator(["out-active-peer"]), now: () => new Date("2026-01-01T00:00:00Z"), idleConversationGate: gate, peers: [{ agentId: "aka", displayName: "aka", discordUserId: "discord-aka", channelId: "channel" }] });
    await expect(runtime.process({ id: "idle-active-peer", agentId: "agent-a", kind: "internal", occurredAt: "2026-01-01T00:00:00Z", payload: { targetKind: "idle", destination: "terminal" } }, new AbortController().signal)).resolves.toEqual({ type: "respond", content: "共有する" });
    expect(seen).toEqual([[]]);
    expect(loadedSubjects).toEqual([undefined, "user-main"]);
    expect(persistence.events[0]?.payload.subjectId).toBe("user-main");
  });

  it("FR-9: adds process-state boredom Episode when the same intention repeats", async () => {
    const persistence = new InMemoryRuntimePersistence((event) => {
      const input = agentCoreInputFixture();
      input.run = { ...input.run, eventId: event.id, agentId: event.agentId };
      input.observation = { ...input.observation, eventId: event.id, content: event.payload };
      input.processState = { activityStreak: 1, recentActivityCount: 1, recentActivityShare: 1, interruptionCount: 0, lastIntention: "play", continuousEngagement: 1, selfInitiatedRatio: 1, toolCallLoad: 0 };
      input.desire = { focus: "続き", intention: "play" };
      return input;
    });
    const runtime = new AgentRuntime({ destination: "agent-a", defaultOutputDestination: "terminal", queue: { publish: () => Promise.resolve(), subscribe: () => Promise.resolve() }, persistence, harness: new ScriptedAgentHarness([{ desire: { focus: "続き", intention: "play" }, action: { type: "respond", content: "続ける" } }]), ids: new SequenceIdGenerator(["out-process", "emotion-1"]), now: () => new Date("2026-01-01T00:00:00Z") });
    await runtime.process({ id: "process-event", agentId: "agent-a", kind: "internal", occurredAt: "2026-01-01T00:00:00Z", payload: { targetKind: "idle", destination: "terminal" } }, new AbortController().signal);
    expect(persistence.updates[0]?.changed.some(({ emotion, status }) => emotion === "boredom" && status === "active")).toBe(true);
  });

  it("AC-32, FR-126: gives an idle initiate the selected peer subject", async () => {
    const loadedSubjects: (string | undefined)[] = [];
    const seenInputs: AgentCoreInput[] = [];
    const persistence = new InMemoryRuntimePersistence((event) => { loadedSubjects.push(typeof event.payload.subjectId === "string" ? event.payload.subjectId : undefined); const input = agentCoreInputFixture(); input.run = { ...input.run, eventId: event.id, agentId: event.agentId }; input.observation = { ...input.observation, eventId: event.id, content: event.payload }; input.runtimeConstraints = [typeof event.payload.subjectId === "string" ? event.payload.subjectId : "none"]; return input; });
    Object.assign(persistence, { resumableConversations: () => Promise.resolve([]), activePeerAgentIds: () => Promise.resolve([]) });
    const gate = new IdleConversationGate({ decide: () => Promise.resolve({ decision: "initiate" as const, peerName: "aka", reason: "話したい" }) }, undefined, persistence as unknown as import("../../src/application/idle-conversation-gate.js").GateConversationReader);
    const runtime = new AgentRuntime({ destination: "agent-a", defaultOutputDestination: "discord", queue: { publish: () => Promise.resolve(), subscribe: () => Promise.resolve() }, persistence, harness: new ScriptedAgentHarness([(input) => { seenInputs.push(input); return { desire: { focus: "挨拶", intention: "connect" }, action: { type: "respond", content: "やあ" } }; }]), ids: new SequenceIdGenerator(["out-initiate"]), now: () => new Date("2026-01-01T00:00:00Z"), idleConversationGate: gate, peers: [{ agentId: "aka", displayName: "aka", discordUserId: "discord-aka", channelId: "channel" }] });
    await expect(runtime.process({ id: "idle-initiate", agentId: "agent-a", kind: "internal", occurredAt: "2026-01-01T00:00:00Z", payload: { targetKind: "idle" } }, new AbortController().signal)).resolves.toEqual({ type: "respond", content: "やあ" });
    expect(loadedSubjects).toEqual([undefined, "aka"]);
    expect(seenInputs[0]?.runtimeConstraints).toEqual(["aka"]);
    expect(seenInputs[0]?.conversation).toEqual({ status: "candidate", counterpart: "aka" });
    expect(persistence.events[0]?.payload.subjectId).toBe("aka");
  });

  it("AC-32, FR-126: leaves normal channel response available when the idle gate ignores", async () => {
    const loadedSubjects: (string | undefined)[] = [];
    const persistence = new InMemoryRuntimePersistence((event) => { loadedSubjects.push(typeof event.payload.subjectId === "string" ? event.payload.subjectId : undefined); const input = agentCoreInputFixture(); input.run = { ...input.run, eventId: event.id, agentId: event.agentId }; input.observation = { ...input.observation, eventId: event.id, content: event.payload }; return input; });
    Object.assign(persistence, { resumableConversations: () => Promise.resolve([]) });
    const gate = new IdleConversationGate({ decide: () => Promise.resolve({ decision: "ignore" as const, reason: "今は続ける理由がない" }) });
    const runtime = new AgentRuntime({ destination: "agent-a", defaultOutputDestination: "terminal", queue: { publish: () => Promise.resolve(), subscribe: () => Promise.resolve() }, persistence, harness: new ScriptedAgentHarness([{ desire: { focus: "共有", intention: "express" }, action: { type: "respond", content: "今の考えを共有する" } }]), ids: new SequenceIdGenerator(["out-ignore"]), now: () => new Date("2026-01-01T00:00:00Z"), idleConversationGate: gate });
    await expect(runtime.process({ id: "idle-event", agentId: "agent-a", kind: "internal", occurredAt: "2026-01-01T00:00:00Z", payload: { targetKind: "idle", destination: "terminal" } }, new AbortController().signal)).resolves.toEqual({ type: "respond", content: "今の考えを共有する" });
    const pending = await persistence.pendingOutbox(10);
    expect(pending).toHaveLength(1);
    expect(pending[0]?.envelope.payload).toMatchObject({ type: "agent-response", text: "今の考えを共有する" });
    expect(loadedSubjects).toEqual([undefined, "user-main"]);
    expect(persistence.events[0]?.payload.subjectId).toBe("user-main");
  });
});
