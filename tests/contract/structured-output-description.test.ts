import { describe, expect, it } from "vitest";

import { G3OutputSchema, PredictionOutputSchema } from "../../src/domain/contracts.js";
import { ConcernReflectorOutputSchema } from "../../src/application/reflection.js";
import { AgentCoreModelOutputJsonSchema } from "../../src/infrastructure/agent/deep-agent-harness.js";
import { modelJsonSchema } from "../../src/infrastructure/agent/model-json-schema.js";
import { modelOutputJsonSchema } from "../../src/infrastructure/agent/model-json-schema.js";

describe("FR-65, NFR-20, AC-19: structured output descriptions", () => {
  it("FR-65, NFR-23, AC-24: keeps provider-facing schemas descriptive while allowing Runtime to discard unknown fields", () => {
    const schema = modelOutputJsonSchema(PredictionOutputSchema);
    expect(JSON.stringify(schema)).toContain("G1/G2の予測");
    expect(schema).toMatchObject({ additionalProperties: true });
  });

  it("preserves field descriptions in the JSON Schema passed to the model", () => {
    const prediction = modelJsonSchema(PredictionOutputSchema);
    const serialized = JSON.stringify(prediction);
    expect(serialized).toContain("次ターンのユーザー発話");
    expect(serialized).toContain("最大1件");
    expect(serialized).toContain("expectation");
    expect(prediction).not.toHaveProperty("$schema");
    const g3 = modelJsonSchema(G3OutputSchema);
    expect(JSON.stringify(g3)).toContain("確認済みの情報");
    expect(JSON.stringify(g3)).toContain("未確定の解釈");
    expect(Object.keys((g3.properties ?? {}) as Record<string, unknown>)).toEqual(["findings", "hypotheses"]);
  });

  it("keeps MainAgent and G1/G2 schema descriptions available for DeepAgent toolStrategy", () => {
    expect(JSON.stringify(AgentCoreModelOutputJsonSchema)).toContain("今回のfocus");
    expect(JSON.stringify(AgentCoreModelOutputJsonSchema)).toContain("今回確定するAction");
    expect(JSON.stringify(modelJsonSchema(PredictionOutputSchema))).toContain("G1/G2の予測");
  });

  it("C-07, FR-9, FR-65: exposes structured Feeling rather than free-text Feeling", () => {
    const output = JSON.stringify(AgentCoreModelOutputJsonSchema);
    expect(output).toContain("感情カテゴリ");
    expect(output).toContain("強さ。1は弱く、5は非常に強い");
    expect(output).toContain("1〜3個の感情名と強度(1〜5)で返す");
    expect(output).not.toContain("感情語を中心とした短い自然言語状態");
  });

  it("FR-8: tells every Concern writer to emit the persistent interest core instead of a research log", () => {
    for (const schema of [ConcernReflectorOutputSchema]) {
      const serialized = JSON.stringify(modelJsonSchema(schema));
      expect(serialized).toContain("複数Event");
      expect(serialized).toContain("一つの関心対象");
      expect(serialized).toContain("会話ログ");
      expect(serialized).toContain("手順");
    }
  });


});
