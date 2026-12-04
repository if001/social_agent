import { describe, expect, it, vi } from "vitest";

import { AgentRuntime } from "../../src/application/agent-runtime.js";
import { ConversationGoalComposer } from "../../src/application/conversation-goal.js";
import type { AgentCoreInput, MessageEnvelope } from "../../src/domain/contracts.js";
import { InMemoryRuntimePersistence } from "../../src/testing/in-memory-runtime-persistence.js";
import { agentCoreInputFixture } from "../../src/testing/contract-fixtures.js";

type Conversation = { readonly id: string; readonly goal: string; readonly mode: "inquiry" | "share" | "play" | "know-peer" };

const goalInput = (peerName: string) => ({
  text: `${peerName}からの投稿`,
  peerName,
  self: { disposition: "気まま", story: "自分の寄り道を優先する" },
  mood: { updatedAt: "2026-01-01T00:00:00.000Z", levels: {} },
  concerns: [],
  memories: []
});

function createAgent(agentId: string, peerName: string, goal: string, log: string[]) {
  let nextId = 0;
  let active: Conversation | undefined;
  const persistence = new InMemoryRuntimePersistence((event) => {
    const input = agentCoreInputFixture();
    input.run = { ...input.run, agentId, eventId: event.id };
    input.currentSelf = { ...input.currentSelf, agentId };
    input.state = { ...input.state, agentId, concerns: [] };
    return input;
  });
  Object.assign(persistence, { activeConversation: () => Promise.resolve(active) });
  const compose = vi.fn(() => {
    log.push(`${agentId}:compose`);
    return Promise.resolve({ goal, mode: "inquiry" as const });
  });
  const composer = new ConversationGoalComposer({ load: () => Promise.resolve(goalInput(peerName)) }, { compose });
  const run = vi.fn((input: AgentCoreInput) => {
    log.push(`${agentId}:output`);
    return Promise.resolve({
      output: {
        desire: { focus: input.conversation?.goal ?? goal, intention: "express" as const },
        action: { type: "respond" as const, content: `${agentId}の出力` }
      },
      toolExecutions: []
    });
  });
  let consume: ((message: MessageEnvelope) => Promise<void>) | undefined;
  const queue = {
    publish: () => Promise.resolve(),
    subscribe: (_destination: string, next: (message: MessageEnvelope) => Promise<void>) => { consume = next; return Promise.resolve(); }
  };
  const runtime = new AgentRuntime({
    destination: agentId,
    defaultOutputDestination: "discord",
    queue,
    harness: { run },
    persistence,
    conversationGoalComposer: composer,
    ids: { next: () => `${agentId}-id-${String(++nextId)}` },
    now: () => new Date("2026-01-02T03:04:05.000Z")
  });
  return {
    persistence,
    compose,
    run,
    start: (signal: AbortSignal) => runtime.start(signal),
    say: async (messageId: string) => {
      const message: MessageEnvelope = {
        id: messageId,
        destination: agentId,
        source: `discord:${peerName}`,
        sentAt: "2026-01-02T03:04:05.000Z",
        availableAt: "2026-01-02T03:04:05.000Z",
        expiresAt: "2026-01-03T03:04:05.000Z",
        attempt: 0,
        payload: {
          type: "message-received",
          text: `${peerName}からの発話`,
          senderKind: "peer",
          addressing: "direct",
          peerName,
          subjectId: `agent:${peerName}`,
          sourceType: "discord",
          sourceId: "channel",
          replyContext: { channelId: "channel", messageId }
        }
      };
      await consume?.(message);
    },
    setActive: (conversation: Conversation) => { active = conversation; }
  };
}

describe("Conversation Goal timing across alternating bots", () => {
  it("FR-90, FR-94: sets each bot's Goal before its first output and reuses it after that", async () => {
    const log: string[] = [];
    const aka = createAgent("aka", "shiro", "akaの会話Goal", log);
    const shiro = createAgent("shiro", "aka", "shiroの会話Goal", log);
    const signal = new AbortController().signal;
    await aka.start(signal);
    await shiro.start(signal);

    // botAの1発話目: botAのGoalを出力前に設定する。
    await aka.say("aka-message-1");
    expect(aka.compose).toHaveBeenCalledTimes(1);
    aka.setActive({ id: "aka:conversation-1", goal: "akaの会話Goal", mode: "inquiry" });

    // botBの1発話目: botBのGoalを出力前に設定する。
    await shiro.say("shiro-message-1");
    expect(shiro.compose).toHaveBeenCalledTimes(1);
    shiro.setActive({ id: "shiro:conversation-1", goal: "shiroの会話Goal", mode: "inquiry" });

    // botAの2発話目: botAのGoalを再利用し、Composerを呼ばない。
    await aka.say("aka-message-2");
    expect(aka.compose).toHaveBeenCalledTimes(1);

    // botBの2発話目: botBのGoalを再利用し、Composerを呼ばない。
    await shiro.say("shiro-message-2");
    expect(shiro.compose).toHaveBeenCalledTimes(1);

    expect(log).toEqual([
      "aka:compose",
      "aka:output",
      "shiro:compose",
      "shiro:output",
      "aka:output",
      "shiro:output"
    ]);
    expect(aka.run.mock.calls[0]?.[0].conversation).toEqual({ goal: "akaの会話Goal", mode: "inquiry", status: "candidate" });
    expect(shiro.run.mock.calls[0]?.[0].conversation).toEqual({ goal: "shiroの会話Goal", mode: "inquiry", status: "candidate" });
    expect(aka.run.mock.calls[1]?.[0].conversation).toEqual({ goal: "akaの会話Goal", mode: "inquiry", status: "active", counterpart: "shiro" });
    expect(shiro.run.mock.calls[1]?.[0].conversation).toEqual({ goal: "shiroの会話Goal", mode: "inquiry", status: "active", counterpart: "aka" });
  });

  it("FR-94, NFR-21: records a reused Goal Composition for continuation output", async () => {
    const log: string[] = [];
    const aka = createAgent("aka", "shiro", "akaの会話Goal", log);
    const signal = new AbortController().signal;
    await aka.start(signal);

    await aka.say("aka-message-1");
    aka.setActive({ id: "aka:conversation-1", goal: "akaの会話Goal", mode: "inquiry" });
    await aka.say("aka-message-2");

    expect(aka.persistence.conversationIds).toEqual([undefined, "aka:conversation-1"]);
    expect(aka.persistence.conversationGoalCompositions).toMatchObject([
      { source: "direct", goal: "akaの会話Goal", mode: "inquiry", modelCalls: 1 },
      { source: "reused", reason: "active ConversationのGoalを再利用", goal: "akaの会話Goal", mode: "inquiry", modelCalls: 0, retrievalCount: 0 }
    ]);
  });
});
