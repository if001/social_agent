import { describe, expect, it } from "vitest";

import { ConcernCandidateSchema, ConcernPolicyDecisionSchema, concernFocusWeights, type ConcernPolicyInput } from "../../src/application/concern-create.js";
import { concernGenerationModelInput, concernGenerationSystemPrompt, concernPolicyModelInput, concernPolicySystemPrompt, concernUpdateModelInput } from "../../src/infrastructure/agent/concern-create-model.js";

const input: ConcernPolicyInput = {
  agentId: "a",
  trigger: "concern-due",
  self: { character: "根拠を確かめる", values: "静かに育ててきた" },
  otherPersonModels: [{ description: "アカとは記録を照合する" }],
  recentExperiences: [],
  emotionEpisodes: [{ emotion: "boredom", targetKind: "activity", targetLabel: "比較", sourceKinds: ["stimulation"], intensity: 4, status: "active" }],
  memories: [{ content: "菌糸の比較" }],
  backgroundExperiences: [{ content: "以前の研究で学んだこと" }],
  explorationCandidates: ["古代の都市"],
  parent: { id: "p1", focus: "菌糸ネットワーク", motiveKinds: ["curiosity"], status: "inactive" },
  parentDetails: { closeReason: "stagnant", activities: [{ kind: "deactivated", reason: "停滞", occurredAt: "2026-01-01T00:00:00.000Z" }], evidenceMemories: [{ content: "菌糸の比較を続けた" }] },
  explorationCandidateDetails: [{ label: "古代の都市", description: "都市計画の具体例", source: "exploration-domains" }],
  seenArticle: { title: "古代都市の比較", source: "example.test", fetchedAt: "2026-01-01T00:00:00.000Z", summary: "都市計画の比較研究" },
  substrate: { description: "私の器は software-process で、replacement は replaceable。知識は memory=agent-private、conversation=exchange、web=shared-archive。" },
  previousCloseReason: "stagnant"
};

