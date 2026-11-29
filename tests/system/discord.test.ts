import { AgentRuntime, OutboxDispatcher } from "../../src/application/agent-runtime.js";
import { ConversationGoalComposer } from "../../src/application/conversation-goal.js";
import { ObservationGate } from "../../src/application/observation-gate.js";
import { ScriptedAgentHarness } from "../../src/application/scripted-agent-harness.js";
import { DiscordAdapter, type DiscordGateway, type DiscordInboundMessage, type DiscordReplyContext } from "../../src/infrastructure/ui/discord-adapter.js";
import { TerminalAdapter } from "../../src/infrastructure/ui/terminal-adapter.js";
import { AddressedFileQueue } from "../../src/infrastructure/queue/addressed-file-queue.js";
import { FixedClock, SequenceIdGenerator } from "../../src/infrastructure/system.js";
import { InMemoryRuntimePersistence } from "../../src/testing/in-memory-runtime-persistence.js";
import { agentCoreInputFixture } from "../../src/testing/contract-fixtures.js";
import { ResourceScope, temporaryDirectory } from "../../src/testing/resource-scope.js";

class Gateway implements DiscordGateway {
  handler?: (message: DiscordInboundMessage) => Promise<void>; readonly sent: string[] = []; readonly contexts: DiscordReplyContext[] = [];
  start(handler: (message: DiscordInboundMessage) => Promise<void>, signal: AbortSignal): Promise<void> { this.handler = handler; return new Promise((resolve) => { signal.addEventListener("abort", () => { resolve(); }, { once: true }); }); }
  startTyping(): Promise<() => void> { return Promise.resolve(() => undefined); }
  send(context: DiscordReplyContext, content: string): Promise<string> { this.contexts.push(context); this.sent.push(content); return Promise.resolve(`discord-output-${String(this.sent.length)}`); }
}
const eventually = async (assertion: () => void): Promise<void> => { for (let attempt = 0; attempt < 200; attempt += 1) { try { assertion(); return; } catch (error) { if (attempt === 199) throw error; await new Promise((resolve) => setTimeout(resolve, 10)); } } };
const conversationGoalComposer = () => new ConversationGoalComposer({ load: () => Promise.resolve({ text: "投稿", peerName: "user", self: { disposition: "気まま", story: "寄り道する" }, mood: { updatedAt: "2026-01-01T00:00:00.000Z", levels: {} }, concerns: [], memories: [] }) }, { compose: () => Promise.resolve({ goal: "投稿の意味を確かめる", mode: "inquiry" as const }) });
const observationGate = () => new ObservationGate({ load: () => Promise.resolve({ text: "投稿", peerName: "agent-b", self: { disposition: "気まま", story: "寄り道する" }, mood: { updatedAt: "2026-01-01T00:00:00.000Z", levels: {} }, concerns: [], memories: [] }) }, { decide: () => Promise.resolve({ decision: "engage" as const, reason: "少し気になる" }) });

