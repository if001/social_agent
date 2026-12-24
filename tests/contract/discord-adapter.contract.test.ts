import { DiscordAdapter, type DiscordGateway, type DiscordInboundMessage, type DiscordReplyContext } from "../../src/infrastructure/ui/discord-adapter.js";
import type { MessageEnvelope } from "../../src/domain/contracts.js";
import { AddressedFileQueue } from "../../src/infrastructure/queue/addressed-file-queue.js";
import { FixedClock, SequenceIdGenerator } from "../../src/infrastructure/system.js";
import { ResourceScope, temporaryDirectory } from "../../src/testing/resource-scope.js";

class FakeDiscordGateway implements DiscordGateway {
  handler?: (message: DiscordInboundMessage) => Promise<void>; readonly sent: { context: DiscordReplyContext; content: string }[] = []; readonly typing: string[] = []; failures = 0;
  start(handler: (message: DiscordInboundMessage) => Promise<void>, signal: AbortSignal): Promise<void> { this.handler = handler; return new Promise((resolve) => { signal.addEventListener("abort", () => { resolve(); }, { once: true }); }); }
  startTyping(context: DiscordReplyContext): Promise<() => void> { this.typing.push(`start:${context.messageId ?? "none"}`); return Promise.resolve(() => { this.typing.push(`stop:${context.messageId ?? "none"}`); }); }
  send(context: DiscordReplyContext, content: string): Promise<string> { if (this.failures-- > 0) return Promise.reject(new Error("rate limited")); this.sent.push({ context, content }); return Promise.resolve(`discord-output-${String(this.sent.length)}`); }
  receive(message: DiscordInboundMessage): Promise<void> { if (this.handler === undefined) throw new Error("not started"); return this.handler(message); }
}
const eventually = async (assertion: () => void): Promise<void> => { for (let attempt = 0; attempt < 200; attempt += 1) { try { assertion(); return; } catch (error) { if (attempt === 199) throw error; await new Promise((resolve) => setTimeout(resolve, 10)); } } };