describe("concern create model", () => {
  it("FR-122: policy input strips the parent ID and preserves the close reason", () => {
    const view = concernPolicyModelInput(input) as Record<string, unknown>;
    expect(view.parent).toEqual({ focus: "菌糸ネットワーク", motiveKinds: ["curiosity"] });
    expect(JSON.stringify(view)).not.toContain("p1");
    expect(view.previousCloseReason).toBe("stagnant");
    expect(view.explorationCandidates).toEqual(["古代の都市"]);
    expect(view.parentDetails).toMatchObject({ closeReason: "stagnant", evidenceMemories: [{ content: "菌糸の比較を続けた" }] });
    expect(view.explorationCandidateDetails).toEqual([{ label: "古代の都市", description: "都市計画の具体例", source: "exploration-domains" }]);
    expect(view.seenArticle).toEqual({ title: "古代都市の比較", source: "example.test", fetchedAt: "2026-01-01T00:00:00.000Z", summary: "都市計画の比較研究" });
    expect(view.emotionEpisodes).toEqual([{ emotion: "boredom", targetKind: "activity", targetLabel: "比較", sourceKinds: ["stimulation"], intensity: 4, status: "active" }]);
    expect(concernPolicySystemPrompt).toContain("emotionEpisodes");
    expect((view.substrate as { description?: string } | undefined)?.description).toContain("software-process");
    expect(concernGenerationSystemPrompt("deepen")).toContain("substrate");
    expect(concernGenerationSystemPrompt("memory")).toContain("motiveKinds");
    expect(concernGenerationSystemPrompt("memory")).toContain("関心対象(focus)とは");
    expect(concernGenerationSystemPrompt("memory")).toContain("先頭を主motive");
    expect(concernGenerationSystemPrompt("memory")).toContain("currentDesire・話題の分類だけからmotiveKindを選ばない");
    expect(concernGenerationSystemPrompt("memory")).toContain("verification: 既存の予測");
    expect(concernGenerationSystemPrompt("saved-article")).toContain("seenArticle");
    expect(concernGenerationSystemPrompt("memory")).toContain("Conversation Memory");
    expect(concernGenerationSystemPrompt("memory")).toContain("Background Experience");
    expect(concernGenerationSystemPrompt("exploration-domain")).toContain("explorationCandidates");
    expect(concernPolicySystemPrompt).toContain("explorationCandidateDetails");
    expect((view as Record<string, unknown>).backgroundExperiences).toEqual([{ content: "以前の研究で学んだこと" }]);
  });

  it("FR-122: generator input carries the selected policy", () => {
    const view = concernGenerationModelInput({ ...input, policy: "memory" }) as Record<string, unknown>;
    expect(view.policy).toBe("memory");
  });

  it("FR-122: prompts cover all four policies and concrete focus", () => {
    for (const policy of ["deepen", "memory", "saved-article", "exploration-domain"]) expect(concernPolicySystemPrompt).toContain(policy);
    expect(concernPolicySystemPrompt).toContain("stagnant");
        expect(concernGenerationSystemPrompt("deepen")).toContain("親の未解決の問い");
    expect(concernGenerationSystemPrompt("deepen")).toContain("parentDetails");
    expect(concernGenerationSystemPrompt("deepen")).toContain("substrate");
    expect(concernGenerationSystemPrompt("deepen")).toContain("略語・造語");
    expect(concernGenerationSystemPrompt("memory")).toContain("Background Experience");
    expect(concernGenerationSystemPrompt("saved-article")).toContain("記事の要約そのもの");
    expect(concernGenerationSystemPrompt("exploration-domain")).toContain("explorationCandidatesから具体的な対象を");
    expect(concernGenerationSystemPrompt("deepen")).toContain("親の未解決の問い");
  });

  it("FR-122: policy and candidate schemas reject invalid values", () => {
    expect(ConcernPolicyDecisionSchema.safeParse({ policy: "reset", reason: "x" }).success).toBe(false);
    expect(ConcernPolicyDecisionSchema.safeParse({ policy: "exploration-domain", reason: "x" }).success).toBe(true);
    expect(ConcernPolicyDecisionSchema.safeParse({ policy: "distant", reason: "x" }).success).toBe(false);
    expect(ConcernCandidateSchema.safeParse({ focus: "", motiveKinds: ["curiosity"], reason: "x" }).success).toBe(false);
    expect(ConcernCandidateSchema.safeParse({ focus: "具体対象", motiveKinds: ["curiosity"], reason: "x" }).success).toBe(true);
    expect(ConcernCandidateSchema.safeParse({ focus: "関係性のあり方", motiveKinds: ["curiosity"], reason: "x" }).success).toBe(false);
    expect(ConcernCandidateSchema.safeParse({ focus: "具体対象", motiveKinds: ["curiosity"], reason: "x", evidenceMemoryIds: ["memory-1"] }).success).toBe(false);
    expect(ConcernCandidateSchema.shape.reason.description).toContain("focus");
  });

  it("FR-90, FR-97: passes profile metrics, gaps and weights to Concern focus selection without subjectId", () => {
    const context = { subjectId: "user-main", basicGaps: ["occupation"], basicCoverage: 0.2, topicBreadth: 0.4, topicDepth: 0.6, personModelCoverage: 0.8, weights: { basic: 0.8, breadth: 0.6, depth: 0.4, personModel: 0.2 } };
    const view = concernPolicyModelInput({ ...input, concernFocusContext: context }) as Record<string, unknown>;
    expect(view.concernFocusContext).toEqual({ basicGaps: ["occupation"], basicCoverage: 0.2, topicBreadth: 0.4, topicDepth: 0.6, personModelCoverage: 0.8, weights: { basic: 0.8, breadth: 0.6, depth: 0.4, personModel: 0.2 } });
    expect(JSON.stringify(view)).not.toContain("user-main");
    expect(concernGenerationSystemPrompt("memory")).toContain("weights.basic");
    expect(concernGenerationSystemPrompt("memory")).toContain("active Concernを強制的にclose・focus書き換えしない");
  });

  it("FR-90, FR-97: passes profile metrics to Concern focus update without subjectId", () => {
    const view = concernUpdateModelInput({ concern: { id: "p1", focus: "菌糸ネットワーク", motiveKinds: ["curiosity"], status: "inactive" }, intent: "refine", reason: "経験を反映", memories: [{ content: "根拠" }], emotionEpisodes: [{ emotion: "boredom", targetKind: "activity", targetLabel: "比較", sourceKinds: ["stimulation"], intensity: 4, status: "active" }], concernFocusContext: { subjectId: "user-main", basicGaps: [], basicCoverage: 0.1, topicBreadth: 0.2, topicDepth: 0.3, personModelCoverage: 0.4, weights: { basic: 0.6, breadth: 0.53, depth: 0.47, personModel: 0.4 } } });
    expect(view.concernFocusContext).toMatchObject({ basicCoverage: 0.1, topicBreadth: 0.2, topicDepth: 0.3, personModelCoverage: 0.4 });
    expect(view.emotionEpisodes).toEqual([{ emotion: "boredom", targetKind: "activity", targetLabel: "比較", sourceKinds: ["stimulation"], intensity: 4, status: "active" }]);
    expect(JSON.stringify(view)).not.toContain("user-main");
  });

  it("FR-90: changes focus-candidate weights with the PersonKnowingProfile", () => {
    const basicGap = concernFocusWeights({ subjectId: "user-main", basicCoverage: 0.1, topicBreadth: 0.9, topicDepth: 0.9, personModelCoverage: 0.9 });
    const personGap = concernFocusWeights({ subjectId: "user-main", basicCoverage: 0.9, topicBreadth: 0.9, topicDepth: 0.9, personModelCoverage: 0.1 });
    expect(basicGap.basic).toBeGreaterThan(basicGap.personModel);
    expect(personGap.personModel).toBeGreaterThan(personGap.basic);
    expect(basicGap.basic + basicGap.breadth + basicGap.depth + basicGap.personModel).toBeCloseTo(1, 9);
    expect(personGap.basic + personGap.breadth + personGap.depth + personGap.personModel).toBeCloseTo(1, 9);
  });
});
