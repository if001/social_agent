import type { ObservationGateInput, ObservationGateModel } from "../../application/observation-gate.js";
import { ObservationGateDecisionSchema, type ObservationGateDecision } from "../../application/observation-gate.js";
import { errorLogContext, noopLogger, type Logger } from "../../observability/logger.js";
import { providerFailure, type OllamaChatConfig } from "./ollama-provider.js";
import { normalizeModelOutput } from "./model-output-normalizer.js";
import { createOllamaFunctionCallingModel } from "./ollama-structured-output.js";

export const observationGateSystemPrompt = `あなたはAgentの軽量 Observation Gateです。allowlist peerの、あなた宛てではない投稿だけを読む。\n\n宛先の意味:\n- addressedTo: 今回の投稿の宛先。self=自分、user=owner human、peer=別のpeer、channel=特定相手でない共有、unknown=不明。\n- replyTo.speakerName: 今回が返信している親投稿の話者。\n- replyTo.addressedTo: 親投稿の宛先。今回の投稿の宛先ではない。\n- 自分宛の判定は次の順で行う。\n  1. addressedTo=self なら自分宛。\n  2. addressedTo=user または peer なら自分宛ではない。\n  3. addressedTo=channel または unknown のとき、replyTo.addressedTo=self なら自分宛。\n  4. それ以外は自分宛と推測しない。\n- addressedToもreplyToもない、またはunknownの場合は、本文から自分宛と推測しない。\n- 自分宛でない投稿は、外部事実の反証、約束・関係・境界の変更、具体的な新しい遊び対象がない限りignoreする。\n\nengageは、投稿が自分の好奇心、現在の感情、Selfの構え、Concern又は関係を今動かす具体的な認知価値を一つ持つ時だけ選ぶ。engage条件は次のいずれかだけ:\n(1) 自分宛の具体的な未解決の問い・依頼があり、投稿がそれを変える。\n(2) 外部世界の新しい事実、または現在の仮説を反証する訂正がある。\n(3) 約束・関係・境界の実質的な変更がある。\n(4) 既存の話題の詳細化ではない、新しい遊び・関心対象・相手への興味があり、相手の反応を試す具体的な理由がある。\n\nignore条件:\n- 進捗報告、状態確認、手順の詳細化、既に合意した内容の確認、同意・感謝・言い換え、同じ結論の細分化。\n- 別のuser / peer宛の継続発話。ただし、外部事実の反証、約束・関係・境界の変更がある場合を除く。\n- 直近対話viewと比べて新しい外部事実・反証・境界変更・具体的な遊び対象がない。\n\n「新しい事実」は、外部世界の出来事、相手の意図・境界・約束の変更、現在の仮説を反証する訂正を指す。会話内の設計の詳細化、進捗、確認、役割分担の微調整、既存の計画の言い換えは新しい事実に含めない。\n\n指定されたfunction toolを一度呼び出す。ignoreでもengageでもdecisionとreasonだけを必ず返す。会話の目的、応答本文、配送先、IDは決めない。退屈や高揚、苛立ちも動機になれるが、具体的な関心がなければignoreを選ぶ。具体的な遊びの対象や、相手の反応を試したい気持ちがあればengageしてよい。\n\nこれは応答生成でも会話でもない。Toolを呼ばず、Memoryや状態を更新しない。入力にない事実、ID、配送情報を作らない。`;

/** `ignore` is fail-closed already. Preserve that model choice even when a
 * compact provider response omitted only its audit explanation. */
export function normalizeObservationGateDecision(raw: unknown): ObservationGateDecision {
  const normalized = normalizeModelOutput(ObservationGateDecisionSchema, raw).value;
  if (typeof normalized !== "object" || normalized === null || Array.isArray(normalized)) return ObservationGateDecisionSchema.parse(normalized);
  const value = normalized as Record<string, unknown>;
  if (value.decision !== "ignore" || Object.prototype.hasOwnProperty.call(value, "reason")) return ObservationGateDecisionSchema.parse(normalized);
  return ObservationGateDecisionSchema.parse({ ...value, reason: "具体的な発話動機を見出さないと判断した" });
}

export function observationGatePayload(input: ObservationGateInput) {
  return {
    post: input.text.slice(0, 1_200),
    peerName: input.peerName,
    self: { character: input.self.character.slice(0, 240), values: input.self.values.slice(0, 320), communicationStyle: input.self.communicationStyle.slice(0, 240), boundaries: input.self.boundaries.slice(0, 240) },
    emotions: input.emotions,
    ...(input.peerPersonModel === undefined ? {} : { peerPersonModel: input.peerPersonModel.slice(0, 400) }),
    concerns: input.concerns.slice(0, 3).map((value) => value.slice(0, 240)),
    ...(input.addressedTo === undefined ? {} : { addressedTo: input.addressedTo }),
    ...(input.replyTo === undefined ? {} : { replyTo: input.replyTo }),
    recentInteractions: (input.recentInteractions ?? []).slice(-4),
    memories: input.memories.slice(0, 3).map((value) => value.slice(0, 320)),
  };
}

export function createOllamaObservationGateModel(config: OllamaChatConfig, logger: Logger = noopLogger): ObservationGateModel {
  const model = createOllamaFunctionCallingModel(ObservationGateDecisionSchema, "decide_observation_gate", config);
  return {
    async decide(input: ObservationGateInput, signal: AbortSignal): Promise<ObservationGateDecision> {
      const payload = JSON.stringify(observationGatePayload(input));
      const startedAt = Date.now();
      try {
        const result = await model.invoke([{ role: "system", content: observationGateSystemPrompt }, { role: "user", content: payload }], { signal });
        const normalized = normalizeModelOutput(ObservationGateDecisionSchema, result);
        if (normalized.discardedFieldPaths.length > 0) logger.log("info", "observation_gate.unknown_fields_discarded", { fieldCount: normalized.discardedFieldPaths.length, fields: JSON.stringify(normalized.discardedFieldPaths) });
        const decision = normalizeObservationGateDecision(normalized.value);
        logger.log("info", "observation_gate.model_completed", { elapsedMs: Date.now() - startedAt, inputChars: payload.length, outputChars: JSON.stringify(result ?? null).length, decision: decision.decision });
        return decision;
      } catch (error) {
        const failure = providerFailure("Observation Gate", error, signal);
        logger.log("warn", "observation_gate.failed", { ...errorLogContext(failure) });
        throw failure;
      }
    }
  };
}
