import { describe, expect, it } from "vitest";

import { AgentRuntime } from "../../src/application/agent-runtime.js";
import { ScriptedAgentHarness } from "../../src/application/scripted-agent-harness.js";
import { InMemoryRuntimePersistence } from "../../src/testing/in-memory-runtime-persistence.js";
import { agentCoreInputFixture, fixtureInstant } from "../../src/testing/contract-fixtures.js";
import { SequenceIdGenerator } from "../../src/infrastructure/system.js";

const runtimeFor = (persistence: InMemoryRuntimePersistence, ids: string[], run: () => unknown) => new AgentRuntime({
  destination: "agent-a",
  defaultOutputDestination: "terminal",
  queue: { publish: () => Promise.resolve(), subscribe: () => Promise.resolve() },
  harness: { run: () => { run(); return Promise.resolve({ output: { desire: { focus: "会話", intention: "express" }, action: { type: "respond", content: "返信" } }, toolExecutions: [] }); } },
  persistence,
  ids: new SequenceIdGenerator(ids),
  now: () => new Date(fixtureInstant)
});

describe("Conversation branch preference", () => {
  it("AC-33, FR-125: continues the target Conversation when a participant replies to its last message", async () => {
    const input = agentCoreInputFixture();
    input.conversation = { status: "active" };
    const persistence = new InMemoryRuntimePersistence(() => input);
    let ran = false;
    Object.assign(persistence, {
      conversationByExternalMessage: () => Promise.resolve({ id: "agent-a:target-correlation", status: "active", counterpartSubjectId: "b", lastMessageId: "parent-last" })
    });
    const runtime = runtimeFor(persistence, ["participant-event", "participant-output"], () => { ran = true; });
    await runtime.process({ id: "participant-message", agentId: "agent-a", kind: "message-received", occurredAt: fixtureInstant, correlationId: "wrong-correlation", payload: { text: "続き", senderKind: "peer", addressing: "direct", peerName: "peer", subjectId: "b", sourceType: "discord", sourceId: "channel", replyContext: { channelId: "channel", messageId: "participant-message", referencedMessageId: "parent-last" } } }, new AbortController().signal);
    expect(ran).toBe(true);
    expect(persistence.conversationIds).toEqual(["agent-a:target-correlation"]);
    expect(persistence.events[0]?.correlationId).toBe("target-correlation");
  });

  it("CT-8, AC-33, FR-125: blocks a participant who replies to a non-last message", async () => {
    const input = agentCoreInputFixture();
    input.conversation = { status: "active" };
    const persistence = new InMemoryRuntimePersistence(() => input);
    let ran = false;
    Object.assign(persistence, {
      conversationByExternalMessage: () => Promise.resolve({ id: "target", status: "active", counterpartSubjectId: "b", lastMessageId: "parent-last" })
    });
    const runtime = runtimeFor(persistence, ["branch-block-event", "branch-block-output"], () => { ran = true; });
    const action = await runtime.process({ id: "branch-block-message", agentId: "agent-a", kind: "message-received", occurredAt: fixtureInstant, payload: { text: "途中への返信", senderKind: "peer", addressing: "direct", peerName: "peer", subjectId: "b", sourceType: "discord", replyContext: { channelId: "channel", messageId: "branch-block-message", referencedMessageId: "not-last" } } }, new AbortController().signal);
    expect(action).toMatchObject({ type: "no-external-action" });
    expect(ran).toBe(false);
  });

  it("CT-12, AC-33, FR-125: lets a third party start a new Conversation from the last message", async () => {
    const input = agentCoreInputFixture();
    const persistence = new InMemoryRuntimePersistence(() => input);
    let ran = false;
    Object.assign(persistence, {
      conversationByExternalMessage: () => Promise.resolve({ id: "target", status: "active", counterpartSubjectId: "b", lastMessageId: "parent-last" })
    });
    const runtime = runtimeFor(persistence, ["third-party-event", "third-party-output"], () => { ran = true; });
    await runtime.process({ id: "third-party-message", agentId: "agent-a", kind: "message-received", occurredAt: fixtureInstant, correlationId: "target-correlation", payload: { text: "参加する", senderKind: "peer", addressing: "direct", peerName: "c", subjectId: "c", sourceType: "discord", sourceId: "channel", replyContext: { channelId: "channel", messageId: "third-party-message", referencedMessageId: "parent-last" } } }, new AbortController().signal);
    expect(ran).toBe(true);
    expect(persistence.conversationIds).toEqual([undefined]);
    expect(persistence.events[0]?.correlationId).not.toBe("target-correlation");
  });

  it("FR-125: does not start a new Conversation when the reply parent is outside every Conversation", async () => {
    const input = agentCoreInputFixture();
    const persistence = new InMemoryRuntimePersistence(() => input);
    let ran = false;
    Object.assign(persistence, { conversationByExternalMessage: () => Promise.resolve(undefined), activePeerConversationCount: () => Promise.resolve(0) });
    const runtime = runtimeFor(persistence, ["outside-parent-event", "outside-parent-output"], () => { ran = true; });
    const action = await runtime.process({ id: "outside-parent-message", agentId: "agent-a", kind: "message-received", occurredAt: fixtureInstant, payload: { text: "未登録メッセージへの返信", senderKind: "peer", addressing: "direct", peerName: "peer", subjectId: "b", sourceType: "discord", replyContext: { channelId: "channel", messageId: "outside-parent-message", referencedMessageId: "outside-parent" } } }, new AbortController().signal);
    expect(action).toMatchObject({ type: "no-external-action" });
    expect(ran).toBe(false);
    expect(await persistence.pendingOutbox(10)).toEqual([]);
  });

  it("FR-94: does not start a new Conversation when replying to an inactive Conversation", async () => {
    const input = agentCoreInputFixture();
    const persistence = new InMemoryRuntimePersistence(() => input);
    let ran = false;
    Object.assign(persistence, { conversationByExternalMessage: () => Promise.resolve({ id: "old-inactive", status: "inactive", counterpartSubjectId: "b", lastMessageId: "old-parent" }) });
    const runtime = runtimeFor(persistence, ["inactive-reply-event", "inactive-reply-output"], () => { ran = true; });
    const action = await runtime.process({ id: "inactive-reply-message", agentId: "agent-a", kind: "message-received", occurredAt: fixtureInstant, payload: { text: "旧会話への返信", senderKind: "peer", addressing: "direct", peerName: "peer", subjectId: "b", sourceType: "discord", replyContext: { channelId: "channel", messageId: "inactive-reply-message", referencedMessageId: "old-parent" } } }, new AbortController().signal);
    expect(action).toMatchObject({ type: "no-external-action" });
    expect(ran).toBe(false);
  });

  it("AC-31, FR-125: does not start a new peer Conversation when the configured active capacity is full", async () => {
    const input = agentCoreInputFixture();
    const persistence = new InMemoryRuntimePersistence(() => input);
    let ran = false;
    Object.assign(persistence, { activePeerConversationCount: () => Promise.resolve(1), conversationByExternalMessage: () => Promise.resolve(undefined) });
    const withCapacity = new AgentRuntime({ destination: "agent-a", defaultOutputDestination: "terminal", queue: { publish: () => Promise.resolve(), subscribe: () => Promise.resolve() }, harness: { run: () => { ran = true; return Promise.resolve({ output: { desire: { focus: "会話", intention: "express" }, action: { type: "respond", content: "返信" } }, toolExecutions: [] }); } }, persistence, ids: new SequenceIdGenerator(["capacity-block-event", "capacity-block-output"]), now: () => new Date(fixtureInstant), peerConversationMaxActive: 1 });
    const action = await withCapacity.process({ id: "capacity-block-message", agentId: "agent-a", kind: "message-received", occurredAt: fixtureInstant, payload: { text: "新しい会話", senderKind: "peer", addressing: "observed", peerName: "peer", subjectId: "b", sourceType: "discord", replyContext: { channelId: "channel", messageId: "capacity-block-message" } } }, new AbortController().signal);
    expect(action).toMatchObject({ type: "no-external-action" });
    expect(ran).toBe(false);
  });
});
