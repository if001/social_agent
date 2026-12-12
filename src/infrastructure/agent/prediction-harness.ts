import type { PredictionModel, PredictionModelInput } from "../../application/prediction.js";
import { PredictionOutputSchema, type PredictionOutput } from "../../domain/contracts.js";
import { errorLogContext, noopLogger, type Logger } from "../../observability/logger.js";
import { providerFailure, type OllamaChatConfig } from "./ollama-provider.js";
import { toModelRecordView } from "./model-record-view.js";
import { logDiscardedModelFields, normalizeModelOutput } from "./model-output-normalizer.js";
import { createOllamaFunctionCallingModel } from "./ollama-structured-output.js";

export const predictionSystemPrompt = `あなたはAgentのG1/G2予測担当です。同じ相手との今回のdirect発話を観測し、次の発話を予測し、前回の予測と前回のAgent応答を評価します。

入力:
- observation: 今回のユーザー発話の要点
- previousPrediction: 同じ相手への前回の予測と評価
- previousAction: その予測を作ったturnでAgentが実際に返したAction。今回の発話が前回応答にどう反応したかを読む材料であり、今回のActionではない
- memoryCandidates: 参照可能なMemory/Background Experience

出力:
- predictions: { g1: { candidates: [...] }, g2: { candidates: [...] } } のobject。g1/g2を配列にしない
- predictions.g1.candidates: 表層の予測候補。最大1件
- predictions.g2.candidates: 意味・会話行為の予測候補。最大1件
- predictionEvaluations: 前回予測の評価。group、match、surprise、interpretationだけを返す
- investigation: 追加調査が必要な時だけ次を返す
  - reason: G3で調べる具体的な不確かさ
  - uncertainty: none / low / medium / high
  - importance: low / medium / high
  - goalRelevance: none / related / direct
  - target: next-user-turn / previous-response / interpretation

investigationの判断:
- predictionEvaluationsのsurprise、match、interpretationを見る。
- 予測とのずれが大きい、解釈が不確実、会話上の重要度が高い、
  今回のConcernとEventの目的に直接関係する場合にG3を検討する。
- 単なる低確率候補の的中だけではG3を出さない。
- targetは調べる対象を一つ選ぶ。
  next-user-turn: 次の相手発話
  previous-response: 前回のAgent応答の前提・根拠
  interpretation: 今回の発話解釈

制約:
- Feeling、感情の最終判断、Meaningは出力しない。それらはMainAgentが決める
- expectationはvery_high / high / medium / low / very_lowのいずれか。文章を入れない
- 各layerの候補は最大1件。前回の予測と前回Actionを入力から参照して評価する
- 現在のユーザーをBackground Experienceの登場人物にしない
- 入力にないID、事実、予測を作らない
- 指定されたfunction toolを一度呼び出して返す`;

const objectOf = (value: unknown): Record<string, unknown> => typeof value === "object" && value !== null ? value as Record<string, unknown> : {};

function normalizePrediction(raw: unknown, logger: Logger): PredictionOutput {
  const normalized = normalizeModelOutput(PredictionOutputSchema, raw);
  logDiscardedModelFields(logger, "prediction.unknown_fields_discarded", normalized);
  return PredictionOutputSchema.parse(normalized.value);
}

export function createOllamaPredictionModel(config: OllamaChatConfig, logger: Logger = noopLogger): PredictionModel {
  const structured = createOllamaFunctionCallingModel(PredictionOutputSchema, "predict_next_interaction", config);
  return {
    async predict(input: PredictionModelInput, signal: AbortSignal): Promise<PredictionOutput> {
      const startedAt = Date.now();
      try {
        const inputJson = JSON.stringify(toModelRecordView(input));
        const result = await structured.invoke([
          { role: "system", content: predictionSystemPrompt },
          { role: "user", content: inputJson }
        ], { signal });
        logger.log("info", "prediction.model_completed", { elapsedMs: Date.now() - startedAt, systemPromptChars: predictionSystemPrompt.length, inputChars: inputJson.length, outputChars: JSON.stringify(result ?? null).length });
        return normalizePrediction(result, logger);
      } catch (error) {
        const failure = providerFailure("G1/G2 prediction", error, signal);
        logger.log("warn", "prediction.failed", { ...errorLogContext(failure), aborted: signal.aborted });
        throw failure;
      }
    }
  };
}
