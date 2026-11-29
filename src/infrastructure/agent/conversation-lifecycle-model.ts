import type { ConversationLifecycleModel, ConversationLifecycleInput, ConversationTransition } from "../../application/conversation-lifecycle.js";
import { ConversationTransitionSchema } from "../../application/conversation-lifecycle.js";
import { providerFailure, type OllamaChatConfig } from "./ollama-provider.js";
import { logDiscardedModelFields, normalizeModelOutput } from "./model-output-normalizer.js";
import { noopLogger, type Logger } from "../../observability/logger.js";
import { createOllamaFunctionCallingModel } from "./ollama-structured-output.js";

const schema = ConversationTransitionSchema;
export const conversationLifecycleSystemPrompt = "あなたは会話の区切りを判定する。会話のGoalが十分満たされたらcomplete、関心を失った・続けたくないならabandon、まだ続くか判断不能ならcontinueを返す。発話しなかったことだけで終了にしない。conversation_lifecycle_transitionを一度呼び出して返す。";

export function createOllamaConversationLifecycleModel(config: OllamaChatConfig, logger: Logger = noopLogger): ConversationLifecycleModel {
  const model = createOllamaFunctionCallingModel(schema, "conversation_lifecycle_transition", config);
  return { async decide(input: ConversationLifecycleInput, signal: AbortSignal): Promise<ConversationTransition> {
    try {
      const payload = JSON.stringify({ goal: input.goal.slice(0, 400), mode: input.mode, observation: input.observation.slice(0, 700), action: input.action });
      const result = await model.invoke([{ role: "system", content: conversationLifecycleSystemPrompt }, { role: "user", content: payload }], { signal });
      const normalized = normalizeModelOutput(schema, result);
      logDiscardedModelFields(logger, "conversation_lifecycle.unknown_fields_discarded", normalized);
      return schema.parse(normalized.value);
    } catch (error) { throw providerFailure("Conversation lifecycle", error, signal); }
  } };
}
