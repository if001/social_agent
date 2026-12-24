import { describe, expect, it } from "vitest";

import { buildContinuousDriveCandidates } from "../../src/application/continuous-drive-attention.js";
import { selectEventEmotionWorkingSet } from "../../src/application/emotion-target-context.js";
import { desireSelectorPayload } from "../../src/infrastructure/agent/desire-selector-model.js";
import { buildAgentCorePromptView } from "../../src/infrastructure/agent/deep-agent-harness.js";
import { agentCoreInputFixture } from "../../src/testing/contract-fixtures.js";
import type { EmotionEpisode } from "../../src/domain/emotion.js";

describe("event emotion target context", () => {
  it("FR-9: shares one target-prioritized working set across Attention, Desire, and Agent Core", () => {
    const input = agentCoreInputFixture();
    input.observation = { ...input.observation, content: { senderKind: "human", addressing: "direct" } };
    input.personKnowingProfile = { subjectId: "user-main", basicCoverage: 0, topicBreadth: 0, topicDepth: 0, personModelCoverage: 0 };
    input.personBasicKnowledge = { subjectKind: "user", stable: false, fields: [] };
    const episode = (id: string, targetLabel: string, intensity: number): EmotionEpisode => ({
      id, agentId: input.run.agentId, emotion: "anger", targetKind: "subject", targetLabel, sourceKinds: ["external"],
      intensity, status: "active", origin: "agent", createdAt: input.run.occurredAt, updatedAt: input.run.occurredAt
    });
    input.emotionEpisodes = [...Array.from({ length: 6 }, (_, index) => episode(`off-${String(index)}`, "別の相手", 100)), episode("current", "ユーザー", 20)];

    const workingSet = selectEventEmotionWorkingSet(input);
    expect(workingSet.map(({ id }) => id)).toContain("current");
    expect(desireSelectorPayload(input).emotionEpisodes.map(({ targetLabel }) => targetLabel)).toContain("ユーザー");
    expect(buildAgentCorePromptView(input).emotionEpisodes.map(({ targetLabel }) => targetLabel)).toContain("ユーザー");

    const candidates = buildContinuousDriveCandidates({
      profile: input.personKnowingProfile, nameDeficit: 0, basicFields: [], emotionEpisodes: workingSet,
      weights: { name: 0, basic: 0, person: 0, concern: 0, breadth: 0, depth: 0, model: 0, basicRamp: 0.6 }
    }, 16);
    expect(candidates.some(({ source, targetLabel }) => source === "emotion" && targetLabel === "ユーザー")).toBe(true);
  });

  it("FR-9: matches a current Concern episode by its active Concern ID", () => {
    const input = agentCoreInputFixture();
    input.emotionEpisodes = [
      ...Array.from({ length: 6 }, (_, index) => ({
        id: `off-${String(index)}`, agentId: input.run.agentId, emotion: "anger" as const, targetKind: "subject" as const, targetLabel: "別の相手",
        sourceKinds: ["external" as const], intensity: 100, status: "active" as const, origin: "agent" as const, createdAt: input.run.occurredAt, updatedAt: input.run.occurredAt
      })),
      { id: "concern-current", agentId: input.run.agentId, emotion: "curiosity" as const, targetKind: "concern" as const, targetLabel: "Understand", targetId: "concern-1",
        sourceKinds: ["self" as const], intensity: 30, status: "active" as const, origin: "agent" as const, createdAt: input.run.occurredAt, updatedAt: input.run.occurredAt }
    ];
    expect(selectEventEmotionWorkingSet(input).map(({ id }) => id)).toContain("concern-current");
  });
});
