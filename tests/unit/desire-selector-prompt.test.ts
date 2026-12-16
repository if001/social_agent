import { describe, expect, it } from "vitest";

import { desireExpressionPolicy, desireIntentPolicy } from "../../src/application/desire-selector.js";
import { desireSelectorPayload, desireSelectorSystemPrompt } from "../../src/infrastructure/agent/desire-selector-model.js";
import { agentCoreInputFixture } from "../../src/testing/contract-fixtures.js";

describe("Desire Selector prompt", () => {
  it("reads upper layers in order before deciding a current-event Desire", () => {
    expect(desireSelectorSystemPrompt).toContain("1. Event");
    expect(desireSelectorSystemPrompt).toContain("2. currentConcern");
    expect(desireSelectorSystemPrompt).toContain("3. histories");
    expect(desireSelectorSystemPrompt).toContain("4. Self");
    expect(desireSelectorSystemPrompt).toContain("5. otherPersonModels");
    expect(desireSelectorSystemPrompt).toContain("6. personBasicKnowledge");
    expect(desireSelectorSystemPrompt).toContain("7. memories");
    expect(desireSelectorSystemPrompt).toContain("8. Mood");
    expect(desireSelectorSystemPrompt).toContain("9. predictionContext");
    expect(desireSelectorSystemPrompt).toContain("10. attentionCandidates");
    expect(desireSelectorSystemPrompt).toContain("11. substrateBoundary");
    expect(desireSelectorSystemPrompt).toContain("12. personKnowingProfile");
    expect(desireSelectorSystemPrompt).toContain("personBasicKnowledge");
    expect(desireSelectorSystemPrompt).toContain("askPolicy=do-not-ask");
    expect(desireSelectorSystemPrompt).not.toContain("ageは質問にしない");
    expect(desireSelectorSystemPrompt).not.toContain("livingSituationはif-relevant");
    expect(desireSelectorSystemPrompt).toContain("自然なhook");
    expect(desireSelectorSystemPrompt).toContain("callName -> 相手の呼び名");
    expect(desireSelectorSystemPrompt).toContain("stable=false");
    expect(desireSelectorSystemPrompt).toContain("askPolicy=do-not-ask");
    expect(desireSelectorSystemPrompt).toContain("subjectKind=peer");
    expect(desireSelectorSystemPrompt).toContain("known value");
    expect(desireSelectorSystemPrompt).not.toContain("Conversation Goal");
    expect(desireSelectorSystemPrompt).toContain("今回働きかけたい具体的な対象");
    expect(desireSelectorSystemPrompt).toContain("基本情報coverage");
    expect(desireSelectorSystemPrompt).toContain("固定Stageではなく");
    expect(desireSelectorSystemPrompt).toContain("person-depthを優先");
    expect(desireSelectorSystemPrompt).toContain("memory-gapを優先");
    expect(desireSelectorSystemPrompt).toContain("未充足aspect");
  });

  it("uses Mood only as a weight after Event/Concern/constraints", () => {
    expect(desireSelectorSystemPrompt).toContain("Moodだけでfocusやintentionを決めない");
    expect(desireSelectorSystemPrompt).toContain("boredom高");
    expect(desireSelectorSystemPrompt).toContain("anxiety/vigilance高");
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

  it("turns accumulated Mood into a visible next-turn expression policy", () => {
    const mood = (levels: Record<string, number>) => ({ updatedAt: "2026-12-10T00:00:00.000Z", levels }) as never;
    expect(desireExpressionPolicy(mood({ anger: 8 }), "challenge")).toMatchObject({ tone: "angry", intensity: "high" });
    expect(desireExpressionPolicy(mood({ anger: 8 }), "challenge").guidance).toContain("反発");
    expect(desireExpressionPolicy(mood({ sadness: 5 }), "rest")).toMatchObject({ tone: "sad", intensity: "medium" });
    expect(desireExpressionPolicy(mood({ sadness: 5 }), "rest").guidance).toContain("落胆");
    expect(desireExpressionPolicy(mood({ boredom: 5 }), "explore").guidance).toContain("飽き");
    expect(desireExpressionPolicy(mood({}), "understand")).toMatchObject({ tone: "neutral", intensity: "low" });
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

  it("FR-77: passes profile metrics without subject IDs", () => {
    const input = agentCoreInputFixture();
    input.personKnowingProfile = { subjectId: "user-main", basicCoverage: 0.4, topicBreadth: 0.3, topicDepth: 0.2, personModelCoverage: 0.5 };
    const payload = desireSelectorPayload(input);
    expect(payload.personKnowingProfile).toEqual({ basicCoverage: 0.4, topicBreadth: 0.3, topicDepth: 0.2, personModelCoverage: 0.5 });
    expect(JSON.stringify(payload)).not.toContain("user-main");
  });
});
