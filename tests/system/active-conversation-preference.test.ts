import { describe, expect, it } from "vitest";

import { AgentRuntime } from "../../src/application/agent-runtime.js";
import { ScriptedAgentHarness } from "../../src/application/scripted-agent-harness.js";
import { InMemoryRuntimePersistence } from "../../src/testing/in-memory-runtime-persistence.js";
import { agentCoreInputFixture, fixtureInstant } from "../../src/testing/contract-fixtures.js";
import { SequenceIdGenerator } from "../../src/infrastructure/system.js";

describe("active peer conversation preference", () => {
  it("continues the newest active Conversation instead of an older resolved branch", async () => {
    const input = agentCoreInputFixture();
    input.conversation = { status: "active" };
    const persistence = new InMemoryRuntimePersistence(() => input);
    Object.assign(persistence, {
      activeConversation: () => Promise.resolve({ id: "new-active" }),
      conversationContainsExternalMessage: (_agentId: string, conversationId: string, externalMessageId: string) => Promise.resolve(conversationId === "new-active" && externalMessageId === "parent-in-new-active")
    });
    const runtime = new AgentRuntime({
      destination: "agent-a",
      defaultOutputDestination: "terminal",
      queue: { publish: () => Promise.resolve(), subscribe: () => Promise.resolve() },
      harness: new ScriptedAgentHarness([{ desire: { focus: "会話", intention: "express" }, action: { type: "respond", content: "続けよう" } }]),
      persistence,
      ids: new SequenceIdGenerator(["active-preference-event", "active-preference-output"]),
      now: () => new Date(fixtureInstant)
    });
    await runtime.process({ id: "active-preference-message", agentId: "agent-a", kind: "message-received", occurredAt: fixtureInstant, payload: { text: "続き", senderKind: "peer", addressing: "direct", peerName: "peer", subjectId: "b", sourceType: "discord", sourceId: "channel", replyContext: { channelId: "channel", messageId: "active-preference-message", referencedMessageId: "parent-in-new-active" } } }, new AbortController().signal);
    expect(persistence.conversationIds).toEqual(["new-active"]);
  });

  it("does not reply when the reply target is outside the active peer conversation", async () => {
    const input = agentCoreInputFixture();
    input.conversation = { status: "active" };
    const persistence = new InMemoryRuntimePersistence(() => input);
    let ran = false;
    Object.assign(persistence, {
      activeConversation: () => Promise.resolve({ id: "active" }),
      conversationContainsExternalMessage: () => Promise.resolve(false)
    });
    const runtime = new AgentRuntime({
      destination: "agent-a", defaultOutputDestination: "terminal",
      queue: { publish: () => Promise.resolve(), subscribe: () => Promise.resolve() },
      harness: { run: () => { ran = true; return Promise.resolve({ output: { desire: { focus: "会話", intention: "express" }, action: { type: "respond", content: "返信" } }, toolExecutions: [] }); } },
      persistence, ids: new SequenceIdGenerator(["branch-block-event", "branch-block-output"]), now: () => new Date(fixtureInstant)
    });
    const action = await runtime.process({ id: "branch-block-message", agentId: "agent-a", kind: "message-received", occurredAt: fixtureInstant, payload: { text: "別の場所への返信", senderKind: "peer", addressing: "direct", peerName: "peer", subjectId: "b", sourceType: "discord", replyContext: { channelId: "channel", messageId: "branch-block-message", referencedMessageId: "outside-active" } } }, new AbortController().signal);
    expect(action).toMatchObject({ type: "no-external-action" });
    expect(ran).toBe(false);
    expect(await persistence.pendingOutbox(10)).toEqual([]);
  });

  it("does not start a new Conversation when replying to an abandoned Conversation", async () => {
    const input = agentCoreInputFixture();
    input.emotionEpisodes = [{ id: "residual-decay", agentId: input.run.agentId, emotion: "anger", targetKind: "event", targetLabel: "古い出来事", sourceKinds: ["external"], intensity: 20, status: "residual", origin: "runtime", createdAt: fixtureInstant, updatedAt: fixtureInstant }];
    const persistence = new InMemoryRuntimePersistence(() => input);
    let ran = false;
    Object.assign(persistence, {
      conversationByExternalMessage: () => Promise.resolve({ id: "old-abandoned", status: "abandoned" })
    });
    const runtime = new AgentRuntime({
      destination: "agent-a", defaultOutputDestination: "terminal",
      queue: { publish: () => Promise.resolve(), subscribe: () => Promise.resolve() },
      harness: { run: () => { ran = true; return Promise.resolve({ output: { desire: { focus: "会話", intention: "express" }, action: { type: "respond", content: "返信" } }, toolExecutions: [] }); } },
      persistence, ids: new SequenceIdGenerator(["closed-reply-event", "closed-reply-output"]), now: () => new Date(fixtureInstant)
    });
    const action = await runtime.process({ id: "closed-reply-message", agentId: "agent-a", kind: "message-received", occurredAt: fixtureInstant, payload: { text: "旧会話への返信", senderKind: "peer", addressing: "direct", peerName: "peer", subjectId: "b", sourceType: "discord", replyContext: { channelId: "channel", messageId: "closed-reply-message", referencedMessageId: "old-parent" } } }, new AbortController().signal);
    expect(action).toMatchObject({ type: "no-external-action" });
    expect(ran).toBe(false);
    expect(persistence.updates[0]?.episodes[0]).toMatchObject({ status: "residual", intensity: 16 });
    expect(await persistence.pendingOutbox(10)).toEqual([]);
  });

  it("does not create a new peer conversation when the configured active capacity is full", async () => {
    const input = agentCoreInputFixture();
    const persistence = new InMemoryRuntimePersistence(() => input);
    let ran = false;
    Object.assign(persistence, {
      activeConversation: () => Promise.resolve(undefined),
      activePeerConversationCount: (_agentId: string) => Promise.resolve(1)
    });
    const runtime = new AgentRuntime({
      destination: "agent-a", defaultOutputDestination: "terminal",
      queue: { publish: () => Promise.resolve(), subscribe: () => Promise.resolve() },
      harness: { run: () => { ran = true; return Promise.resolve({ output: { desire: { focus: "会話", intention: "express" }, action: { type: "respond", content: "返信" } }, toolExecutions: [] }); } },
      persistence, ids: new SequenceIdGenerator(["capacity-block-event", "capacity-block-output"]), now: () => new Date(fixtureInstant), peerConversationMaxActive: 1
    });
    const action = await runtime.process({ id: "capacity-block-message", agentId: "agent-a", kind: "message-received", occurredAt: fixtureInstant, payload: { text: "新しい会話", senderKind: "peer", addressing: "observed", peerName: "peer", subjectId: "b", sourceType: "discord", replyContext: { channelId: "channel", messageId: "capacity-block-message" } } }, new AbortController().signal);
    expect(action).toMatchObject({ type: "no-external-action" });
    expect(ran).toBe(false);
  });
});
