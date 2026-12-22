import type { IdleConversationModel, ResumableConversation } from "../../application/idle-conversation-gate.js";
import { IdleConversationDecisionSchema, type IdleConversationDecision } from "../../application/idle-conversation-gate.js";
import type { AgentCoreInput } from "../../domain/contracts.js";
import { errorLogContext, noopLogger, type Logger } from "../../observability/logger.js";
import { providerFailure, type OllamaChatConfig } from "./ollama-provider.js";
import { normalizeModelOutput } from "./model-output-normalizer.js";
import { describePersonModel } from "../../application/other-person-model.js";
import { createOllamaFunctionCallingModel } from "./ollama-structured-output.js";

export const idleConversationGateSystemPrompt = `あなたはAgentの軽量 Idle Conversation Gateです。idle Eventで、既存のpeer Conversationを再開するか、新しいpeer会話を始めるか、通常のchannel / user応答に任せるかだけを判定する。resumeは、最後のメッセージに未解決の問い・約束・関心があり、今続ける具体的な理由がある場合だけ選ぶ。礼儀、返信待ち、継続自体、退屈しのぎだけでは選ばない。initiateはallowlist peerへ今始める具体的な動機がある場合だけ選ぶ。候補は入力順のindexだけを返し、ID、本文、会話の目的、配送先を作らない。指定されたfunction toolを一度呼び出す。`;
export function idleConversationGatePayload(input: AgentCoreInput, candidates: readonly ResumableConversation[], peers: readonly { readonly displayName: string }[], recentSummaries: readonly { readonly summary: string }[]) {
  return {
    event: input.observation.summary.slice(0, 800),
    self: { character: (input.currentSelf.character ?? "").slice(0, 320), values: (input.currentSelf.values ?? "").slice(0, 320), communicationStyle: (input.currentSelf.communicationStyle ?? "").slice(0, 240), boundaries: (input.currentSelf.boundaries ?? "").slice(0, 240) },
    emotions: input.emotionEpisodes.filter(({ status }) => status === "active" || status === "residual").slice(0, 8).map((episode) => `${episode.emotion}:${episode.status}:${episode.intensity}${episode.status === "residual" ? "" : `:${episode.targetLabel}`}`),
    concerns: input.state.concerns.slice(0, 3).map(({ focus }) => focus.slice(0, 240)),
    otherPersonModels: input.otherPersonModels.slice(0, 6).map((model) => describePersonModel(model).slice(0, 400)),
    memories: input.memories.slice(0, 3).map(({ content }) => content.slice(0, 320)),
    recentSummaries: recentSummaries.map(({ summary }) => summary.slice(0, 240)),
    resumableConversations: candidates,
    peers,
  };
}

export function createOllamaIdleConversationGateModel(config: OllamaChatConfig, logger: Logger = noopLogger): IdleConversationModel {
  const model = createOllamaFunctionCallingModel(IdleConversationDecisionSchema, "decide_idle_conversation", config);
  return { async decide(input, candidates, peers, recentSummaries, signal): Promise<IdleConversationDecision> {
    const payload = JSON.stringify(idleConversationGatePayload(input, candidates, peers, recentSummaries));
    const startedAt = Date.now();
    try {
      const result = await model.invoke([{ role: "system", content: idleConversationGateSystemPrompt }, { role: "user", content: payload }], { signal });
      const normalized = normalizeModelOutput(IdleConversationDecisionSchema, result);
      if (normalized.discardedFieldPaths.length > 0) logger.log("info", "idle_conversation_gate.unknown_fields_discarded", { fieldCount: normalized.discardedFieldPaths.length, fields: JSON.stringify(normalized.discardedFieldPaths) });
      const decision = IdleConversationDecisionSchema.parse(normalized.value);
      logger.log("info", "idle_conversation_gate.model_completed", { elapsedMs: Date.now() - startedAt, inputChars: payload.length, outputChars: JSON.stringify(result ?? null).length, decision: decision.decision });
      return decision;
    } catch (error) { const failure = providerFailure("Idle Conversation Gate", error, signal); logger.log("warn", "idle_conversation_gate.failed", { ...errorLogContext(failure) }); throw failure; }
  } };
}
