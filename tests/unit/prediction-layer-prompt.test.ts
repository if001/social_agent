import { describe, expect, it } from "vitest";

import { g3SystemPrompt } from "../../src/infrastructure/agent/g3-harness.js";
import { predictionSystemPrompt } from "../../src/infrastructure/agent/prediction-harness.js";
import { desireSelectorSystemPrompt } from "../../src/infrastructure/agent/desire-selector-model.js";

describe("hierarchical prediction prompts", () => {
  it("tells G1/G2 how to decide G3 investigation fields", () => {
    expect(predictionSystemPrompt).toContain("uncertainty: none / low / medium / high");
    expect(predictionSystemPrompt).toContain("goalRelevance: none / related / direct");
    expect(predictionSystemPrompt).toContain("target: next-user-turn / previous-response / interpretation");
    expect(predictionSystemPrompt).toContain("単なる低確率候補の的中だけではG3を出さない");
  });

  it("tells G3 how to evaluate hypotheses from evidence", () => {
    expect(g3SystemPrompt).toContain("evaluations: hypothesesごとの supported / refuted / unknown");
    expect(g3SystemPrompt).toContain("evidence: 取得したTool結果又はMemoryに基づく根拠");
    expect(g3SystemPrompt).toContain("interpretation: G1/G2が今回の発話をどう解釈したか");
    expect(g3SystemPrompt).toContain("previousAction");
  });

  it("tells Desire Selector how to use G3 evaluations", () => {
    expect(desireSelectorSystemPrompt).toContain("G3 evaluation=refuted");
    expect(desireSelectorSystemPrompt).toContain("G3 evaluation=supported");
    expect(desireSelectorSystemPrompt).toContain("reconsideration.target=previous-response");
    expect(desireSelectorSystemPrompt).toContain("reconsideration.stale=true");
  });

  it("FR-70: keeps user-context and Background Experience boundaries in the prediction prompts", () => {
    expect(predictionSystemPrompt).toContain("現在のユーザーをBackground Experienceの登場人物にしない");
    expect(desireSelectorSystemPrompt).toContain("unknownは「まだ知らない」であり、質問義務ではない");
    expect(desireSelectorSystemPrompt).toContain("stable=falseの間");
    expect(desireSelectorSystemPrompt).toContain("futureProximity: 次の予定の接近");
    expect(desireSelectorSystemPrompt).toContain("memoriesに予定・結果不明・変化のhookがあれば、フォローアップを候補にする");
  });

  it("FR-96: distinguishes G3 findings from hypotheses and uses predictionContext as an auxiliary signal", () => {
    expect(g3SystemPrompt).toContain("findings: 取得済み根拠から確認できた情報");
    expect(g3SystemPrompt).toContain("hypotheses: findingから導く未確定の解釈又は次に確かめたい仮説");
    expect(desireSelectorSystemPrompt).toContain("predictionContextで不確実性、訂正、検証の必要性を調整する");
    expect(desireSelectorSystemPrompt).toContain("G3 finding: 確認済み事実としてverify / understandへ反映する");
  });

});
