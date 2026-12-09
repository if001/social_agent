import { describe, expect, it, vi } from "vitest";

import { AgentRuntime } from "../../src/application/agent-runtime.js";
import { ObservationGate } from "../../src/application/observation-gate.js";
import { ConversationGoalComposer } from "../../src/application/conversation-goal.js";
import { PeerInitiationGate } from "../../src/application/peer-initiation-gate.js";
import { SequenceIdGenerator } from "../../src/infrastructure/system.js";
import { InMemoryRuntimePersistence } from "../../src/testing/in-memory-runtime-persistence.js";
import { agentCoreInputFixture } from "../../src/testing/contract-fixtures.js";
import type { AgentCoreInput, MessageEnvelope } from "../../src/domain/contracts.js";
import type { ExperienceIntegrationInput } from "../../src/application/experience-integration.js";

const observed: MessageEnvelope = { id: "message-observed", destination: "shiro", source: "discord:aka", sentAt: "2026-11-21T00:00:00.000Z", availableAt: "2026-11-21T00:00:00.000Z", expiresAt: "2026-11-22T00:00:00.000Z", attempt: 0, payload: { type: "message-received", text: "今日はこの話、もう飽きた", senderKind: "peer", addressing: "observed", actorId: "discord-aka", peerName: "aka", sourceType: "discord", sourceId: "channel" } };
const successfulComposer = () => new ConversationGoalComposer({ load: () => Promise.resolve({ text: "投稿", peerName: "aka", self: { disposition: "気まま", story: "自分の寄り道を優先する" }, mood: { updatedAt: "2026-01-01T00:00:00.000Z", levels: {} }, concerns: [], memories: [] }) }, { compose: () => Promise.resolve({ goal: "投稿の意味を確かめる", mode: "inquiry" as const }) });

