import { describe, expect, it } from "vitest";

import { observationGateInputFromCore } from "../../src/application/agent-runtime.js";
import { PeerInitiationGate } from "../../src/application/peer-initiation-gate.js";
import { peerInitiationGatePayload, peerInitiationGateSystemPrompt } from "../../src/infrastructure/agent/peer-initiation-gate-model.js";
import { agentCoreInputFixture, fixtureInstant } from "../../src/testing/contract-fixtures.js";

describe("PeerInitiationGate", () => {
  it("FR-76: allows boredom only with a concrete play or curiosity target", () => {
    expect(peerInitiationGateSystemPrompt).toContain("退屈しのぎ");
    expect(peerInitiationGateSystemPrompt).toContain("具体的に試したい");
    expect(peerInitiationGateSystemPrompt).toContain("相手への興味");
    expect(peerInitiationGateSystemPrompt).toContain("礼儀、返答待ち");
  });

  it("FR-76: gives the gate relationship, Memory and recent experience context", () => {
    const input = agentCoreInputFixture();
    input.otherPersonModels = [{ id: "pm-shiro", observerAgentId: input.run.agentId, subjectId: "shiro", version: 0, aspects: [{ aspect: "character", summary: "遊びと競争の相手", confidence: "inferred", updatedAt: fixtureInstant }] }];
    input.memories = [{ id: "memory-1", agentId: input.run.agentId, kind: "common-ground", content: "一緒に変な発見を集めている", occurredAt: fixtureInstant, createdAt: fixtureInstant, relatedSubjectIds: [], evidenceEventIds: [] }];

    const payload = peerInitiationGatePayload(input, [{ displayName: "シロ" }], [{ summary: "変な発見を探した" }]);

    expect(payload.otherPersonModels).toEqual(["character: 遊びと競争の相手"]);
    expect(payload.memories).toEqual(["一緒に変な発見を集めている"]);
    expect(payload.recentSummaries).toEqual(["変な発見を探した"]);
    expect(payload.peers).toEqual([{ displayName: "シロ" }]);
  });

  it("FR-9: hides residual target labels from the peer Gate", () => {
    const input = agentCoreInputFixture();
    input.emotionEpisodes = [{ id: "e1", agentId: input.run.agentId, emotion: "anger", targetKind: "subject", targetLabel: "古い対象", sourceKinds: ["external"], intensity: 60, status: "residual", origin: "runtime", createdAt: input.run.occurredAt, updatedAt: input.run.occurredAt }];
    expect(peerInitiationGatePayload(input, [], []).emotions).toEqual(["anger:residual:60"]);
  });

  it("FR-9: limits the peer Gate emotion view to eight episodes", () => {
    const input = agentCoreInputFixture();
    input.emotionEpisodes = Array.from({ length: 13 }, (_, index) => ({
      id: `episode-${String(index)}`, agentId: input.run.agentId, emotion: "curiosity", targetKind: "event", targetLabel: `event-${String(index)}`,
      sourceKinds: ["self"], intensity: 40, status: "active", origin: "runtime", createdAt: input.run.occurredAt, updatedAt: input.run.occurredAt
    }));
    const payload = peerInitiationGatePayload(input, [], []);
    expect(payload.emotions).toHaveLength(8);
    expect(observationGateInputFromCore(input, "aka").emotions).toHaveLength(5);
  });

  it("FR-76: resolves an initiate decision for a concrete play target", async () => {
    const gate = new PeerInitiationGate({ decide: () => Promise.resolve({ decision: "initiate", peerName: "シロ", reason: "変な発見コンテストを試したい" }) });
    const result = await gate.decide(agentCoreInputFixture(), [{ agentId: "shiro", displayName: "シロ", discordUserId: "discord-shiro", channelId: "channel" }], new AbortController().signal);
    expect(result.peer?.agentId).toBe("shiro");
    expect(result.decision).toMatchObject({ decision: "initiate", reason: "変な発見コンテストを試したい" });
  });

  it("FR-94: passes the peer relationship into the peer gate view", () => {
    const input = agentCoreInputFixture();
    input.otherPersonModels = [{ id: "pm-shiro", observerAgentId: input.run.agentId, subjectId: "shiro", version: 0, aspects: [{ aspect: "character", summary: "遊びと競争の相手", confidence: "inferred", updatedAt: fixtureInstant }] }];
    expect(observationGateInputFromCore(input, "シロ", "遊びと競争の相手").peerPersonModel).toBe("遊びと競争の相手");
    expect(observationGateInputFromCore(input, "シロ", "遊びと競争の相手")).not.toHaveProperty("activeConcern");
  });
});
