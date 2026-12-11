import type { ConcernImpactInput, ConcernImpactModel } from "../../application/concern-reevaluation.js";
import { ConcernImpactSchema } from "../../application/concern-reevaluation.js";
import { errorLogContext, noopLogger, type Logger } from "../../observability/logger.js";
import { providerFailure, type OllamaChatConfig } from "./ollama-provider.js";
import { normalizeModelOutput } from "./model-output-normalizer.js";
import { createOllamaFunctionCallingModel } from "./ollama-structured-output.js";

export const concernImpactSystemPrompt = "あなたはConcern impact判定担当です。今回確定した経験が、Runtimeで一件に固定されたConcernから別の持続的関心をforkする再検討を必要とするかだけを判断する。Memoryが保存されたこと、単なる進展、予定、会話の要約、同じConcernの詳細化はreconsiderにしない。decisionはnone又はreconsider、reasonは短く返す。ID、候補番号、status、行動計画を出さない。指定されたfunction toolを一度呼び出して返す。";

export function createOllamaConcernImpactModel(config: OllamaChatConfig, logger: Logger = noopLogger): ConcernImpactModel {
  const model = createOllamaFunctionCallingModel(ConcernImpactSchema, "assess_concern_impact", config);
  return { async assess(input: ConcernImpactInput, signal: AbortSignal): Promise<unknown> {
    const content = JSON.stringify({ focusConcern: input.focus, experience: input.experienceSummary, memories: input.memories });
    const startedAt = Date.now();
    try {
      const result = await model.invoke([{ role: "system", content: concernImpactSystemPrompt }, { role: "user", content }], { signal });
      logger.log("info", "concern_impact.model_completed", { agentId: input.source.agentId, sourceId: input.source.sourceId, elapsedMs: Date.now() - startedAt, inputChars: content.length, outputChars: JSON.stringify(result ?? null).length });
      const normalized = normalizeModelOutput(ConcernImpactSchema, result);
      if (normalized.discardedFieldPaths.length > 0) logger.log("info", "concern_impact.unknown_fields_discarded", { agentId: input.source.agentId, sourceId: input.source.sourceId, fieldCount: normalized.discardedFieldPaths.length, fields: JSON.stringify(normalized.discardedFieldPaths) });
      return normalized.value;
    } catch (error) {
      const failure = providerFailure("Concern impact", error, signal);
      logger.log("warn", "concern_impact.failed", { agentId: input.source.agentId, sourceId: input.source.sourceId, ...errorLogContext(failure) });
      throw failure;
    }
  } };
}