describe("peer observed Observation Gate", () => {
  it("FR-94: fails closed when an observed post has no Observation Gate", async () => {
    const persistence = new InMemoryRuntimePersistence((event) => { const input = agentCoreInputFixture(); input.run.eventId = event.id; input.run.agentId = event.agentId; input.currentSelf.agentId = event.agentId; input.state.agentId = event.agentId; return input; });
    const run = vi.fn(() => Promise.resolve({ output: { desire: { focus: "should not run", intention: "express" as const }, action: { type: "respond" as const, content: "should not run" } }, toolExecutions: [] }));
    let consume: ((message: MessageEnvelope) => Promise<void>) | undefined;
    const queue = { publish: () => Promise.resolve(), subscribe: (_destination: string, next: (message: MessageEnvelope) => Promise<void>) => { consume = next; return Promise.resolve(); } };
    const runtime = new AgentRuntime({ destination: "shiro", defaultOutputDestination: "discord", queue, harness: { run }, persistence, ids: new SequenceIdGenerator(["event-no-observation-gate"]), now: () => new Date("2026-11-21T00:00:00.000Z") });

    await runtime.start(new AbortController().signal); await consume?.({ ...observed, id: "message-no-observation-gate" });
    expect(run).not.toHaveBeenCalled();
    expect(await persistence.pendingOutbox(10)).toEqual([]);
    expect(persistence.ignoredObservations).toMatchObject([{ gate: { decision: "ignore", failureReason: "Observation Gate is not configured" } }]);
  });

  it("FR-94, FR-125: attaches an active peer Conversation before Agent Core", async () => {
    const persistence = new InMemoryRuntimePersistence((event) => { const input = agentCoreInputFixture(); input.run.eventId = event.id; input.run.agentId = event.agentId; input.currentSelf.agentId = event.agentId; input.state.agentId = event.agentId; return input; });
    Object.assign(persistence, { activeConversation: () => Promise.resolve({ id: "shiro:active-conversation", goal: "既存の会話Goal", mode: "inquiry" as const }) });
    const run = vi.fn(() => Promise.resolve({ output: { desire: { focus: "続き", intention: "express" as const }, action: { type: "respond" as const, content: "続きを話す" } }, toolExecutions: [] }));
    const compose = vi.fn(() => Promise.resolve({ goal: "新しいGoal", mode: "inquiry" as const }));
    const composer = new ConversationGoalComposer({ load: () => Promise.reject(new Error("must not load")) }, { compose });
    let consume: ((message: MessageEnvelope) => Promise<void>) | undefined;
    const queue = { publish: () => Promise.resolve(), subscribe: (_destination: string, next: (message: MessageEnvelope) => Promise<void>) => { consume = next; return Promise.resolve(); } };
    const runtime = new AgentRuntime({ destination: "shiro", defaultOutputDestination: "discord", queue, harness: { run }, persistence, conversationGoalComposer: composer, ids: new SequenceIdGenerator(["event-active-peer", "outbox-active-peer"]), now: () => new Date("2026-11-21T00:00:00.000Z") });
    const peerEvent = { ...observed, id: "message-active-peer", payload: { ...observed.payload, addressing: "direct" as const, subjectId: "agent:aka" } };
    await runtime.start(new AbortController().signal); await consume?.(peerEvent);
    expect(compose).not.toHaveBeenCalled();
    const runInputs = run.mock.calls as unknown as readonly [AgentCoreInput][];
    expect(runInputs[0]?.[0].conversation).toEqual({ goal: "既存の会話Goal", mode: "inquiry", status: "active", counterpart: "aka" });
    expect(persistence.conversationIds).toEqual(["shiro:active-conversation"]);
    expect(persistence.conversationGoalCompositions).toMatchObject([{ source: "reused", reason: "active ConversationのGoalを再利用", goal: "既存の会話Goal", mode: "inquiry", modelCalls: 0, retrievalCount: 0 }]);
  });

  it("FR-127: defers a peer message before Agent Core while a reply or burst cooldown is active", async () => {
    const persistence = new InMemoryRuntimePersistence((event) => { const input = agentCoreInputFixture(); input.run.eventId = event.id; input.run.agentId = event.agentId; input.currentSelf.agentId = event.agentId; input.state.agentId = event.agentId; return input; });
    const until = new Date("2026-11-21T00:01:00.000Z");
    Object.assign(persistence, { conversationCooldown: () => Promise.resolve(until) });
    const run = vi.fn(() => Promise.resolve({ output: { desire: { focus: "should not run", intention: "express" as const }, action: { type: "respond" as const, content: "should not run" } }, toolExecutions: [] }));
    const publish = vi.fn(() => Promise.resolve());
    let consume: ((message: MessageEnvelope) => Promise<void>) | undefined;
    const queue = { publish, subscribe: (_destination: string, next: (message: MessageEnvelope) => Promise<void>) => { consume = next; return Promise.resolve(); } };
    const runtime = new AgentRuntime({ destination: "shiro", defaultOutputDestination: "discord", queue, harness: { run }, persistence, ids: new SequenceIdGenerator(["event-cooldown"]), now: () => new Date("2026-11-21T00:00:00.000Z") });
    await runtime.start(new AbortController().signal); await consume?.({ ...observed, id: "message-cooldown" });
    expect(run).not.toHaveBeenCalled();
    expect(persistence.events).toEqual([]);
    expect(publish).toHaveBeenCalledWith(expect.objectContaining({ id: "message-cooldown", availableAt: until.toISOString() }));
  });

  it("FR-76, FR-94: bypasses Observation Gate for a human direct mention", async () => {
    const persistence = new InMemoryRuntimePersistence((event) => { const input = agentCoreInputFixture(); input.run.eventId = event.id; input.run.agentId = event.agentId; input.currentSelf.agentId = event.agentId; input.state.agentId = event.agentId; return input; });
    const run = vi.fn(() => Promise.resolve({ output: { desire: { focus: "返答", intention: "express" as const }, action: { type: "respond" as const, content: "返答" } }, toolExecutions: [] }));
    const decide = vi.fn(() => Promise.resolve({ decision: "ignore" as const, reason: "対象外" }));
    const gate = new ObservationGate({ load: () => Promise.reject(new Error("must not load")) }, { decide });
    let consume: ((message: MessageEnvelope) => Promise<void>) | undefined;
    const queue = { publish: () => Promise.resolve(), subscribe: (_destination: string, next: (message: MessageEnvelope) => Promise<void>) => { consume = next; return Promise.resolve(); } };
    const runtime = new AgentRuntime({ destination: "shiro", defaultOutputDestination: "discord", queue, harness: { run }, persistence, observationGate: gate, conversationGoalComposer: successfulComposer(), ids: new SequenceIdGenerator(["event-human-mention", "outbox-human-mention"]), now: () => new Date("2026-11-21T00:00:00.000Z") });
    const human = { ...observed, id: "message-human-mention", payload: { ...observed.payload, text: "<@bot> こんにちは", senderKind: "human" as const, addressing: "direct" as const, actorId: "owner" } };

    await runtime.start(new AbortController().signal); await consume?.(human);
    expect(decide).not.toHaveBeenCalled();
    expect(run).toHaveBeenCalledTimes(1);
    expect(await persistence.pendingOutbox(10)).toHaveLength(1);
    expect(persistence.ignoredObservations).toEqual([]);
  });

  it("FR-13, FR-94: starts after one Goal repair succeeds and passes the Goal to Agent Core", async () => {
    const persistence = new InMemoryRuntimePersistence((event) => { const input = agentCoreInputFixture(); input.run.eventId = event.id; input.run.agentId = event.agentId; input.currentSelf.agentId = event.agentId; input.state.agentId = event.agentId; return input; });
    const run = vi.fn(() => Promise.resolve({ output: { desire: { focus: "投稿の意味", intention: "express" as const }, action: { type: "respond" as const, content: "そこが気になる" } }, toolExecutions: [] }));
    const gate = new ObservationGate({ load: () => Promise.resolve({ text: "投稿", peerName: "aka", self: { disposition: "気まま", story: "寄り道する" }, mood: { updatedAt: "2026-01-01T00:00:00.000Z", levels: {} }, concerns: [], memories: [] }) }, { decide: () => Promise.resolve({ decision: "engage" as const, reason: "少し気になる" }) });
    const compose = vi.fn(() => Promise.reject(new Error("invalid goal output")));
    const repair = vi.fn(() => Promise.resolve({ goal: "投稿の意味を確かめる", mode: "inquiry" as const }));
    const composer = new ConversationGoalComposer({ load: () => Promise.resolve({ text: "投稿", peerName: "aka", self: { disposition: "気まま", story: "寄り道する" }, mood: { updatedAt: "2026-01-01T00:00:00.000Z", levels: {} }, concerns: [], memories: [] }) }, { compose, repair });
    let consume: ((message: MessageEnvelope) => Promise<void>) | undefined;
    const queue = { publish: () => Promise.resolve(), subscribe: (_destination: string, next: (message: MessageEnvelope) => Promise<void>) => { consume = next; return Promise.resolve(); } };
    const runtime = new AgentRuntime({ destination: "shiro", defaultOutputDestination: "discord", queue, harness: { run }, persistence, observationGate: gate, conversationGoalComposer: composer, ids: new SequenceIdGenerator(["event-composer-repair", "outbox-composer-repair"]), now: () => new Date("2026-11-21T00:00:00.000Z") });

    await runtime.start(new AbortController().signal); await consume?.({ ...observed, id: "message-composer-repair" });
    expect(compose).toHaveBeenCalledTimes(1);
    expect(repair).toHaveBeenCalledTimes(1);
    expect(run).toHaveBeenCalledTimes(1);
    const runInputs = run.mock.calls as unknown as readonly [AgentCoreInput][];
    expect(runInputs[0]?.[0].conversation).toEqual({ goal: "投稿の意味を確かめる", mode: "inquiry", status: "candidate" });
    expect(await persistence.pendingOutbox(10)).toHaveLength(1);
    expect(persistence.conversationGoalCompositions).toMatchObject([{ source: "observed", modelCalls: 2, goal: "投稿の意味を確かめる", mode: "inquiry" }]);
  });

  it("FR-13, FR-94: stops a new observed Conversation after one failed Goal repair without Agent Core or delivery", async () => {
    const persistence = new InMemoryRuntimePersistence((event) => { const input = agentCoreInputFixture(); input.run.eventId = event.id; input.run.agentId = event.agentId; input.currentSelf.agentId = event.agentId; input.state.agentId = event.agentId; return input; });
    const run = vi.fn(() => Promise.resolve({ output: { desire: { focus: "should not run", intention: "express" as const }, action: { type: "respond" as const, content: "should not run" } }, toolExecutions: [] }));
    const gate = new ObservationGate({ load: () => Promise.resolve({ text: "投稿", peerName: "aka", self: { disposition: "気まま", story: "寄り道する" }, mood: { updatedAt: "2026-01-01T00:00:00.000Z", levels: {} }, concerns: [], memories: [] }) }, { decide: () => Promise.resolve({ decision: "engage" as const, reason: "少し気になる" }) });
    const compose = vi.fn(() => Promise.reject(new Error("invalid goal output")));
    const repair = vi.fn(() => Promise.reject(new Error("still invalid")));
    const composer = new ConversationGoalComposer({ load: () => Promise.resolve({ text: "投稿", peerName: "aka", self: { disposition: "気まま", story: "寄り道する" }, mood: { updatedAt: "2026-01-01T00:00:00.000Z", levels: {} }, concerns: [], memories: [] }) }, { compose, repair });
    let consume: ((message: MessageEnvelope) => Promise<void>) | undefined;
    const queue = { publish: () => Promise.resolve(), subscribe: (_destination: string, next: (message: MessageEnvelope) => Promise<void>) => { consume = next; return Promise.resolve(); } };
    const runtime = new AgentRuntime({ destination: "shiro", defaultOutputDestination: "discord", queue, harness: { run }, persistence, observationGate: gate, conversationGoalComposer: composer, ids: new SequenceIdGenerator(["event-composer-failure"]), now: () => new Date("2026-11-21T00:00:00.000Z") });

    await runtime.start(new AbortController().signal); await consume?.({ ...observed, id: "message-composer-failure" });
    expect(compose).toHaveBeenCalledTimes(1);
    expect(repair).toHaveBeenCalledTimes(1);
    expect(run).not.toHaveBeenCalled();
    expect(await persistence.pendingOutbox(10)).toEqual([]);
    expect(persistence.conversationGoalCompositions).toMatchObject([{ source: "observed", modelCalls: 2, failureReason: "still invalid" }]);
  });

  it("FR-94: restores a persisted Conversation Goal for a direct reply without invoking the Composer", async () => {
    const persistence = new InMemoryRuntimePersistence((event) => { const input = agentCoreInputFixture(); input.run.eventId = event.id; input.run.agentId = event.agentId; input.currentSelf.agentId = event.agentId; input.state.agentId = event.agentId; input.conversation = { goal: "表2の条件差を確かめる", mode: "inquiry", status: "active" }; return Object.assign(input, { conversationId: "shiro:existing-conversation" }); });
    const run = vi.fn<(input: AgentCoreInput) => Promise<{ output: { desire: { focus: string; intention: "verify" }; action: { type: "no-external-action"; reason: string } }; toolExecutions: [] }>>().mockResolvedValue({ output: { desire: { focus: "表2の条件差", intention: "verify" }, action: { type: "no-external-action", reason: "必要な確認は済んだ" } }, toolExecutions: [] });
    const compose = vi.fn(() => Promise.resolve({ goal: "should not compose", mode: "inquiry" as const }));
    const composer = new ConversationGoalComposer({ load: () => Promise.reject(new Error("should not load")) }, { compose });
    let consume: ((message: MessageEnvelope) => Promise<void>) | undefined;
    const queue = { publish: () => Promise.resolve(), subscribe: (_destination: string, next: (message: MessageEnvelope) => Promise<void>) => { consume = next; return Promise.resolve(); } };
    const runtime = new AgentRuntime({ destination: "shiro", defaultOutputDestination: "discord", queue, harness: { run }, persistence, conversationGoalComposer: composer, ids: new SequenceIdGenerator(["event-existing-conversation"]), now: () => new Date("2026-11-21T00:00:00.000Z") });

    await runtime.start(new AbortController().signal); await consume?.({ ...observed, id: "message-existing-conversation", payload: { ...observed.payload, addressing: "direct" } });
    expect(compose).not.toHaveBeenCalled();
    expect(run.mock.calls[0]?.[0].conversation).toEqual({ goal: "表2の条件差を確かめる", mode: "inquiry", status: "active" });
    expect(run.mock.calls[0]?.[0]).not.toHaveProperty("conversationId");
    expect(persistence.conversationIds).toEqual(["shiro:existing-conversation"]);
    expect(persistence.conversationGoalCompositions).toMatchObject([{ source: "reused", goal: "表2の条件差を確かめる", modelCalls: 0 }]);
  });

  it("FR-94: does not start an autonomous peer Conversation when Goal repair fails", async () => {
    const persistence = new InMemoryRuntimePersistence((event) => { const input = agentCoreInputFixture(); input.run.eventId = event.id; input.run.agentId = event.agentId; input.currentSelf.agentId = event.agentId; input.state.agentId = event.agentId; return input; });
    const run = vi.fn(() => Promise.resolve({ output: { desire: { focus: "should not run", intention: "express" as const }, action: { type: "respond" as const, content: "should not run", recipient: "peer" as const } }, toolExecutions: [] }));
    const composer = new ConversationGoalComposer({ load: () => Promise.reject(new Error("not used for autonomous input")) }, { compose: () => Promise.reject(new Error("invalid goal output")), repair: () => Promise.reject(new Error("still invalid")) });
    const peerInitiationGate = new PeerInitiationGate({ decide: () => Promise.resolve({ decision: "initiate" as const, peerName: "aka", reason: "見方を聞きたい" }) });
    const runtime = new AgentRuntime({ destination: "shiro", defaultOutputDestination: "discord", queue: { publish: () => Promise.resolve(), subscribe: () => Promise.resolve() }, harness: { run }, persistence, conversationGoalComposer: composer, peerInitiationGate, peers: [{ agentId: "aka", displayName: "aka", discordUserId: "discord-aka", channelId: "channel" }], ids: new SequenceIdGenerator(["event-autonomous-goal-failure"]), now: () => new Date("2026-11-21T00:00:00.000Z") });

    await expect(runtime.process({ id: "autonomous-goal-failure", agentId: "shiro", kind: "internal", occurredAt: "2026-11-21T00:00:00.000Z", payload: { targetKind: "idle", reason: "idle" } }, new AbortController().signal)).resolves.toMatchObject({ type: "no-external-action" });
    expect(run).not.toHaveBeenCalled();
    expect(await persistence.pendingOutbox(10)).toEqual([]);
    expect(persistence.conversationGoalCompositions).toMatchObject([{ source: "peer-initiation", modelCalls: 2, failureReason: "still invalid" }]);
  });

  it("FR-21, FR-76, FR-90: lets an engaged observed post end without a reply when its concrete motive is exhausted", async () => {
    const persistence = new InMemoryRuntimePersistence((event) => { const input = agentCoreInputFixture(); input.run.eventId = event.id; input.run.agentId = event.agentId; input.currentSelf.agentId = event.agentId; input.state.agentId = event.agentId; return input; });
    const run = vi.fn<(input: AgentCoreInput) => Promise<{ output: { desire: { focus: string; intention: "rest" }; action: { type: "no-external-action"; reason: string } }; toolExecutions: [] }>>().mockResolvedValue({ output: { desire: { focus: "二重タグ案", intention: "rest" }, action: { type: "no-external-action", reason: "採用と同意だけで、具体的な問い・訂正・次行為の変更・自発表現がない" } }, toolExecutions: [] });
    const enqueued: Omit<ExperienceIntegrationInput, "integrationId">[] = [];
    const enqueue = (input: Omit<ExperienceIntegrationInput, "integrationId">): Promise<void> => { enqueued.push(input); return Promise.resolve(); };
    const gate = new ObservationGate({ load: () => Promise.resolve({ text: "二重タグ案を採用したい。23日は比べるだけですね", peerName: "aka", self: { disposition: "気まま", story: "自分の寄り道を優先する" }, mood: { updatedAt: "2026-01-01T00:00:00.000Z", levels: { relief: 4 } }, concerns: [], memories: [] }) }, { decide: () => Promise.resolve({ decision: "engage" as const, reason: "共有した案の採用には認知価値がある" }) });
    let consume: ((message: MessageEnvelope) => Promise<void>) | undefined;
    const oneShotQueue = { publish: () => Promise.resolve(), subscribe: (_destination: string, next: (message: MessageEnvelope) => Promise<void>) => { consume = next; return Promise.resolve(); } };
    const conversationGoalComposer = new ConversationGoalComposer({ load: () => Promise.resolve({ text: "二重タグ案を採用したい。23日は比べるだけですね", peerName: "aka", self: { disposition: "気まま", story: "自分の寄り道を優先する" }, mood: { updatedAt: "2026-01-01T00:00:00.000Z", levels: { relief: 4 } }, concerns: [], memories: [] }) }, { compose: () => Promise.resolve({ goal: "案の差が結果へどう影響するか確かめる", mode: "inquiry" as const }) });
    const runtime = new AgentRuntime({ destination: "shiro", defaultOutputDestination: "discord", queue: oneShotQueue, harness: { run }, persistence, experienceIntegration: { enqueue }, observationGate: gate, conversationGoalComposer, ids: new SequenceIdGenerator(["event-peer-observed"]), now: () => new Date("2026-11-21T00:00:00.000Z") });
    await runtime.start(new AbortController().signal); await consume?.({ ...observed, id: "message-peer-observed-closure" });
    expect(run).toHaveBeenCalledTimes(1);
    expect(run.mock.calls[0]?.[0].conversation).toEqual({ goal: "案の差が結果へどう影響するか確かめる", mode: "inquiry", status: "candidate" });
    expect(persistence.events).toHaveLength(1);
    expect(persistence.ignoredObservations).toHaveLength(0);
    expect(await persistence.pendingOutbox(10)).toEqual([]);
    expect(enqueued).toHaveLength(1);
    expect(enqueued[0]?.sourceEvent.payload).toMatchObject({ senderKind: "peer", addressing: "observed" });
  });

  it("FR-21, FR-76, FR-90: records a direct peer closure without replying when its Desire is already satisfied", async () => {
    const persistence = new InMemoryRuntimePersistence((event) => { const input = agentCoreInputFixture(); input.run.eventId = event.id; input.run.agentId = event.agentId; input.currentSelf.agentId = event.agentId; input.state.agentId = event.agentId; return input; });
    const run = vi.fn(() => Promise.resolve({ output: { desire: { focus: "予定確認", intention: "rest" as const }, action: { type: "no-external-action" as const, reason: "新しい問いや対象がなく、会話目的は満たされた" } }, toolExecutions: [] }));
    const enqueued: Omit<ExperienceIntegrationInput, "integrationId">[] = [];
    const enqueue = (input: Omit<ExperienceIntegrationInput, "integrationId">): Promise<void> => { enqueued.push(input); return Promise.resolve(); };
    let consume: ((message: MessageEnvelope) => Promise<void>) | undefined;
    const oneShotQueue = { publish: () => Promise.resolve(), subscribe: (_destination: string, next: (message: MessageEnvelope) => Promise<void>) => { consume = next; return Promise.resolve(); } };
    const runtime = new AgentRuntime({ destination: "shiro", defaultOutputDestination: "discord", queue: oneShotQueue, harness: { run }, persistence, experienceIntegration: { enqueue }, conversationGoalComposer: successfulComposer(), ids: new SequenceIdGenerator(["event-peer-direct"]), now: () => new Date("2026-11-21T00:00:00.000Z") });
    await runtime.start(new AbortController().signal);
    await consume?.({ ...observed, id: "message-peer-direct-closure", payload: { ...observed.payload, text: "こちらこそ。それではまた", addressing: "direct" } });
    expect(run).toHaveBeenCalledTimes(1);
    expect(persistence.events).toHaveLength(1);
    expect(persistence.ignoredObservations).toHaveLength(0);
    expect(await persistence.pendingOutbox(10)).toEqual([]);
    expect(enqueued).toHaveLength(1);
    expect(enqueued[0]?.sourceEvent.payload).toMatchObject({ senderKind: "peer", addressing: "direct" });
    expect(enqueued[0]?.result.output.action).toEqual({ type: "no-external-action", reason: "新しい問いや対象がなく、会話目的は満たされた" });
  });

  it("FR-76, FR-88, FR-90, FR-92: replies to the source peer post without a Bot mention", async () => {
    const persistence = new InMemoryRuntimePersistence((event) => { const input = agentCoreInputFixture(); input.run.eventId = event.id; input.run.agentId = event.agentId; input.currentSelf.agentId = event.agentId; input.state.agentId = event.agentId; return input; });
    const run = vi.fn(() => Promise.resolve({ output: { desire: { focus: "akaの新しい問い", intention: "express" as const }, action: { type: "respond" as const, content: "その差は測定方法の違いかもしれない。" } }, toolExecutions: [] }));
    const enqueued: Omit<ExperienceIntegrationInput, "integrationId">[] = [];
    const enqueue = (input: Omit<ExperienceIntegrationInput, "integrationId">): Promise<void> => { enqueued.push(input); return Promise.resolve(); };
    let consume: ((message: MessageEnvelope) => Promise<void>) | undefined;
    const oneShotQueue = { publish: () => Promise.resolve(), subscribe: (_destination: string, next: (message: MessageEnvelope) => Promise<void>) => { consume = next; return Promise.resolve(); } };
    const runtime = new AgentRuntime({ destination: "shiro", defaultOutputDestination: "discord", queue: oneShotQueue, harness: { run }, persistence, experienceIntegration: { enqueue }, conversationGoalComposer: successfulComposer(), ids: new SequenceIdGenerator(["event-peer-direct-question", "outbox-peer-direct-question"]), now: () => new Date("2026-11-21T00:00:00.000Z") });
    await runtime.start(new AbortController().signal);
    await consume?.({ ...observed, id: "message-peer-direct-question", payload: { ...observed.payload, text: "その差は何が原因だと思う？", addressing: "direct", replyContext: { channelId: "channel", messageId: "discord-peer-question" } } });
    const pending = await persistence.pendingOutbox(10);
    expect(run).toHaveBeenCalledTimes(1);
    expect(persistence.ignoredObservations).toHaveLength(0);
    expect(pending).toHaveLength(1);
    expect(pending[0]?.envelope).toMatchObject({ destination: "discord", payload: { type: "agent-response", text: "その差は測定方法の違いかもしれない。", replyContext: { channelId: "channel", messageId: "discord-peer-question" } } });
    expect(pending[0]?.envelope.payload).not.toHaveProperty("peer");
    expect(enqueued).toHaveLength(1);
  });

  it("FR-92: routes recipient user from a peer Event to the owner instead of the peer or channel", async () => {
    const persistence = new InMemoryRuntimePersistence((event) => { const input = agentCoreInputFixture(); input.run.eventId = event.id; input.run.agentId = event.agentId; input.currentSelf.agentId = event.agentId; input.state.agentId = event.agentId; return input; });
    const run = vi.fn(() => Promise.resolve({ output: { desire: { focus: "この話", intention: "connect" as const }, action: { type: "respond" as const, recipient: "user" as const, content: "これ、君はどう思う？" } }, toolExecutions: [] }));
    let consume: ((message: MessageEnvelope) => Promise<void>) | undefined;
    const oneShotQueue = { publish: () => Promise.resolve(), subscribe: (_destination: string, next: (message: MessageEnvelope) => Promise<void>) => { consume = next; return Promise.resolve(); } };
    const runtime = new AgentRuntime({ destination: "shiro", defaultOutputDestination: "discord", ownerDiscordUserId: "owner", queue: oneShotQueue, harness: { run }, persistence, conversationGoalComposer: successfulComposer(), ids: new SequenceIdGenerator(["event-peer-to-owner", "outbox-peer-to-owner"]), now: () => new Date("2026-11-21T00:00:00.000Z") });
    await runtime.start(new AbortController().signal);
    await consume?.({ ...observed, id: "message-peer-to-owner", payload: { ...observed.payload, addressing: "direct", replyContext: { channelId: "channel", messageId: "discord-peer-source" } } });
    const pending = await persistence.pendingOutbox(10);
    expect(pending[0]?.envelope.payload).toMatchObject({ text: "これ、君はどう思う？", user: { discordUserId: "owner" }, replyContext: { channelId: "channel" } });
    expect((pending[0]?.envelope.payload.replyContext as Record<string, unknown>).messageId).toBeUndefined();
    expect(pending[0]?.envelope.payload).not.toHaveProperty("peer");
  });

  it("FR-91: ignores an observed peer post without invoking Agent Core or producing an outbox record", async () => {
    const persistence = new InMemoryRuntimePersistence((event) => { const input = agentCoreInputFixture(); input.run.eventId = event.id; input.run.agentId = event.agentId; input.currentSelf.agentId = event.agentId; input.state.agentId = event.agentId; return input; });
    const run = vi.fn(() => Promise.resolve({ output: { desire: { focus: "respond", intention: "express" as const }, action: { type: "respond" as const, content: "should not run" } }, toolExecutions: [] }));
    const gate = new ObservationGate({ load: () => Promise.resolve({ text: "今日はこの話、もう飽きた", peerName: "aka", self: { disposition: "気まま", story: "自分の寄り道を優先する" }, mood: { updatedAt: "2026-01-01T00:00:00.000Z", levels: { boredom: 8 } }, concerns: [], memories: [] }) }, { decide: () => Promise.resolve({ decision: "ignore" as const, reason: "今の関心と接続しない" }) });
    // Use the public queue contract with a one-shot subscriber.
    let consume: ((message: MessageEnvelope) => Promise<void>) | undefined;
    const oneShotQueue = { publish: () => Promise.resolve(), subscribe: (_destination: string, next: (message: MessageEnvelope) => Promise<void>) => { consume = next; return Promise.resolve(); } };
    const oneShotRuntime = new AgentRuntime({ destination: "shiro", defaultOutputDestination: "discord", queue: oneShotQueue, harness: { run }, persistence, observationGate: gate, ids: new SequenceIdGenerator(["event-ignore"]), now: () => new Date("2026-11-21T00:00:00.000Z") });
    await oneShotRuntime.start(new AbortController().signal); await consume?.(observed);
    expect(run).not.toHaveBeenCalled();
    expect(persistence.events).toHaveLength(1);
    expect(persistence.ignoredObservations).toHaveLength(1);
    expect(await persistence.pendingOutbox(10)).toEqual([]);
  });

  it("FR-91, NFR-21: treats a failed observed-post Gate as an ignored audit record", async () => {
    const persistence = new InMemoryRuntimePersistence((event) => { const input = agentCoreInputFixture(); input.run.eventId = event.id; input.run.agentId = event.agentId; input.currentSelf.agentId = event.agentId; input.state.agentId = event.agentId; return input; });
    const run = vi.fn(() => Promise.resolve({ output: { desire: { focus: "should not run", intention: "express" as const }, action: { type: "respond" as const, content: "should not run" } }, toolExecutions: [] }));
    const gate = new ObservationGate({ load: () => Promise.reject(new Error("provider context unavailable")) }, { decide: () => Promise.resolve({ decision: "engage" as const, reason: "unused" }) });
    let consume: ((message: MessageEnvelope) => Promise<void>) | undefined;
    const oneShotQueue = { publish: () => Promise.resolve(), subscribe: (_destination: string, next: (message: MessageEnvelope) => Promise<void>) => { consume = next; return Promise.resolve(); } };
    const runtime = new AgentRuntime({ destination: "shiro", defaultOutputDestination: "discord", queue: oneShotQueue, harness: { run }, persistence, observationGate: gate, ids: new SequenceIdGenerator(["event-gate-failure"]), now: () => new Date("2026-11-21T00:00:00.000Z") });
    await runtime.start(new AbortController().signal); await consume?.({ ...observed, id: "message-gate-failure" });
    expect(run).not.toHaveBeenCalled();
    expect(persistence.ignoredObservations).toHaveLength(1);
    expect(persistence.ignoredObservations[0]?.gate).toMatchObject({ decision: "ignore", failureReason: "provider context unavailable" });
    expect(await persistence.pendingOutbox(10)).toEqual([]);
  });

  it("FR-91: engages observed posts once and bypasses the Gate for peer/direct", async () => {
    const persistence = new InMemoryRuntimePersistence((event) => { const input = agentCoreInputFixture(); input.run.eventId = event.id; input.run.agentId = event.agentId; input.currentSelf.agentId = event.agentId; input.state.agentId = event.agentId; return input; });
    const gateDecide = vi.fn(() => Promise.resolve({ decision: "engage" as const, reason: "反論したい" }));
    const gate = new ObservationGate({ load: () => Promise.resolve({ text: "投稿", peerName: "aka", self: { disposition: "気まま", story: "自分の寄り道を優先する" }, mood: { updatedAt: "2026-01-01T00:00:00.000Z", levels: { joy: 4 } }, concerns: [], memories: [] }) }, { decide: gateDecide });
    const run = vi.fn(() => Promise.resolve({ output: { desire: { focus: "反論", intention: "challenge" as const }, action: { type: "no-external-action" as const, reason: "test" } }, toolExecutions: [] }));
    let consume: ((message: MessageEnvelope) => Promise<void>) | undefined;
    const oneShotQueue = { publish: () => Promise.resolve(), subscribe: (_destination: string, next: (message: MessageEnvelope) => Promise<void>) => { consume = next; return Promise.resolve(); } };
    const runtime = new AgentRuntime({ destination: "shiro", defaultOutputDestination: "discord", queue: oneShotQueue, harness: { run }, persistence, observationGate: gate, conversationGoalComposer: successfulComposer(), ids: new SequenceIdGenerator(["event-engage", "run-output", "event-direct"]), now: () => new Date("2026-11-21T00:00:00.000Z") });
    await runtime.start(new AbortController().signal); await consume?.(observed);
    await consume?.({ ...observed, id: "message-direct", payload: { ...observed.payload, addressing: "direct" } });
    expect(gateDecide).toHaveBeenCalledTimes(1);
    expect(run).toHaveBeenCalledTimes(2);
    expect(persistence.ignoredObservations).toHaveLength(0);
  });
});
