import { createDeepAgent } from "deepagents";
import { toolStrategy } from "langchain";

import type { G3Input, G3Model, G3ModelResult } from "../../application/g3.js";
import { ToolRegistry } from "../../application/tool-registry.js";
import { G3OutputSchema } from "../../domain/contracts.js";
import { errorLogContext, noopLogger, type Logger } from "../../observability/logger.js";
import { createOllamaChatModel, providerFailure, type OllamaChatConfig } from "./ollama-provider.js";
import { createDeepAgentTools, createDeepAgentToolRunContext, DeepAgentToolRunContextSchema } from "./deep-agent-tools.js";
import { createAgentCoreMiddleware } from "./deep-agent-middleware.js";
import { modelOutputJsonSchema } from "./model-json-schema.js";
import { toModelRecordView } from "./model-record-view.js";
import { projectToolResultForModel } from "./tool-result-model-view.js";
import { logDiscardedModelFields, normalizeModelOutput } from "./model-output-normalizer.js";

export const g3SystemPrompt = `あなたはAgentのG3担当です。今回の相手（human又はpeer）の発話について、指定された不確かさだけを深掘りします。

入力:
- observation: 今回のdirect入力
- currentConcern: 現在の関心。存在する場合だけ、今回の不確かさとの関係を判断する補助にする
- investigationReason: 今回調べる唯一の理由
- investigation: G1/G2が選んだ不確実性・重要度・Concernとの関連・target
- predictionEvaluations: この理由に至った最小の予測誤差評価
- interpretation: G1/G2が今回の発話をどう解釈したか
- predictions: 調査対象に必要なG1/G2の予測候補
- previousAction: target=previous-responseの時だけ参照する前回Agent応答

出力:
- findings: 取得済み根拠から確認できた情報
- hypotheses: findingから導く未確定の解釈又は次に確かめたい仮説
- evaluations: hypothesesごとの supported / refuted / unknown
  - hypothesis: 評価対象
  - verdict: supported / refuted / unknown
  - evidence: 取得したTool結果又はMemoryに基づく根拠
  - uncertainty: low / medium / high
- findings / hypotheses / evaluationsを常に返す。該当しない項目は空配列にする

制約:
- Memoryを直接書き換えない
- 現在のユーザーとの共有経験をBackground Experienceとして作らない
- 入力にないIDや事実を作らない
- 必要ならretrieval_search、memory_search、event_search、self_getで確認する
- 予測候補全体や別の話題を調査対象へ広げない
- 構造化出力だけを返す`;

const g3ToolNames = new Set(["retrieval_search", "memory_search", "event_search", "self_get"]);
// G3 may inspect a few records before submitting its structured result. Reserve
// two calls for Tool-free finalization/repair, leaving four bounded calls for
// that investigation rather than the previous two.
export const G3_MAX_MODEL_CALLS = 6;
export const G3_FINALIZATION_MODEL_CALL_RESERVE = 2;
export const G3_MAX_TOOL_CALLS = 8;

export function createOllamaG3Model(config: OllamaChatConfig & { readonly toolRegistry?: ToolRegistry }, logger: Logger = noopLogger): G3Model {
  // G3 is a bounded evidence synthesis with a small flat schema. Keeping it at
  // low thinking matches G1/G2 and leaves the lease for Tool-free finalization.
  const model = createOllamaChatModel({ ...config, think: "low" });
  const all = config.toolRegistry?.registered() ?? [];
  const selected = all.filter(({ name }) => g3ToolNames.has(name));
  const registry = new ToolRegistry(selected);
  const tools = createDeepAgentTools(registry, () => new Date(), logger, (name, value) => projectToolResultForModel(name, value, registry, "immediate"));
  const responseFormat = toolStrategy(modelOutputJsonSchema(G3OutputSchema), { handleError: (error) => {
    logger.log("warn", "g3.structured_output_invalid", errorLogContext(error));
    return "最終出力がSchema不一致です。本文やMarkdownを返さず、構造化出力専用Toolを1回だけ呼んでください。findings / hypotheses / evaluations を必ず返します。findingsは取得済み根拠、hypothesesは未確定の解釈、evaluationsは各hypothesisの支持・反証・判断不能です。該当しなければ空配列にします。";
  } });
  const agent = createDeepAgent({ model, tools, systemPrompt: g3SystemPrompt, responseFormat, contextSchema: DeepAgentToolRunContextSchema, middleware: [createAgentCoreMiddleware(registry, logger, () => new Date(), { allowUnregisteredTools: false })] });
  return {
    async analyze(input: G3Input, signal: AbortSignal): Promise<G3ModelResult> {
      try {
        const context = createDeepAgentToolRunContext({ agentId: input.agentId, runId: input.sourcePredictionId, eventId: input.sourceEventId, eventKind: "internal", maxModelCalls: G3_MAX_MODEL_CALLS, maxExplorationModelCalls: G3_MAX_MODEL_CALLS - G3_FINALIZATION_MODEL_CALL_RESERVE, maxToolCalls: G3_MAX_TOOL_CALLS, signal });
        const result = await agent.invoke({ messages: [{ role: "user", content: JSON.stringify(toModelRecordView(input)) }] }, { signal, recursionLimit: G3_MAX_MODEL_CALLS * 2 + G3_MAX_TOOL_CALLS + 6, context });
        const normalized = normalizeModelOutput(G3OutputSchema, result.structuredResponse);
        logDiscardedModelFields(logger, "g3.unknown_fields_discarded", normalized, { agentId: input.agentId });
        return { output: G3OutputSchema.parse(normalized.value), toolEvidence: context.collector.executions.map(({ name, ok, result: toolResult, error }) => ({ name, ok, ...(toolResult === undefined ? {} : { result: toolResult }), ...(error === undefined ? {} : { error }) })) };
      } catch (error) {
        logger.log("warn", "g3.failed", { agentId: input.agentId, ...errorLogContext(error) });
        throw providerFailure("G3", error, signal);
      }
    }
  };
}
