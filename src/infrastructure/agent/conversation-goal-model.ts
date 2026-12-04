import type { CultureModelView } from "../../application/culture-view.js";
import type { ConversationGoalModel } from "../../application/conversation-goal.js";
import { ConversationGoalSchema, type ConversationGoal } from "../../application/conversation-goal.js";
import type { ObservationGateInput } from "../../application/observation-gate.js";
import { errorLogContext, noopLogger, type Logger } from "../../observability/logger.js";
import { providerFailure, type OllamaChatConfig } from "./ollama-provider.js";
import { normalizeModelOutput } from "./model-output-normalizer.js";
import { createOllamaFunctionCallingModel } from "./ollama-structured-output.js";

export const conversationGoalFunctionName = "compose_conversation_goal";
export const conversationGoalSystemPrompt = `あなたはAgentの会話Goal Composerです。応答本文や配送先は作らない。入力の投稿、activeConcern、Agent自身が今動いた理由から、この会話で自分がやりたいことを一つだけ、1文・80文字以内で決める。Goalには入力にある具体的な対象と、確かめる・比べる・聞くなどの行為を含める。入力にない事実や固有名詞を作らず、「深める」「考える」「関係性」「あり方」だけのGoalにしない。addressedToがself以外なら、その発話を自分宛てと解釈せず、replyToがあれば相手が誰との会話に割り込んだのかを確認する。会話固有の略語・造語をそのまま使わず、対象と行為が分かる表現にする。Goalは、確かめたい・知りたい（inquiry）、伝えたい・見せたい（share）、遊びたい・試したい・競争したい・茶化したい（play）、この人がどんな人か知りたい（know-peer）のどれかへ向く。modeはそのGoalの向きに合わせる。投稿が調査報告で関係が薄いならknow-peerもよい。退屈や遊びたい気分で、具体的な遊びの対象があるならplayもよい。recentInteractionsは同じ相手との短い直近対話viewであり、直前の流れや繰り返しを読む補助にだけ使う。返信すること、礼儀、協力関係の維持、予定の反復をGoalにしない。複数の目的、根拠の列挙、観測条件、相手への依頼、次の質問、複数案を一つのGoalへ詰めない。例:「駒井展の前期後期の出自を公式で確かめたい」「12/4に何を観測するかシロと揃えたい」。入力にcultureがある場合、そのテーマは開かれた問いであり、答えを固定しない。同じフレーズを繰り返さず、現在のConcern、Mood、経験に基づいてplay / know-peerの対象にできる。投稿にない事実、ID、相手の内心、実行手順を作らない。${conversationGoalFunctionName}を一度呼び出して返す。`;
export const conversationGoalRepairSystemPrompt = `あなたはAgentの会話Goal Composerのrepair担当です。応答本文や配送先は作らない。渡された同じ入力とvalidation issueだけを使う。goalはこの会話で自分がやりたい具体的な目的（確かめる・伝える・遊ぶ・相手を知る）であり、1文・80文字以内・1目的に限る。根拠、条件分岐、依頼、次の質問、複数案を含めない。返信、礼儀、会話の継続そのものを目的にしない。modeはgoalの向きに合わせる。投稿にない事実、ID、相手の内心、実行手順を作らない。${conversationGoalFunctionName}を一度呼び出して返す。`;

export function conversationGoalPayload(input: ObservationGateInput, reason: string, culture?: CultureModelView) {
  return {
    post: input.text.slice(0, 1_200),
    counterpart: input.peerName,
    reason: reason.slice(0, 240),
    self: input.self,
    mood: input.mood,
    ...(input.relationship === undefined ? {} : { relationship: input.relationship.slice(0, 400) }),
    ...(input.addressedTo === undefined ? {} : { addressedTo: input.addressedTo }),
    ...(input.replyTo === undefined ? {} : { replyTo: input.replyTo }),
    ...(input.activeConcern === undefined ? {} : { activeConcern: input.activeConcern }),
    concerns: input.concerns.slice(0, 3),
    recentInteractions: (input.recentInteractions ?? []).slice(-4),
    memories: input.memories.slice(0, 5),
    ...(culture === undefined ? {} : { culture })
  };
}

export function createOllamaConversationGoalModel(config: OllamaChatConfig, logger: Logger = noopLogger, culture?: CultureModelView): ConversationGoalModel {
  // Keep a plain JSON Schema here so Runtime can discard unexpected model fields
  // before applying the strict domain schema below.
  const model = createOllamaFunctionCallingModel(ConversationGoalSchema, conversationGoalFunctionName, config);
  const payloadFor = (input: ObservationGateInput, reason: string) => JSON.stringify(conversationGoalPayload(input, reason, culture));
  const invoke = async (system: string, payload: string, signal: AbortSignal): Promise<ConversationGoal> => {
    const startedAt = Date.now();
    try {
      const result = await model.invoke([{ role: "system", content: system }, { role: "user", content: payload }], { signal });
      const normalized = normalizeModelOutput(ConversationGoalSchema, result);
      if (normalized.discardedFieldPaths.length > 0) logger.log("info", "conversation_goal.unknown_fields_discarded", { fieldCount: normalized.discardedFieldPaths.length, fields: JSON.stringify(normalized.discardedFieldPaths) });
      const goal = ConversationGoalSchema.parse(normalized.value);
      logger.log("info", "conversation_goal.model_completed", { elapsedMs: Date.now() - startedAt, inputChars: payload.length, outputChars: JSON.stringify(result).length });
      return goal;
    } catch (error) {
      const failure = providerFailure("Conversation Goal", error, signal);
      logger.log("warn", "conversation_goal.failed", { ...errorLogContext(failure) });
      throw failure;
    }
  };
  return { async compose(input: ObservationGateInput, reason: string, signal: AbortSignal): Promise<ConversationGoal> {
    return invoke(conversationGoalSystemPrompt, payloadFor(input, reason), signal);
  }, async repair(input: ObservationGateInput, reason: string, issue: string, signal: AbortSignal): Promise<ConversationGoal> {
    return invoke(conversationGoalRepairSystemPrompt, JSON.stringify({ input: JSON.parse(payloadFor(input, reason)) as unknown, validationIssues: issue }), signal);
  } };
}