describe("ST-02 Discord round trip", () => {
  it("FR-1: uses the same agent state for Terminal and Discord", async () => {
    const scope = new ResourceScope(); const root = await temporaryDirectory(scope); const clock = new FixedClock(new Date("2026-01-01T00:00:00Z")); const queue = new AddressedFileQueue(root, { now: () => clock.now() }); const gateway = new Gateway();
    const persistence = new InMemoryRuntimePersistence((event) => { const input = agentCoreInputFixture(); input.run.eventId = event.id; return input; }); const harness = new ScriptedAgentHarness([{ desire: { focus: "this event", intention: "express" }, action: { type: "respond", content: "terminal reply" } }, { desire: { focus: "this event", intention: "express" }, action: { type: "respond", content: "discord reply" } }]);
    const runtime = new AgentRuntime({ destination: "agent-a", defaultOutputDestination: "terminal", queue, harness, persistence, conversationGoalComposer: conversationGoalComposer(), ids: new SequenceIdGenerator(["event-1", "output-1", "event-2", "output-2"]), now: () => clock.now() }); const terminal = new TerminalAdapter(queue, clock, new SequenceIdGenerator(["terminal-input"])); const discord = new DiscordAdapter({ gateway, queue, clock, ids: new SequenceIdGenerator([]), agentId: "agent-a", botUserId: "bot-a", ownerIds: new Set(["owner"]), guildIds: new Set(["guild"]), channelIds: new Set(["channel"]) });
    const controller = new AbortController(); const running = runtime.start(controller.signal); const inbound = discord.startInbound(controller.signal); const outbound = discord.startOutbound(controller.signal);
    await terminal.send("agent-a", "first"); await eventually(() => { expect(persistence.events).toHaveLength(1); }); await new OutboxDispatcher(persistence, queue).dispatch();
    await gateway.handler?.({ id: "discord-input", authorId: "owner", isBot: false, guildId: "guild", channelId: "channel", content: "<@bot-a> second", createdAt: clock.now() }); await eventually(() => { expect(persistence.events).toHaveLength(2); }); await new OutboxDispatcher(persistence, queue).dispatch(); await eventually(() => { expect(gateway.sent).toEqual(["discord reply"]); });
    expect(persistence.events.map(({ agentId }) => agentId)).toEqual(["agent-a", "agent-a"]); controller.abort(); await Promise.all([running, inbound, outbound]); await scope.close();
  });

  it("FR-1: routes human and bot messages only to the mentioned bot", async () => {
    const scope = new ResourceScope(); const root = await temporaryDirectory(scope); const clock = new FixedClock(new Date("2026-01-01T00:00:00Z")); const queue = new AddressedFileQueue(root, { now: () => clock.now() });
    const gatewayA = new Gateway(); const gatewayB = new Gateway();
    const common = { queue, clock, ids: new SequenceIdGenerator([]), ownerIds: new Set(["owner"]), guildIds: new Set(["guild"]), channelIds: new Set(["channel"]) };
    const adapterA = new DiscordAdapter({ ...common, gateway: gatewayA, agentId: "agent-a", botUserId: "bot-a", peerDiscordUserIds: new Set(["bot-b"]), queueDestination: "discord:a" });
    const adapterB = new DiscordAdapter({ ...common, gateway: gatewayB, agentId: "agent-b", botUserId: "bot-b", peerDiscordUserIds: new Set(["bot-a"]), queueDestination: "discord:b" });
    const controller = new AbortController(); const inboundA = adapterA.startInbound(controller.signal); const inboundB = adapterB.startInbound(controller.signal);
    const humanMessage = { id: "human-a", authorId: "owner", isBot: false, guildId: "guild", channelId: "channel", content: "<@bot-a> hello A", createdAt: clock.now() };
    const botMessage = { id: "bot-a-to-b", authorId: "bot-a", isBot: true, guildId: "guild", channelId: "channel", content: "<@bot-b> hello B", createdAt: clock.now() };
    const noMention = { id: "silent", authorId: "owner", isBot: false, guildId: "guild", channelId: "channel", content: "hello everyone", createdAt: clock.now() };
    await Promise.all([gatewayA.handler?.(humanMessage), gatewayB.handler?.(humanMessage), gatewayA.handler?.(botMessage), gatewayB.handler?.(botMessage), gatewayA.handler?.(noMention), gatewayB.handler?.(noMention)]);
    const receivedA: string[] = []; const receivedB: string[] = []; const consumeA = new AbortController(); const consumeB = new AbortController();
    await Promise.all([
      queue.subscribe("agent-a", (message) => { receivedA.push(String(message.payload.text)); consumeA.abort(); return Promise.resolve(); }, consumeA.signal),
      queue.subscribe("agent-b", (message) => { receivedB.push(String(message.payload.text)); consumeB.abort(); return Promise.resolve(); }, consumeB.signal)
    ]);
    expect(receivedA).toEqual(["hello A"]); expect(receivedB).toEqual(["hello B"]);
    controller.abort(); await Promise.all([inboundA, inboundB]); await scope.close();
  });

  it("FR-88, FR-92: derives a peer observation reply from the Event and permits one explicit channel recipient", async () => {
    const scope = new ResourceScope(); const root = await temporaryDirectory(scope); const clock = new FixedClock(new Date("2026-01-01T00:00:00Z")); const queue = new AddressedFileQueue(root, { now: () => clock.now() }); const gateway = new Gateway();
    const persistence = new InMemoryRuntimePersistence((event) => { const input = agentCoreInputFixture(); input.run.eventId = event.id; return input; });
    const harness = new ScriptedAgentHarness([
      { desire: { focus: "その話題", intention: "express" }, action: { type: "respond", content: "その話題、ぼくも気になった", recipient: "channel" } },
      { desire: { focus: "投稿", intention: "express" }, action: { type: "respond", content: "そこは僕も同意する" } }
    ]);
    const runtime = new AgentRuntime({ destination: "agent-a", defaultOutputDestination: "discord", queue, harness, persistence, observationGate: observationGate(), conversationGoalComposer: conversationGoalComposer(), ids: new SequenceIdGenerator(["event-1", "output-1", "event-2", "output-2"]), now: () => clock.now() });
    const discord = new DiscordAdapter({ gateway, queue, clock, ids: new SequenceIdGenerator([]), agentId: "agent-a", botUserId: "bot-a", ownerIds: new Set(["owner"]), peerDiscordUserIds: new Set(["bot-b"]), guildIds: new Set(["guild"]), channelIds: new Set(["channel"]) });
    const controller = new AbortController(); const running = runtime.start(controller.signal); const inbound = discord.startInbound(controller.signal); const outbound = discord.startOutbound(controller.signal);
    await gateway.handler?.({ id: "peer-observed-1", authorId: "bot-b", isBot: true, guildId: "guild", channelId: "channel", content: "thinking aloud", createdAt: clock.now() });
    await eventually(() => { expect(persistence.events).toHaveLength(1); }); await new OutboxDispatcher(persistence, queue).dispatch(); await eventually(() => { expect(gateway.sent).toEqual(["その話題、ぼくも気になった"]); });
    expect(gateway.contexts[0]).toEqual({ channelId: "channel" });
    await gateway.handler?.({ id: "peer-observed-2", authorId: "bot-b", isBot: true, guildId: "guild", channelId: "channel", threadId: "thread", content: "another thought", createdAt: clock.now() });
    await eventually(() => { expect(persistence.events).toHaveLength(2); }); await new OutboxDispatcher(persistence, queue).dispatch(); await eventually(() => { expect(gateway.sent).toEqual(["その話題、ぼくも気になった", "そこは僕も同意する"]); });
    expect(gateway.contexts[1]).toEqual({ channelId: "channel", threadId: "thread", messageId: "peer-observed-2" });
    controller.abort(); await Promise.all([running, inbound, outbound]); await scope.close();
  });
});
