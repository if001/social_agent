import { describe, expect, it } from "vitest";

import { AgentRuntime } from "../../src/application/agent-runtime.js";
import { ScriptedAgentHarness } from "../../src/application/scripted-agent-harness.js";
import { InMemoryRuntimePersistence } from "../../src/testing/in-memory-runtime-persistence.js";
import { agentCoreInputFixture, fixtureInstant } from "../../src/testing/contract-fixtures.js";
import { SequenceIdGenerator } from "../../src/infrastructure/system.js";

describe("active peer conversation preference", () => {
  it("continues the newest active Conversation instead of an older resolved branch", async () => {
    const input = agentCoreInputFixture();
    input.conversation = { goal: "古い分岐", mode: "inquiry", status: "active" };
    const persistence = new InMemoryRuntimePersistence(() => input);
    Object.assign(persistence, { activeConversation: () => Promise.resolve({ id: "new-active", goal: "新しいactive", mode: "inquiry" }) });
    const runtime = new AgentRuntime({
      destination: "agent-a",
      defaultOutputDestination: "terminal",
      queue: { publish: () => Promise.resolve(), subscribe: () => Promise.resolve() },
      harness: new ScriptedAgentHarness([{ desire: { focus: "会話", intention: "express" }, action: { type: "respond", content: "続けよう" } }]),
      persistence,
      ids: new SequenceIdGenerator(["active-preference-event", "active-preference-output"]),
      now: () => new Date(fixtureInstant)
    });
    await runtime.process({ id: "active-preference-message", agentId: "agent-a", kind: "message-received", occurredAt: fixtureInstant, payload: { text: "続き", senderKind: "peer", addressing: "direct", peerName: "peer", subjectId: "agent:b", sourceType: "discord", sourceId: "channel", replyContext: { channelId: "channel", messageId: "active-preference-message" } } }, new AbortController().signal);
    expect(persistence.conversationIds).toEqual(["new-active"]);
  });
});
