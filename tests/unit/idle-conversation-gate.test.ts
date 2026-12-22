import { describe, expect, it } from "vitest";

import { IdleConversationGate, type IdleConversationModel } from "../../src/application/idle-conversation-gate.js";
import { idleConversationGatePayload } from "../../src/infrastructure/agent/idle-conversation-gate-model.js";
import { agentCoreInputFixture } from "../../src/testing/contract-fixtures.js";

const candidate = { peerName: "aka", lastMessage: { sender: "counterpart" as const, content: "どう思う？" }, lastActivityAt: "2026-01-01T00:00:00Z", remainingTurns: 14, burstRemaining: 4 };
const peers = [{ agentId: "aka", displayName: "aka", discordUserId: "discord-aka", channelId: "channel" }];
const model = (decision: unknown): IdleConversationModel => ({ decide: () => Promise.resolve(decision as never) });
const readers = (candidates: readonly (typeof candidate)[]) => ({ resumableConversations: () => Promise.resolve(candidates), activePeerAgentIds: () => Promise.resolve([]) });

describe("IdleConversationGate", () => {
  it("FR-9: limits the idle Gate emotion view to eight episodes", () => {
    const input = agentCoreInputFixture();
    input.emotionEpisodes = Array.from({ length: 13 }, (_, index) => ({
      id: `episode-${String(index)}`, agentId: input.run.agentId, emotion: "curiosity", targetKind: "event", targetLabel: `event-${String(index)}`,
      sourceKinds: ["self"], intensity: 40, status: "active", origin: "runtime", createdAt: input.run.occurredAt, updatedAt: input.run.occurredAt
    }));
    expect(idleConversationGatePayload(input, [], [], []).emotions).toHaveLength(8);
  });

  it("FR-9: hides the original target label of residual emotions from the gate", () => {
    const input = agentCoreInputFixture();
    input.emotionEpisodes = [
      { id: "e1", agentId: input.run.agentId, emotion: "anger", targetKind: "subject", targetLabel: "現在の相手", sourceKinds: ["external"], intensity: 80, status: "active", origin: "runtime", createdAt: input.run.occurredAt, updatedAt: input.run.occurredAt },
      { id: "e2", agentId: input.run.agentId, emotion: "sadness", targetKind: "subject", targetLabel: "古い対象", sourceKinds: ["external"], intensity: 60, status: "residual", origin: "runtime", createdAt: input.run.occurredAt, updatedAt: input.run.occurredAt }
    ];
    const emotions = idleConversationGatePayload(input, [], [], []);
    expect(emotions.emotions).toContain("sadness:residual:60");
    expect(emotions.emotions.join(" ")).not.toContain("古い対象");
  });

  it("AC-32, FR-126: resolves a resume candidate by index", async () => {
    const gate = new IdleConversationGate(model({ decision: "resume", candidateIndex: 1, reason: "続きがある" }), undefined, readers([candidate]));
    await expect(gate.decide(agentCoreInputFixture(), peers, new AbortController().signal)).resolves.toMatchObject({ decision: { decision: "resume" }, candidate });
  });

  it("AC-32, FR-126: rejects an out-of-range resume index", async () => {
    const gate = new IdleConversationGate(model({ decision: "resume", candidateIndex: 2, reason: "続きがある" }), undefined, readers([candidate]));
    await expect(gate.decide(agentCoreInputFixture(), peers, new AbortController().signal)).resolves.toMatchObject({ decision: { decision: "ignore" } });
  });

  it("AC-32, FR-126: sends the last message sender and content without legacy inbound/outbound fields", () => {
    const payload = idleConversationGatePayload(agentCoreInputFixture(), [candidate], peers, []);
    expect(payload.resumableConversations).toEqual([candidate]);
    expect(payload.resumableConversations[0]).not.toHaveProperty("lastInbound");
    expect(payload.resumableConversations[0]).not.toHaveProperty("lastOutbound");
  });

  it("AC-32, FR-126: resolves an initiate peer by display name", async () => {
    const gate = new IdleConversationGate(model({ decision: "initiate", peerName: "aka", reason: "話したい" }), undefined, readers([]));
    await expect(gate.decide(agentCoreInputFixture(), peers, new AbortController().signal)).resolves.toMatchObject({ decision: { decision: "initiate" }, peer: peers[0] });
  });
});