describe("Discord UI adapter contract", () => {
  it("FR-1, FR-90: normalizes human direct and allowlisted peer direct/observed input once", async () => {
    const scope = new ResourceScope(); const root = await temporaryDirectory(scope); const queue = new AddressedFileQueue(root, { now: () => new Date("2026-01-01T00:00:00Z") }); const gateway = new FakeDiscordGateway(); const adapter = new DiscordAdapter({ gateway, queue, clock: new FixedClock(new Date("2026-01-01T00:00:00Z")), ids: new SequenceIdGenerator([]), agentId: "agent-a", botUserId: "bot-a", ownerIds: new Set(["owner"]), peerDiscordUserIds: new Set(["bot-b"]), guildIds: new Set(["guild"]), channelIds: new Set(["channel"]) }); const controller = new AbortController(); const inbound = adapter.startInbound(controller.signal);
    const base = { id: "42", authorId: "owner", isBot: false, guildId: "guild", channelId: "channel", threadId: "thread", content: "<@bot-a> hello", createdAt: new Date("2026-01-01T00:00:00Z") };
    await gateway.receive({ ...base, id: "ignored-owner", authorId: "other" }); await gateway.receive({ ...base, id: "ignored-no-mention", content: "hello" }); await gateway.receive({ ...base, id: "ignored-other-mention", content: "<@bot-b> hello" }); await gateway.receive({ ...base, id: "ignored-self", authorId: "bot-a", isBot: true }); await gateway.receive({ ...base, id: "ignored-unconfigured-peer", authorId: "bot-unknown", isBot: true }); await gateway.receive(base); await gateway.receive(base);
    await gateway.receive({ ...base, id: "43", authorId: "bot-b", isBot: true, content: "<@!bot-a> from peer" });
    await gateway.receive({ ...base, id: "44", authorId: "bot-b", isBot: true, content: "thinking aloud" });
    const messages: Array<{ payload: Record<string, unknown> }> = []; const consumeController = new AbortController(); const consuming = queue.subscribe("agent-a", (message) => { messages.push(message); if (messages.length === 3) consumeController.abort(); return Promise.resolve(); }, consumeController.signal); await consuming;
    expect(messages).toMatchObject([{ id: "discord:42", replyTo: "discord", payload: { type: "message-received", senderKind: "human", addressing: "direct", text: "hello", replyContext: { channelId: "channel", threadId: "thread", messageId: "42" } } }, { id: "discord:43", payload: { type: "message-received", senderKind: "peer", addressing: "direct", text: "from peer" } }, { id: "discord:44", payload: { type: "message-received", senderKind: "peer", addressing: "observed", text: "thinking aloud" } }]); controller.abort(); await inbound; await scope.close();
  });
  it("FR-90: carries the current addressee and parent addressee without IDs", async () => {
    const scope = new ResourceScope(); const root = await temporaryDirectory(scope); const queue = new AddressedFileQueue(root, { now: () => new Date("2026-01-01T00:00:00Z") }); const gateway = new FakeDiscordGateway();
    const adapter = new DiscordAdapter({ gateway, queue, clock: new FixedClock(new Date("2026-01-01T00:00:00Z")), ids: new SequenceIdGenerator([]), agentId: "agent-a", botUserId: "bot-a", ownerIds: new Set(["owner"]), peerDiscordUserIds: new Set(["bot-b"]), guildIds: new Set(["guild"]), channelIds: new Set(["channel"]) }); const controller = new AbortController(); const inbound = adapter.startInbound(controller.signal);
    const base = { guildId: "guild", channelId: "channel", content: "本文", createdAt: new Date("2026-01-01T00:00:00Z") };
    await gateway.receive({ ...base, id: "peer-normal", authorId: "bot-b", isBot: true, mentionedUserIds: ["owner"] });
    await gateway.receive({ ...base, id: "peer-reply", authorId: "bot-b", isBot: true, referencedMessageId: "bot-a-message", referencedMessage: { authorId: "bot-a", isBot: true, mentionedUserIds: ["owner"] } });
    const received: MessageEnvelope[] = []; const consume = new AbortController(); await queue.subscribe("agent-a", (message) => { received.push(message); if (received.length === 2) consume.abort(); return Promise.resolve(); }, consume.signal);
    expect(received[0]?.payload).toMatchObject({ addressedTo: "user", senderKind: "peer" });
    expect(received[0]?.payload).not.toHaveProperty("replyTo");
    expect(received[1]?.payload).toMatchObject({ addressedTo: "self", replyTo: { speakerName: "自分", addressedTo: "user" } });
    const social = received.map(({ payload }) => ({ addressedTo: "addressedTo" in payload ? payload.addressedTo : undefined, replyTo: "replyTo" in payload ? payload.replyTo : undefined }));
    expect(JSON.stringify(social)).not.toContain("bot-a");
    expect(JSON.stringify(social)).not.toContain("bot-b");
    controller.abort(); await inbound; await scope.close();
  });
  it("FR-94: routes a persisted human or peer reply directly to its Conversation without requiring a mention", async () => {
    const scope = new ResourceScope(); const root = await temporaryDirectory(scope); const queue = new AddressedFileQueue(root, { now: () => new Date("2026-01-01T00:00:00Z") }); const gateway = new FakeDiscordGateway();
    const repository = { resolve: (_agentId: string, messageId: string) => Promise.resolve(messageId === "own-output" ? { correlationId: "conversation-1", conversationId: "conversation-1" } : messageId === "persisted-monologue" ? { correlationId: "monologue-correlation" } : undefined), registerOutbound: () => Promise.resolve() };
    const adapter = new DiscordAdapter({ gateway, queue, clock: new FixedClock(new Date("2026-01-01T00:00:00Z")), ids: new SequenceIdGenerator([]), agentId: "agent-a", botUserId: "bot-a", ownerIds: new Set(["owner"]), peerDiscordUserIds: new Set(["bot-b"]), guildIds: new Set(["guild"]), channelIds: new Set(["channel"]), conversationRepository: repository }); const controller = new AbortController(); const inbound = adapter.startInbound(controller.signal);
    const base = { guildId: "guild", channelId: "channel", referencedMessageId: "own-output", content: "続きです", createdAt: new Date("2026-01-01T00:00:00Z") };
    await gateway.receive({ ...base, id: "human-reply", authorId: "owner", isBot: false }); await gateway.receive({ ...base, id: "peer-reply", authorId: "bot-b", isBot: true }); await gateway.receive({ ...base, id: "monologue-reply", referencedMessageId: "persisted-monologue", authorId: "owner", isBot: false });
    const received: MessageEnvelope[] = []; const consume = new AbortController(); const consuming = queue.subscribe("agent-a", (message) => { received.push(message); if (received.length === 3) consume.abort(); return Promise.resolve(); }, consume.signal); await consuming;
    expect(received.map(({ correlationId, payload }) => ({ correlationId, senderKind: "senderKind" in payload ? payload.senderKind : undefined, addressing: "addressing" in payload ? payload.addressing : undefined }))).toEqual(expect.arrayContaining([
      { correlationId: "conversation-1", senderKind: "human", addressing: "direct" },
      { correlationId: "conversation-1", senderKind: "peer", addressing: "direct" },
      { correlationId: "monologue-correlation", senderKind: "human", addressing: "direct" }
    ]));
    const continued = received.find(({ correlationId }) => correlationId === "conversation-1");
    expect(continued?.payload).toMatchObject({ replyContext: { messageId: "human-reply", referencedMessageId: "own-output" } });
    controller.abort(); await inbound; await scope.close();
  });
  it("FR-125: accepts a human reply to an inactive Conversation message without a mention and passes the human flag", async () => {
    const scope = new ResourceScope(); const root = await temporaryDirectory(scope); const queue = new AddressedFileQueue(root, { now: () => new Date("2026-01-01T00:00:00Z") }); const gateway = new FakeDiscordGateway();
    const resolves: unknown[][] = [];
    const repository = { resolve: (agentId: string, messageId: string, fromHuman?: boolean) => { resolves.push([agentId, messageId, fromHuman]); return Promise.resolve(messageId === "inactive-target" && fromHuman === true ? { correlationId: "inactive-correlation", conversationId: "inactive-conversation" } : undefined); }, registerOutbound: () => Promise.resolve() };
    const adapter = new DiscordAdapter({ gateway, queue, clock: new FixedClock(new Date("2026-01-01T00:00:00Z")), ids: new SequenceIdGenerator([]), agentId: "agent-a", botUserId: "bot-a", ownerIds: new Set(["owner"]), guildIds: new Set(["guild"]), channelIds: new Set(["channel"]), conversationRepository: repository }); const controller = new AbortController(); const inbound = adapter.startInbound(controller.signal);

    await gateway.receive({ id: "inactive-human-reply", authorId: "owner", isBot: false, guildId: "guild", channelId: "channel", referencedMessageId: "inactive-target", content: "メンションなしの返信", createdAt: new Date("2026-01-01T00:00:00Z") });
    const received: MessageEnvelope[] = []; const consume = new AbortController(); const consuming = queue.subscribe("agent-a", (message) => { received.push(message); consume.abort(); return Promise.resolve(); }, consume.signal); await consuming;

    expect(resolves).toEqual([["agent-a", "inactive-target", true]]);
    expect(received[0]).toMatchObject({ correlationId: "inactive-correlation", payload: { senderKind: "human", addressing: "direct", replyContext: { referencedMessageId: "inactive-target" } } });
    controller.abort(); await inbound; await scope.close();
  });
  it("NFR-12, AC-27: records an outbound reply's Discord parent and source Run for the Conversation audit", async () => {
    const scope = new ResourceScope(); const root = await temporaryDirectory(scope); const queue = new AddressedFileQueue(root, { now: () => new Date("2026-01-01T00:00:00Z") }); const gateway = new FakeDiscordGateway();
    const calls: unknown[][] = []; const repository = { resolve: () => Promise.resolve(undefined), registerOutbound: (...args: unknown[]) => { calls.push(args); return Promise.resolve(); } };
    const adapter = new DiscordAdapter({ gateway, queue, clock: new FixedClock(new Date("2026-01-01T00:00:00Z")), ids: new SequenceIdGenerator([]), agentId: "agent-a", botUserId: "bot-a", ownerIds: new Set(["owner"]), guildIds: new Set(["guild"]), channelIds: new Set(["channel"]), conversationRepository: repository });
    await queue.publish({ id: "outbound", destination: "discord", source: "agent-a", correlationId: "conversation-1", sentAt: "2026-01-01T00:00:00Z", availableAt: "2026-01-01T00:00:00Z", expiresAt: "2026-01-02T00:00:00Z", attempt: 0, payload: { type: "agent-response", text: "reply", action: { id: "run-1", type: "respond" }, replyContext: { channelId: "channel", messageId: "parent-1" } } });
    const controller = new AbortController(); const outbound = adapter.startOutbound(controller.signal); await eventually(() => { expect(calls).toEqual([["agent-a", "discord-output-1", "conversation-1", "parent-1", "run-1"]]); }); controller.abort(); await outbound; await scope.close();
  });
  it("NFR-9: retries outbound failures without ack and preserves thread reply", async () => {
    const scope = new ResourceScope(); const root = await temporaryDirectory(scope); const queue = new AddressedFileQueue(root, { retryDelayMs: () => 0, now: () => new Date("2026-01-01T00:00:00Z") }); const gateway = new FakeDiscordGateway(); gateway.failures = 1; const adapter = new DiscordAdapter({ gateway, queue, clock: new FixedClock(new Date("2026-01-01T00:00:00Z")), ids: new SequenceIdGenerator([]), agentId: "agent-a", botUserId: "bot-a", ownerIds: new Set(["owner"]), guildIds: new Set(["guild"]), channelIds: new Set(["channel"]) });
    const controller = new AbortController(); const inbound = adapter.startInbound(controller.signal);
    await gateway.receive({ id: "42", authorId: "owner", isBot: false, guildId: "guild", channelId: "channel", threadId: "thread", content: "<@bot-a> hello", createdAt: new Date("2026-01-01T00:00:00Z") });
    const initial = new AbortController(); await queue.subscribe("agent-a", () => { initial.abort(); return Promise.resolve(); }, initial.signal);
    await queue.publish({ id: "output", destination: "discord", source: "agent-a", correlationId: "conversation", causationId: "run-42", sentAt: "2026-01-01T00:00:00Z", availableAt: "2026-01-01T00:00:00Z", expiresAt: "2026-01-02T00:00:00Z", attempt: 0, payload: { type: "agent-response", text: "reply", action: { id: "run-42", type: "respond" }, replyContext: { channelId: "channel", threadId: "thread", messageId: "42" } } });
    const outbound = adapter.startOutbound(controller.signal); await eventually(() => { expect(gateway.sent).toHaveLength(1); }); expect(gateway.sent[0]).toMatchObject({ context: { threadId: "thread", messageId: "42" }, content: "reply" });
    expect(gateway.typing).toEqual(["start:42", "stop:42"]);
    await gateway.receive({ id: "43", authorId: "owner", isBot: false, guildId: "guild", channelId: "channel", referencedMessageId: "discord-output-1", content: "<@bot-a> understood", createdAt: new Date("2026-01-01T00:00:01Z") });
    const results: string[] = []; const consume = new AbortController(); await queue.subscribe("agent-a", (message) => { results.push(message.causationId ?? ""); consume.abort(); return Promise.resolve(); }, consume.signal); expect(results).toEqual(["run-42"]);
    controller.abort(); await Promise.all([inbound, outbound]); await scope.close();
  });
  it("FR-88, NFR-10: restores correlation only for an allowlisted peer reply to this Bot's live Discord post", async () => {
    const scope = new ResourceScope(); const root = await temporaryDirectory(scope); const now = new Date("2026-01-01T00:00:00Z"); const queue = new AddressedFileQueue(root, { now: () => now }); const gateway = new FakeDiscordGateway(); const adapter = new DiscordAdapter({ gateway, queue, clock: { now: () => now }, ids: new SequenceIdGenerator([]), agentId: "agent-a", botUserId: "bot-a", ownerIds: new Set(["owner"]), peerDiscordUserIds: new Set(["bot-b"]), guildIds: new Set(["guild"]), channelIds: new Set(["channel"]) }); const controller = new AbortController(); const inbound = adapter.startInbound(controller.signal); const outbound = adapter.startOutbound(controller.signal);
    await queue.publish({ id: "peer-chain-output", destination: "discord", source: "agent-a", correlationId: "peer-chain", causationId: "run-chain", sentAt: now.toISOString(), availableAt: now.toISOString(), expiresAt: "2026-01-01T00:01:00Z", attempt: 0, payload: { type: "agent-response", text: "look", action: { id: "run-chain", type: "respond" }, replyContext: { channelId: "channel" } } });
    await eventually(() => { expect(gateway.sent).toHaveLength(1); });
    await gateway.receive({ id: "peer-chain-reply", authorId: "bot-b", isBot: true, guildId: "guild", channelId: "channel", referencedMessageId: "discord-output-1", content: "<@bot-a> その違いは何？", createdAt: now });
    const received: MessageEnvelope[] = []; const consume = new AbortController(); await queue.subscribe("agent-a", (message) => { received.push(message); consume.abort(); return Promise.resolve(); }, consume.signal);
    expect(received).toMatchObject([{ correlationId: "peer-chain", causationId: "run-chain" }]);
    controller.abort(); await Promise.all([inbound, outbound]); await scope.close();
  });
  it("FR-88, NFR-10: treats an expired or untracked Discord reply as a fresh ingress", async () => {
    const scope = new ResourceScope(); const root = await temporaryDirectory(scope); let now = new Date("2026-01-01T00:00:00Z"); const queue = new AddressedFileQueue(root, { now: () => now }); const gateway = new FakeDiscordGateway(); const adapter = new DiscordAdapter({ gateway, queue, clock: { now: () => now }, ids: new SequenceIdGenerator([]), agentId: "agent-a", botUserId: "bot-a", ownerIds: new Set(["owner"]), peerDiscordUserIds: new Set(["bot-b"]), guildIds: new Set(["guild"]), channelIds: new Set(["channel"]) }); const controller = new AbortController(); const inbound = adapter.startInbound(controller.signal); const outbound = adapter.startOutbound(controller.signal);
    await queue.publish({ id: "expired-output", destination: "discord", source: "agent-a", correlationId: "expired-chain", causationId: "run-expired", sentAt: now.toISOString(), availableAt: now.toISOString(), expiresAt: "2026-01-01T00:00:01Z", attempt: 0, payload: { type: "agent-response", text: "look", action: { id: "run-expired", type: "respond" }, replyContext: { channelId: "channel" } } });
    await eventually(() => { expect(gateway.sent).toHaveLength(1); }); now = new Date("2026-01-01T00:00:02Z");
    await gateway.receive({ id: "expired-reply", authorId: "bot-b", isBot: true, guildId: "guild", channelId: "channel", referencedMessageId: "discord-output-1", content: "<@bot-a> 続きは？", createdAt: now });
    const received: MessageEnvelope[] = []; const consume = new AbortController(); await queue.subscribe("agent-a", (message) => { received.push(message); consume.abort(); return Promise.resolve(); }, consume.signal);
    expect(received).toMatchObject([{}]);
    expect(received[0]?.correlationId).toBeUndefined(); expect(received[0]?.causationId).toBeUndefined();
    controller.abort(); await Promise.all([inbound, outbound]); await scope.close();
  });
  it("FR-88, NFR-10: treats a peer reply to an untracked Discord message as a fresh ingress", async () => {
    const scope = new ResourceScope(); const root = await temporaryDirectory(scope); const now = new Date("2026-01-01T00:00:00Z"); const queue = new AddressedFileQueue(root, { now: () => now }); const gateway = new FakeDiscordGateway(); const adapter = new DiscordAdapter({ gateway, queue, clock: { now: () => now }, ids: new SequenceIdGenerator([]), agentId: "agent-a", botUserId: "bot-a", ownerIds: new Set(["owner"]), peerDiscordUserIds: new Set(["bot-b"]), guildIds: new Set(["guild"]), channelIds: new Set(["channel"]) }); const controller = new AbortController(); const inbound = adapter.startInbound(controller.signal);
    await gateway.receive({ id: "untracked-reply", authorId: "bot-b", isBot: true, guildId: "guild", channelId: "channel", referencedMessageId: "not-this-bot-output", content: "<@bot-a> これは新しい話", createdAt: now });
    const received: MessageEnvelope[] = []; const consume = new AbortController(); await queue.subscribe("agent-a", (message) => { received.push(message); consume.abort(); return Promise.resolve(); }, consume.signal);
    expect(received).toMatchObject([{}]);
    expect(received[0]?.correlationId).toBeUndefined(); expect(received[0]?.causationId).toBeUndefined();
    controller.abort(); await inbound; await scope.close();
  });
  it("FR-19: posts an autonomous response to a configured channel without requiring a source message", async () => {
    const scope = new ResourceScope(); const root = await temporaryDirectory(scope); const queue = new AddressedFileQueue(root, { now: () => new Date("2026-01-01T00:00:00Z") }); const gateway = new FakeDiscordGateway(); const adapter = new DiscordAdapter({ gateway, queue, clock: new FixedClock(new Date("2026-01-01T00:00:00Z")), ids: new SequenceIdGenerator([]), agentId: "agent-a", botUserId: "bot-a", ownerIds: new Set(["owner"]), guildIds: new Set(["guild"]), channelIds: new Set(["channel"]) });
    await queue.publish({ id: "autonomous-output", destination: "discord", source: "agent-a", sentAt: "2026-01-01T00:00:00Z", availableAt: "2026-01-01T00:00:00Z", expiresAt: "2026-01-02T00:00:00Z", attempt: 0, payload: { type: "agent-response", text: "autonomous update", autonomous: true, replyContext: { channelId: "channel" } } });
    const controller = new AbortController(); const outbound = adapter.startOutbound(controller.signal); await eventually(() => { expect(gateway.sent).toEqual([{ context: { channelId: "channel" }, content: "autonomous update" }]); }); controller.abort(); await outbound; await scope.close();
  });
  it("FR-76, FR-88, FR-92: mentions one allowlisted peer only when an autonomous peer initiation has no reply anchor", async () => {
    const scope = new ResourceScope(); const root = await temporaryDirectory(scope); const queue = new AddressedFileQueue(root, { now: () => new Date("2026-01-01T00:00:00Z") }); const gateway = new FakeDiscordGateway(); const adapter = new DiscordAdapter({ gateway, queue, clock: new FixedClock(new Date("2026-01-01T00:00:00Z")), ids: new SequenceIdGenerator([]), agentId: "agent-a", botUserId: "bot-a", ownerIds: new Set(["owner"]), peers: [{ agentId: "agent-b", displayName: "B", discordUserId: "bot-b", channelId: "channel" }], guildIds: new Set(["guild"]), channelIds: new Set(["channel"]) });
    await queue.publish({ id: "peer-output", destination: "discord", source: "agent-a", sentAt: "2026-01-01T00:00:00Z", availableAt: "2026-01-01T00:00:00Z", expiresAt: "2026-01-02T00:00:00Z", attempt: 0, payload: { type: "agent-response", text: "look", autonomous: true, peer: { agentId: "agent-b", discordUserId: "bot-b" }, replyContext: { channelId: "channel" } } });
    const controller = new AbortController(); const outbound = adapter.startOutbound(controller.signal); await eventually(() => { expect(gateway.sent).toEqual([{ context: { channelId: "channel" }, content: "<@bot-b> look" }]); }); controller.abort(); await outbound; await scope.close();
  });
  it("FR-92: mentions only the configured owner for an explicit user recipient", async () => {
    const scope = new ResourceScope(); const root = await temporaryDirectory(scope); const queue = new AddressedFileQueue(root, { now: () => new Date("2026-01-01T00:00:00Z") }); const gateway = new FakeDiscordGateway(); const adapter = new DiscordAdapter({ gateway, queue, clock: new FixedClock(new Date("2026-01-01T00:00:00Z")), ids: new SequenceIdGenerator([]), agentId: "agent-a", botUserId: "bot-a", ownerIds: new Set(["owner"]), peerDiscordUserIds: new Set(["bot-b"]), guildIds: new Set(["guild"]), channelIds: new Set(["channel"]) });
    await queue.publish({ id: "owner-output", destination: "discord", source: "agent-a", sentAt: "2026-01-01T00:00:00Z", availableAt: "2026-01-01T00:00:00Z", expiresAt: "2026-01-02T00:00:00Z", attempt: 0, payload: { type: "agent-response", text: "what do you think?", user: { discordUserId: "owner" }, replyContext: { channelId: "channel" } } });
    const controller = new AbortController(); const outbound = adapter.startOutbound(controller.signal); await eventually(() => { expect(gateway.sent).toEqual([{ context: { channelId: "channel" }, content: "<@owner> what do you think?" }]); }); controller.abort(); await outbound; await scope.close();
  });
});
