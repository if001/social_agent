import { describe, expect, it } from "vitest";

import { AgentRuntime } from "../../src/application/agent-runtime.js";
import { IdleConversationGate } from "../../src/application/idle-conversation-gate.js";
import { ScriptedAgentHarness } from "../../src/application/scripted-agent-harness.js";
import { SequenceIdGenerator } from "../../src/infrastructure/system.js";
import { InMemoryRuntimePersistence } from "../../src/testing/in-memory-runtime-persistence.js";
import { agentCoreInputFixture } from "../../src/testing/contract-fixtures.js";

describe("idle conversation resume", () => {
  it("FR-126: routes an idle resume to the saved conversation and replies to the last inbound", async () => {
    const persistence = new InMemoryRuntimePersistence((event) => { const input = agentCoreInputFixture(); input.run = { ...input.run, eventId: event.id, agentId: event.agentId }; input.observation = { ...input.observation, eventId: event.id, content: event.payload }; return input; });
    Object.assign(persistence, { resumableConversations: () => Promise.resolve([{ peerName: "aka", goal: "続きを確かめる", mode: "inquiry" as const, lastInbound: "", lastOutbound: "", lastActivityAt: "2026-01-01T00:00:00Z", remainingTurns: 14, burstRemaining: 4, replyTo: "inbound-1" }]) });
    const gate = new IdleConversationGate({ decide: () => Promise.resolve({ decision: "resume" as const, candidateIndex: 1, reason: "未解決の問いがある" }) });
    const runtime = new AgentRuntime({ destination: "agent-a", defaultOutputDestination: "discord", queue: { publish: () => Promise.resolve(), subscribe: () => Promise.resolve() }, persistence, harness: new ScriptedAgentHarness([{ desire: { focus: "続き", intention: "ask" }, action: { type: "respond", content: "それで、どうなった？" } }]), ids: new SequenceIdGenerator(["out"]), now: () => new Date("2026-01-01T00:00:00Z"), idleConversationGate: gate, peers: [{ agentId: "aka", displayName: "aka", discordUserId: "discord-aka", channelId: "channel" }] });
    await expect(runtime.process({ id: "idle-event", agentId: "agent-a", kind: "internal", occurredAt: "2026-01-01T00:00:00Z", payload: { targetKind: "idle" } }, new AbortController().signal)).resolves.toEqual({ type: "respond", content: "それで、どうなった？" });
    const pending = await persistence.pendingOutbox(10);
    expect(pending).toHaveLength(1);
    expect(pending[0]?.envelope.payload).toMatchObject({ replyContext: { channelId: "channel", messageId: "inbound-1" } });
  });
});
