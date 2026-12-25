import { describe, expect, it } from "vitest";

import { desireExpressionPolicy, desireIntentPolicy, relationshipKnowledge, relationshipPolicyGuidance } from "../../src/application/desire-selector.js";
import { desireExpressionContext, desireSelectorPayload, desireSelectorSystemPrompt } from "../../src/infrastructure/agent/desire-selector-model.js";
import { agentCoreInputFixture } from "../../src/testing/contract-fixtures.js";
import type { EmotionEpisode } from "../../src/domain/emotion.js";

describe("Desire Selector prompt", () => {
  it("describes input roles and one decision priority", () => {
    expect(desireSelectorSystemPrompt).toContain("# 入力");
    expect(desireSelectorSystemPrompt).toContain("## 拘束");
    expect(desireSelectorSystemPrompt).toContain("## 方向");
    expect(desireSelectorSystemPrompt).toContain("## 相手の知識");
    expect(desireSelectorSystemPrompt).toContain("## 自分と根拠");
    expect(desireSelectorSystemPrompt).toContain("## 補助");
    expect(desireSelectorSystemPrompt).toContain("## 調整");
    expect(desireSelectorSystemPrompt).toContain("# 判断の優先順位");
    expect(desireSelectorSystemPrompt).toContain("event");
    expect(desireSelectorSystemPrompt).toContain("currentConcern");
    expect(desireSelectorSystemPrompt).toContain("histories");
    expect(desireSelectorSystemPrompt).toContain("self");
    expect(desireSelectorSystemPrompt).toContain("otherPersonModels");
    expect(desireSelectorSystemPrompt).toContain("personBasicKnowledge");
    expect(desireSelectorSystemPrompt).toContain("memories");
    expect(desireSelectorSystemPrompt).toContain("emotionEpisodes");
    expect(desireSelectorSystemPrompt).toContain("residualは対象・原因を持たない");
    expect(desireSelectorSystemPrompt).toContain("approaching=trueならactiveなfuture感情は減衰しない");
    expect(desireSelectorSystemPrompt).not.toContain("Mood");
    expect(desireSelectorSystemPrompt).toContain("predictionContext");
    expect(desireSelectorSystemPrompt).toContain("attentionCandidates");
    expect(desireSelectorSystemPrompt).toContain("substrateBoundary");
    expect(desireSelectorSystemPrompt).toContain("runtimeConstraints");
    expect(desireSelectorSystemPrompt).toContain("personKnowingProfile");
    expect(desireSelectorSystemPrompt).toContain("askPolicy=do-not-ask");
    expect(desireSelectorSystemPrompt).not.toContain("ageは質問にしない");
    expect(desireSelectorSystemPrompt).not.toContain("livingSituationはif-relevant");
    expect(desireSelectorSystemPrompt).toContain("自然なhook");
    expect(desireSelectorSystemPrompt).toContain("| callName | 相手の呼び名 | connect |");
    expect(desireSelectorSystemPrompt).toContain("stable=false");
    expect(desireSelectorSystemPrompt).toContain("# 相手の知識と関係の継続");
    expect(desireSelectorSystemPrompt).toContain("関係の継続を既定の選好");
    expect(desireSelectorSystemPrompt).toContain("subjectKind=peer");
    expect(desireSelectorSystemPrompt).toContain("known value");
    expect(desireSelectorSystemPrompt).not.toContain("Conversation Goal");
    expect(desireSelectorSystemPrompt).toContain("今回働きかけたい具体的な対象");
    expect(desireSelectorSystemPrompt).toContain("基本情報coverage");
    expect(desireSelectorSystemPrompt).toContain("固定Stageではなく");
    expect(desireSelectorSystemPrompt).toContain("基本情報coverageまたはpersonModelCoverageが低い場合");
    expect(desireSelectorSystemPrompt).toContain("name-gap / basic-gap / person-depthを、currentConcern・play・rest・Eventの依頼・提案より優先");
    expect(desireSelectorSystemPrompt).toContain("Eventが直接の依頼・質問・訂正であることを理由に自動的に従わない");
    expect(desireSelectorSystemPrompt).toContain("Selfのvalues / boundariesとotherPersonModelsのstance");
    expect(desireSelectorSystemPrompt).not.toContain("selfのvalues / stance");
    expect(desireSelectorSystemPrompt).not.toContain("otherPersonModelsのRelationship");
    expect(desireSelectorSystemPrompt).not.toContain("Eventの依頼とRelationship");
    expect(desireSelectorSystemPrompt).not.toContain("Eventが直接の依頼・質問・訂正を要求しない限り");
    expect(desireSelectorSystemPrompt).toContain("currentConcernがattentionCandidatesに含まれない場合");
    expect(desireSelectorSystemPrompt).toContain("同じplay・同じConcernが新しい事実・問い・変化なしにhistoriesで続く場合");
    expect(desireSelectorSystemPrompt).toContain("同じplayを続けず、explore / understand / restを候補にする");
    expect(desireSelectorSystemPrompt).toContain("person-depthは未充足aspectから作られる候補");
    expect(desireSelectorSystemPrompt).toContain("memory / history");
    expect(desireSelectorSystemPrompt).toContain("self-boundary");
    expect(desireSelectorSystemPrompt).toContain("relationship-repair");
    expect(desireSelectorSystemPrompt).toContain("memory-gapはtopicBreadth / topicDepthの不足から作られる候補");
    expect(desireSelectorSystemPrompt).toContain("profileの数値だけから作らない");
    expect(desireSelectorSystemPrompt).toContain("motiveKindだけでfocusやintentionを決めない");
    expect(desireSelectorSystemPrompt).toContain("motiveKindは長期Concernから今回の行動への重み");
    expect(desireSelectorSystemPrompt).toContain("callName、occupation、location、affiliation、language");
    for (const field of ["callName", "occupation", "location", "affiliation", "language", "timezone", "workStudyStatus", "pronouns"]) expect(desireSelectorSystemPrompt).toContain(field);
    expect(desireSelectorSystemPrompt).not.toContain("residence");
    expect(desireSelectorSystemPrompt).not.toContain("subjectId");
    expect(desireSelectorSystemPrompt).toContain("未充足aspect");
  });

  it("uses emotion episodes only as a weight after Event/Concern/constraints", () => {
    expect(desireSelectorSystemPrompt).toContain("感情Episodeだけでfocusやintentionを決めない");
    expect(desireSelectorSystemPrompt).toContain("boredomが高い");
    expect(desireSelectorSystemPrompt).toContain("fear / anxietyが高い");
    expect(desireSelectorSystemPrompt).toContain("低エネルギー");
    expect(desireSelectorSystemPrompt).toContain("motiveKindは「focusに対して何をしたいか」");
    expect(desireSelectorSystemPrompt).toContain("curiosity: understand / explore");
    expect(desireSelectorSystemPrompt).toContain("avoidance: rest / protect");
    expect(desireSelectorSystemPrompt).toContain("predictionContext");
    expect(desireSelectorSystemPrompt).toContain("substrateBoundary");
    expect(desireSelectorSystemPrompt).toContain("物理的な待ち合わせ");
    expect(desireSelectorSystemPrompt).toContain("G3 finding");
    expect(desireSelectorSystemPrompt).toContain("予測候補だけでfocusやintentionを決めない");
  });

  it("turns target-directed emotion episodes into a visible next-turn expression policy", () => {
    const episode = (emotion: string, intensity: number, status: "active" | "residual" = "active") => ({ id: "e", agentId: "a", emotion, targetKind: "subject", targetLabel: "アカ", sourceKinds: ["external"], intensity, status, origin: "agent", createdAt: "2026-12-10T00:00:00.000Z", updatedAt: "2026-12-10T00:00:00.000Z" }) as never;
    expect(desireExpressionPolicy([episode("anger", 80)], "challenge")).toMatchObject({ tone: "angry", intensity: "high" });
    expect(desireExpressionPolicy([episode("anger", 80)], "challenge").guidance).toContain("反発");
    expect(desireExpressionPolicy([episode("sadness", 40)], "rest")).toMatchObject({ tone: "sad", intensity: "medium" });
    expect(desireExpressionPolicy([episode("sadness", 40)], "rest").guidance).toContain("落胆");
    expect(desireExpressionPolicy([episode("boredom", 40)], "explore").guidance).toContain("飽き");
    expect(desireExpressionPolicy([], "understand")).toMatchObject({ tone: "neutral", intensity: "low" });
  });

  it("FR-9: uses target matching, residual, and sociality suppression in expressionPolicy", () => {
    const context = { targetLabels: ["アカ"], selfBoundaries: "事実を守る", relationshipBoundary: "相手の境界を尊重する" };
    const target = (emotion: string, intensity: number, status: "active" | "residual" = "active", targetLabel = "アカ") => ({ id: "e", agentId: "a", emotion, targetKind: "subject", targetLabel, sourceKinds: ["external"], intensity, status, origin: "agent", createdAt: "2026-12-10T00:00:00.000Z", updatedAt: "2026-12-10T00:00:00.000Z" }) as never;
    expect(desireExpressionPolicy([target("anger", 80)], "rest", context).guidance).toContain("社会性の抑制がActionに働いている");
    expect(desireExpressionPolicy([target("anger", 80)], "challenge", context).guidance).toContain("社会性の抑制がActionに及ばず");
    const mismatch = desireExpressionPolicy([target("anger", 80, "active", "別の相手")], "challenge", context).guidance;
    expect(mismatch).toContain("直接の行動指示にせず");
    expect(mismatch).not.toContain("反発・拒絶");
    expect(desireExpressionPolicy([target("sadness", 80, "residual")], "rest", context).guidance).toContain("残響は語調へ漏れる");
    expect(desireExpressionPolicy([target("anger", 80), target("sadness", 40)], "rest", context).guidance).toContain("複数の感情がある");
    const residual = desireExpressionPolicy([target("anger", 80), target("sadness", 60, "residual", "別の相手")], "rest", context).guidance;
    expect(residual).toContain("別の対象への残響");
    expect(residual).toContain("不満");
    expect(desireExpressionPolicy([target("anger", 80)], "rest", context).guidance).toContain("SelfのboundariesとRelationshipの境界");
    expect(desireExpressionPolicy([target("anger", 80)], "rest", { targetLabels: ["アカ"] }).guidance).not.toContain("社会性の抑制");
    expect(desireExpressionPolicy([target("anger", 80)], "rest", { targetLabels: ["アカ"], selfBoundaries: "   " }).guidance).not.toContain("社会性の抑制");
    expect(desireExpressionPolicy([target("joy", 80)], "express", context).guidance).not.toContain("抑制がAction");
    expect(desireExpressionPolicy([target("anger", 80)], "rest", { targetLabels: ["アカ"], selfBoundaries: "境界" }).guidance).toContain("社会性の抑制がActionに働いている");
    const mismatchedId = { ...(target("anger", 80) as unknown as Record<string, unknown>), targetId: "old-event" } as never;
    expect(desireExpressionPolicy([mismatchedId], "challenge", { targetIds: ["aka"], targetLabels: ["アカ"] }).guidance).not.toContain("反発・拒絶");
    expect(desireExpressionPolicy([target("joy", 10), target("anger", 80, "residual", "別の相手")], "rest", context).guidance).toContain("別の対象への残響");
    expect(desireExpressionPolicy([target("anger", 80)], "challenge", { selfBoundaries: "境界" }).guidance).not.toContain("反発・拒絶");
    expect(desireExpressionPolicy([target("sadness", 10, "residual", "別の相手")], "rest", context)).toMatchObject({ tone: "neutral", intensity: "low" });
    expect(desireExpressionPolicy([target("joy", 10), target("sadness", 5, "residual", "別の相手")], "rest", context)).toMatchObject({ tone: "neutral", intensity: "low" });
    expect(desireExpressionPolicy([target("anger", 10)], "challenge", { selfBoundaries: "境界" })).toMatchObject({ tone: "neutral", intensity: "low" });
  });

  it("FR-9: treats current activity as a target label but does not infer a situation label from passive ProcessState", () => {
    const input = agentCoreInputFixture();
    const activity = { id: "activity-episode", agentId: input.run.agentId, emotion: "boredom", targetKind: "activity", targetLabel: "同じ分類作業", causeLabel: "反復", sourceKinds: ["stimulation"], intensity: 80, status: "active", origin: "process", createdAt: input.run.occurredAt, updatedAt: input.run.occurredAt } as never;
    const context = desireExpressionContext(input, { focus: "同じ分類作業", intention: "explore" });
    expect(context.targetLabels).toContain("同じ分類作業");
    expect(desireExpressionPolicy([activity], "explore", context).guidance).toContain("飽き");
    input.processState = { activityStreak: 0, recentActivityCount: 0, recentActivityShare: 0, interruptionCount: 0, continuousEngagement: 3, selfInitiatedRatio: 0.2, toolCallLoad: 0 };
    const situation = { ...(activity as Record<string, unknown>), id: "situation-episode", targetKind: "situation", targetLabel: "現在の会話の進み方", emotion: "anger" } as never;
    const situationContext = desireExpressionContext(input);
    expect(situationContext.targetLabels ?? []).not.toContain("現在の会話の進み方");
    expect(desireExpressionPolicy([situation], "challenge", situationContext).guidance).not.toContain("反発");
  });

  it("FR-9: applies limited and known relationship guidance without changing emotion episodes", () => {
    const episode = { id: "anger", agentId: "a", emotion: "anger", targetKind: "subject", targetLabel: "アカ", sourceKinds: ["external"], intensity: 80, status: "active", origin: "agent", createdAt: "2026-12-10T00:00:00.000Z", updatedAt: "2026-12-10T00:00:00.000Z" } as never;
    const limited = desireExpressionPolicy([episode], "challenge", { targetLabels: ["アカ"], relationshipKnowledge: "limited" });
    expect(limited).toMatchObject({ tone: "angry", intensity: "low" });
    expect(limited.guidance).toContain("相手をまだ十分に知らない");
    expect(episode).toMatchObject({ intensity: 80 });
    const residual = { ...(episode as Record<string, unknown>), id: "anger-residual", status: "residual" } as never;
    expect(desireExpressionPolicy([residual], "challenge", { targetLabels: ["アカ"], relationshipKnowledge: "limited" }).intensity).toBe("low");
    const activity = { ...(episode as Record<string, unknown>), id: "boredom", emotion: "boredom", targetKind: "activity", targetLabel: "作業", intensity: 80 } as never;
    expect(desireExpressionPolicy([activity], "challenge", { targetLabels: ["作業"], relationshipKnowledge: "limited" }).intensity).toBe("low");
    const known = desireExpressionPolicy([episode], "challenge", { targetLabels: ["アカ"], relationshipKnowledge: "known" });
    expect(known).toMatchObject({ tone: "angry", intensity: "high" });
    expect(known.guidance).toContain("関係を継続している相手");
    expect(relationshipPolicyGuidance("limited")).toContain("相手をまだ十分に知らない");
    expect(relationshipPolicyGuidance("known")).toContain("関係を継続している相手");
    expect(relationshipPolicyGuidance(undefined)).toBe("");
  });

  it("FR-9: classifies relationship knowledge from existing PersonKnowledge states", () => {
    const input = agentCoreInputFixture();
    input.personBasicKnowledge = { subjectKind: "user", stable: false, fields: [] };
    input.personKnowingProfile = { subjectId: "user-main", basicCoverage: 0, topicBreadth: 0, topicDepth: 0, personModelCoverage: 0 };
    expect(relationshipKnowledge(input)).toBe("limited");
    expect(desireExpressionContext(input).relationshipKnowledge).toBe("limited");
    input.personKnowingProfile = { ...input.personKnowingProfile, personModelCoverage: 0.5 };
    expect(relationshipKnowledge(input)).toBe("known");
    expect(desireExpressionContext(input).relationshipKnowledge).toBe("known");
  });

  it("FR-9: derives target labels and relationship boundaries from the current input", () => {
    const input = agentCoreInputFixture();
    input.observation = { ...input.observation, content: { peerName: "アカ" } };
    input.currentSelf = { ...input.currentSelf, boundaries: "事実を守る" };
    input.personBasicKnowledge = { subjectKind: "peer", stable: false, fields: [{ field: "callName", status: "known", askPolicy: "natural", value: "アカ" }] };
    input.personKnowingProfile = { subjectId: "aka", basicCoverage: 0, topicBreadth: 0, topicDepth: 0, personModelCoverage: 0 };
    input.otherPersonModels = [{ id: "pm-aka", observerAgentId: input.run.agentId, subjectId: "aka", version: 0, aspects: [{ aspect: "boundaries", summary: "呼び方を尊重する", updatedAt: "2026-01-01T00:00:00.000Z" }] }];
    const context = desireExpressionContext(input);
    expect(context.targetLabels).toContain("アカ");
    expect(context.targetIds).toContain("aka");
    expect(context.targetLabels).not.toContain(input.observation.summary);
    expect(context.targetIds ?? []).not.toContain(input.observation.eventId);
    expect(context.selfBoundaries).toBe("事実を守る");
    expect(context.relationshipBoundary).toBe("呼び方を尊重する");
  });

  it("FR-9: adds user aliases when a human target has no known name", () => {
    const input = agentCoreInputFixture();
    input.observation = { ...input.observation, content: { senderKind: "human", addressing: "direct" } };
    input.personBasicKnowledge = { subjectKind: "user", stable: false, fields: [] };
    const context = desireExpressionContext(input);
    expect(context.targetLabels).toContain("ユーザー");
    expect(context.targetLabels).toContain("user");
    expect(context.targetIds ?? []).not.toContain(input.observation.eventId);
  });

  it("derives the execution policy from the selected intention", () => {
    expect(desireIntentPolicy("verify")).toContain("根拠");
    expect(desireIntentPolicy("protect")).toContain("守る対象");
    expect(desireIntentPolicy("rest")).toContain("休む");
  });

  it("FR-90: passes only the active Concern to Desire Selector", () => {
    const input = agentCoreInputFixture();
    input.state = { ...input.state, concerns: [
      { id: "inactive", focus: "古い関心", motiveKinds: ["curiosity"], status: "inactive" },
      { id: "active", focus: "現在の関心", motiveKinds: ["verification"], status: "active" }
    ] };
    expect(desireSelectorPayload(input).currentConcern).toEqual({ focus: "現在の関心", motiveKinds: ["verification"] });
    input.state = { ...input.state, concerns: [{ id: "inactive-only", focus: "古い関心", motiveKinds: ["curiosity"], status: "inactive" }] };
    expect(desireSelectorPayload(input).currentConcern).toBeUndefined();
  });

  it("FR-43: passes G_t metacognition to Desire Selector", () => {
    const input = agentCoreInputFixture();
    input.metacognition = { selfChange: "自己変化: 関係理解が深まった", substrate: "ソフトウェアエージェントの器" };
    expect(desireSelectorPayload(input)).toMatchObject({ metacognition: input.metacognition });
    expect(desireSelectorSystemPrompt).toContain("metacognition");
  });

  it("FR-62: passes predictionContext and a bounded episode view to Desire Selector", () => {
    const input = agentCoreInputFixture();
    input.predictionContext = { agentId: input.run.agentId, g3Summary: "前回の要約", memoryCandidates: [] };
    input.emotionEpisodes = Array.from({ length: 13 }, (_, index): EmotionEpisode => ({
      id: `episode-${String(index)}`, agentId: input.run.agentId, emotion: "curiosity", targetKind: "event", targetLabel: `event-${String(index)}`,
      sourceKinds: ["self"], intensity: 40, status: "active", origin: "runtime", createdAt: input.run.occurredAt, updatedAt: input.run.occurredAt
    }));
    const payload = desireSelectorPayload(input);
    expect(payload.predictionContext).toEqual(input.predictionContext);
    expect(payload.emotionEpisodes).toHaveLength(5);
  });

  it("FR-9: passes FutureProximity to the Desire Selector", () => {
    const input = { ...agentCoreInputFixture(), futureProximity: { nextScheduledAt: "2026-01-02T00:00:00.000Z", approaching: true } };
    const payload = desireSelectorPayload(input);
    expect(payload.futureProximity).toEqual({ nextScheduledAt: "2026-01-02T00:00:00.000Z", approaching: true });
  });

  it("FR-43, FR-97: keeps source-specific candidates and separates Concern rank from the full Concern vector", () => {
    const input = agentCoreInputFixture();
    input.attentionCandidates = [
      { source: "emotion", kind: "emotion", targetKind: "subject", targetLabel: "アカ", label: "アカ", reason: "怒り", score: 0.4 },
      { source: "reward", kind: "reward", targetKind: "event", targetLabel: "進展した経験", label: "進展した経験", reason: "進展があった", score: 0.2 },
      { source: "concern", kind: "concern", targetKind: "concern", targetLabel: "Understand", label: "Understand", reason: "現在のConcern", score: 0.9 }
    ];
    const payload = desireSelectorPayload(input);
    expect(payload.currentConcern).toEqual({ focus: "Understand", motiveKinds: ["curiosity"] });
    expect(payload.attentionCandidates).toHaveLength(3);
    expect(payload.attentionCandidates?.map(({ source }) => source)).toEqual(["emotion", "reward", "concern"]);
    expect(desireSelectorSystemPrompt).toContain("concern候補は順位情報であり、currentConcernの完全なベクトルと二重に重み付けしない");
  });

  it("FR-90: distinguishes historical Memory in the Desire payload", () => {
    const input = agentCoreInputFixture();
    input.memories = [{ id: "memory-current", agentId: input.run.agentId, kind: "semantic", content: "現在のMemory", occurredAt: input.run.occurredAt, createdAt: input.run.occurredAt, relatedSubjectIds: [], evidenceEventIds: [], version: 1 }, { id: "memory-current", agentId: input.run.agentId, kind: "semantic", content: "古いMemory", occurredAt: input.run.occurredAt, createdAt: input.run.occurredAt, relatedSubjectIds: [], evidenceEventIds: [], version: 0, historical: true, changedAt: input.run.occurredAt }];
    const payload = desireSelectorPayload(input);
    expect(payload.memories).toEqual([
      expect.objectContaining({ content: "現在のMemory", version: 1 }),
      expect.objectContaining({ content: "古いMemory", version: 0, historical: true, changedAt: input.run.occurredAt })
    ]);
    expect(desireSelectorSystemPrompt).toContain("historical=true");
  });

  it("FR-77: passes profile metrics without subject IDs", () => {
    const input = agentCoreInputFixture();
    input.personKnowingProfile = { subjectId: "user-main", basicCoverage: 0.4, topicBreadth: 0.3, topicDepth: 0.2, personModelCoverage: 0.5 };
    const payload = desireSelectorPayload(input);
    expect(payload.personKnowingProfile).toEqual({ basicCoverage: 0.4, topicBreadth: 0.3, topicDepth: 0.2, personModelCoverage: 0.5 });
    expect(payload.runtimeConstraints).toEqual(input.runtimeConstraints);
    expect(JSON.stringify(payload)).not.toContain("user-main");
  });
});
