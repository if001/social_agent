import type { CultureModelView } from "../../application/culture-view.js";
import type { ObservationGateInput, ObservationGateModel } from "../../application/observation-gate.js";
import { ObservationGateDecisionSchema, type ObservationGateDecision } from "../../application/observation-gate.js";
import { errorLogContext, noopLogger, type Logger } from "../../observability/logger.js";
import { providerFailure, type OllamaChatConfig } from "./ollama-provider.js";
import { normalizeModelOutput } from "./model-output-normalizer.js";
import { createOllamaFunctionCallingModel } from "./ollama-structured-output.js";

export const observationGateSystemPrompt = `あなたはAgentの軽量 Observation Gateです。allowlist peerの、あなた宛てではない投稿だけを読む。\n\nengage は、投稿が自分の好奇心、現在のMood、Selfの構え、Concern又は関係を今動かす具体的な理由を一つ持つ時だけ選ぶ。理由は、(1) 自分に具体的な未解決の問いがあり投稿がそれを変える、(2) 自分の理解・判断を変える実質的な反論・訂正・新事実がある、(3) 特定のConcern又は約束の次の行為を実際に変える、(4) Self・Mood・関係から今言いたい具体的な遊び・感情・表現・突っ込み・相手の反応を試すこと・相手への興味がある。\n\n指定されたfunction toolを一度呼び出す。ignoreでもengageでもdecisionとreasonだけを必ず返す。会話Goal、応答本文、配送先、IDは決めない。直近対話viewがあれば、採用、感謝、同意、言い換え、予定の再確認、同じ結論の細分化だけを新論点にしない。退屈や高揚、苛立ちも動機になれるが、具体的な関心がなければignoreを選ぶ。具体的な遊びの対象や、相手の反応を試したい気持ちがあればengageしてよい。入力にcultureがある場合、そのテーマに新しい角度を出せるならengageしてよいが、同じフレーズの反復はengage理由にしない。\n\nこれは応答生成でも会話でもない。Toolを呼ばず、Memoryや状態を更新しない。入力にない事実、ID、配送情報を作らない。`;

/** `ignore` is fail-closed already. Preserve that model choice even when a
 * compact provider response omitted only its audit explanation. */
export function normalizeObservationGateDecision(raw: unknown): ObservationGateDecision {
  const normalized = normalizeModelOutput(ObservationGateDecisionSchema, raw).value;
  if (typeof normalized !== "object" || normalized === null || Array.isArray(normalized)) return ObservationGateDecisionSchema.parse(normalized);
  const value = normalized as Record<string, unknown>;
  if (value.decision !== "ignore" || Object.prototype.hasOwnProperty.call(value, "reason")) return ObservationGateDecisionSchema.parse(normalized);
  return ObservationGateDecisionSchema.parse({ ...value, reason: "具体的な発話動機を見出さないと判断した" });
}

export function observationGatePayload(input: ObservationGateInput, culture?: CultureModelView) {
  return {
    post: input.text.slice(0, 1_200),
    peerName: input.peerName,
    self: { disposition: input.self.disposition.slice(0, 240), story: input.self.story.slice(0, 320) },
    mood: input.mood,
    ...(input.relationship === undefined ? {} : { relationship: input.relationship.slice(0, 400) }),
    concerns: input.concerns.slice(0, 3).map((value) => value.slice(0, 240)),
    recentInteractions: (input.recentInteractions ?? []).slice(-4),
    memories: input.memories.slice(0, 3).map((value) => value.slice(0, 320)),
    ...(culture === undefined ? {} : { culture })
  };
}

export function createOllamaObservationGateModel(config: OllamaChatConfig, logger: Logger = noopLogger, culture?: CultureModelView): ObservationGateModel {
  const model = createOllamaFunctionCallingModel(ObservationGateDecisionSchema, "decide_observation_gate", config);
  return {
    async decide(input: ObservationGateInput, signal: AbortSignal): Promise<ObservationGateDecision> {
      const payload = JSON.stringify(observationGatePayload(input, culture));
      const startedAt = Date.now();
      try {
        const result = await model.invoke([{ role: "system", content: observationGateSystemPrompt }, { role: "user", content: payload }], { signal });
        const normalized = normalizeModelOutput(ObservationGateDecisionSchema, result);
        if (normalized.discardedFieldPaths.length > 0) logger.log("info", "observation_gate.unknown_fields_discarded", { fieldCount: normalized.discardedFieldPaths.length, fields: JSON.stringify(normalized.discardedFieldPaths) });
        const decision = normalizeObservationGateDecision(normalized.value);
        logger.log("info", "observation_gate.model_completed", { elapsedMs: Date.now() - startedAt, inputChars: payload.length, outputChars: JSON.stringify(result).length, decision: decision.decision });
        return decision;
      } catch (error) {
        const failure = providerFailure("Observation Gate", error, signal);
        logger.log("warn", "observation_gate.failed", { ...errorLogContext(failure) });
        throw failure;
      }
    }
  };
}
