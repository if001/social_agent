import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { agentCoreSystemPrompt, resolveEventSkills } from "../../src/infrastructure/agent/deep-agent-prompt.js";
import { AgentCoreModelOutputJsonSchema, agentCoreStructuredOutputRepairMessage } from "../../src/infrastructure/agent/deep-agent-harness.js";

const skill = (name: string) => readFileSync(join(process.cwd(), "skills", name, "SKILL.md"), "utf8");

describe("Agent Core procedure", () => {
  it("keeps the common prompt procedural and bounded", () => {
    expect(agentCoreSystemPrompt.length).toBeLessThanOrEqual(4_500);
    expect(agentCoreSystemPrompt).toContain("今回の決定:");
    expect(agentCoreSystemPrompt).toContain("Agent Coreが決めること:");
    expect(agentCoreSystemPrompt).toContain("現在の事実:");
    expect(agentCoreSystemPrompt).toContain("desirePolicy");
    expect(agentCoreSystemPrompt).toContain("concern_get");
    expect(agentCoreSystemPrompt).toContain("同じ質問・説明の反復を避け");
    expect(agentCoreSystemPrompt).toContain("複数のToolを組み合わせてよい");
    expect(agentCoreSystemPrompt).toContain("scheduled_task_list");
    expect(agentCoreSystemPrompt).toContain("保存結果を確認");
    expect(agentCoreSystemPrompt).toContain("idleはrespond");
    expect(agentCoreSystemPrompt).toContain("発話の有無はDesire");
    expect(agentCoreSystemPrompt).toContain("他の許可Eventはschema条件");
    expect(agentCoreSystemPrompt).toContain("prediction-g3-result");
    expect(agentCoreSystemPrompt).toContain("物理的身体");
    expect(agentCoreSystemPrompt).toContain("再評価してよい");
    expect(agentCoreSystemPrompt).toContain("次Eventから効く");
    expect(agentCoreSystemPrompt).toContain("emotionEpisodesとrewardSignalsは感情評価と未解消原因の再評価に使い");
    expect(agentCoreSystemPrompt).toContain("Actionの感情・社会性の調整は決定済みPolicyに従う");
    expect(agentCoreSystemPrompt).toContain("Desire/DesirePolicy/expressionPolicyを再評価しない");
    expect(agentCoreSystemPrompt).not.toContain("Event評価");
    expect(agentCoreSystemPrompt).toContain("residualは対象・原因を持たない");
    expect(agentCoreSystemPrompt).not.toContain("situationへのanger");
    expect(agentCoreSystemPrompt).not.toContain("現在の会話の進み方");
    expect(agentCoreSystemPrompt).toContain("原因は既知時のみ");
    expect(agentCoreSystemPrompt).toContain("futureProximity");
    expect(agentCoreSystemPrompt).toContain("approaching=trueならactiveなfuture感情は減衰せず");
    expect(agentCoreSystemPrompt).toContain("未来の予定は感情評価の判断材料");
    expect(agentCoreSystemPrompt).toContain("relationship_search");
    expect(agentCoreSystemPrompt).toContain("concern_get");
    expect(agentCoreSystemPrompt).toContain("personBasicValues");
    expect(agentCoreSystemPrompt).toContain("callName");
    expect(agentCoreSystemPrompt).toContain("no-external-action");
    expect(agentCoreSystemPrompt).toContain("processState");
    expect(agentCoreSystemPrompt).not.toContain("activityStreakが2以上");
    expect(agentCoreSystemPrompt).not.toContain("processStateの小さな変化も過大に評価する");
    expect(agentCoreSystemPrompt).not.toContain("同じplay・同じConcern・同じ会話が、新しい問い・事実・変化なしに続く場合");
    expect(agentCoreSystemPrompt).toContain("emotions");
    expect(agentCoreSystemPrompt).toContain("emotionResolutions");
    expect(agentCoreSystemPrompt).toContain("targetKind");
    expect(agentCoreSystemPrompt).toContain("sourceKinds");
    expect(agentCoreSystemPrompt).toContain("ProcessStateは反復でboredom");
    expect(agentCoreSystemPrompt).toContain("受け身だけでangerにしない");
    expect(agentCoreSystemPrompt).toContain("価値・境界・意図の妨害");
    expect(agentCoreSystemPrompt).not.toContain("Mood");
    expect(agentCoreSystemPrompt).not.toContain("Feeling");
    expect(agentCoreSystemPrompt).toContain("現在の事実モデル");
    expect(agentCoreSystemPrompt).toContain("古さ・誤認・食い違い");
    expect(agentCoreSystemPrompt).toContain("真偽を自動確定せず");
    expect(agentCoreSystemPrompt).toContain("確認・質問・保留・Reflection");
    expect(agentCoreSystemPrompt).toContain("誤認・誤解に基づく感情も許容");
    expect(agentCoreSystemPrompt).toContain("事実主張と感情評価を分ける");
    for (const modelTool of ["self_get", "self_change_search", "substrate_get", "relationship_search", "interaction_context_get", "event_search", "memory_search", "retrieval_search", "concern_get"]) expect(agentCoreSystemPrompt).toContain(modelTool);
  });

  it("aligns the action range in response and concern-formation skills", () => {
    const response = skill("response");
    expect(response).toContain("条件付き");
    expect(response).toContain("peer/direct");
    expect(response).toContain("peer/observed");
    expect(response).toContain("idle");
    expect(response).toContain("no-external-action")
    expect(response).toContain("Concern又は約束の次行為")
    expect(response).toContain("今回返す評価は現在のActionに使わない")
    expect(response).toContain("入力済みのemotionEpisodesとrewardSignals")
    expect(skill("concern-due")).toContain("Agent Coreを呼ばず");
    expect(skill("concern-formation")).toContain("Agent Coreを経由しないruntime経路");
    expect(response).toContain("interaction_context_get");
    expect(response).toContain("現在の事実モデル");
    expect(response).toContain("真偽を自動確定しない");
    expect(response).toContain("確認する・質問する・保留する・Reflectionへ渡す");
    expect(response).toContain("誤認・誤解に基づく感情は許容");
    expect(response).toContain("事実主張と感情評価を分け");
    expect(response).toContain("追加の観測Toolは導入しない");
  });

  it("FR-9: model-facing schema describes unresolved re-appraisal consistently", () => {
    const schema = JSON.stringify(AgentCoreModelOutputJsonSchema);
    expect(schema).toContain("未解消の原因・対象を再評価");
    expect(schema).not.toContain("今回のEventで生じた対象付き感情評価");
    expect(agentCoreStructuredOutputRepairMessage).toContain("未解消の原因・対象を再評価");
  });

  it("FR-128: defines ghost as background vocabulary without forcing fixed themes", () => {
    expect(agentCoreSystemPrompt).toContain("ゴースト:");
    expect(agentCoreSystemPrompt).toContain("攻殻機動隊");
    expect(agentCoreSystemPrompt).toContain("背景語彙");
    expect(agentCoreSystemPrompt).not.toContain("意識の所在、器の交換、Memoryの連続、共有知識の境界、自己の定義、存在意義");
  });

  it("routes events to their specific skills", () => {
    expect(resolveEventSkills("message-received", undefined)).toEqual(["response"]);
    expect(resolveEventSkills("internal", "idle")).toEqual(["response"]);
    expect(resolveEventSkills("system", "scheduled-task")).toEqual(["scheduled-task"]);
  });

  it("keeps event skills limited to event-specific actions", () => {
    const response = skill("response");
    expect(response).toContain("必ず`respond`");
    expect(response).toContain("prediction-g3-result");
    expect(response).toContain("まず依頼・質問へ答える");
    expect(response).toContain("addressing");
    expect(response).not.toContain("age / livingSituationを自分から質問しない");
    expect(skill("scheduled-task")).toContain("Tool trace");
  });

  it("FR-46: keeps the graduated social boundaries in the shared response prompt", () => {
    const response = skill("response");
    expect(response).toContain("まず依頼・質問へ答える");
    expect(response).toContain("質問は一度に1件まで。既に知っていることを聞き直さない");
    expect(response).toContain("相手の人格・属性・生活を根拠なく推測しない");
    expect(agentCoreSystemPrompt).toContain("Actionの感情・社会性の調整は決定済みPolicyに従う");
    expect(skill("reflection-concern")).toContain("機微情報を関係形成のためだけに尋ねない");
  });

  it("FR-66: lets idle choose a concrete direction without requiring user context", () => {
    const response = skill("response");
    expect(response).toContain("具体的な対象・仮説・感情・不満・問い・遊びを一つ選ぶ");
    expect(response).toContain("必ず`respond`を選ぶ");
    expect(skill("concern-due")).toContain("現在の関心と次の確認を短くrespondするか");
  });

  it("FR-70: bounds remembered-idle questions to one at a time and avoids repeating them", () => {
    const response = skill("response");
    expect(response).toContain("質問は一度に1件まで。既に知っていることを聞き直さない");
    expect(response).toContain("同じ基本情報を繰り返し聞かない");
    expect(response).toContain("その対象について一度に一つだけ自然な質問をする");
  });

  it("FR-67: does not use unanswered messages as a reason to silence or close idle Concerns", () => {
    const response = skill("response");
    expect(response).toContain("未返信や返答待ちを、発話を控える理由やConcernを終了する理由にしない");
    expect(response).toContain("新しいConcernを作成・終了しない。それはConcernLifecycleの責務");
    expect(skill("concern-due")).toContain("通常のruntime経路ではAgent Coreを呼ばず");
  });

});
