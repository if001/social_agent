import type { ConversationLifecycleModel, ConversationLifecycleInput, ConversationTransition } from "../../application/conversation-lifecycle.js";
import { ConversationTransitionSchema } from "../../application/conversation-lifecycle.js";
import { modelOutputJsonSchema } from "./model-json-schema.js";
import { createOllamaChatModel, providerFailure, type OllamaChatConfig } from "./ollama-provider.js";
import { parseModelJson } from "./model-json-parser.js";
import { logDiscardedModelFields, normalizeModelOutput } from "./model-output-normalizer.js";
import { noopLogger, type Logger } from "../../observability/logger.js";

const schema = ConversationTransitionSchema;
const contentOf = (value: unknown): string => typeof value === "string" ? value : Array.isArray(value) ? value.map((part) => typeof part === "object" && part !== null && typeof (part as Record<string, unknown>).text === "string" ? (part as Record<string, unknown>).text : "").join("") : "";

export const conversationLifecycleSystemPrompt = "あなたは会話の区切りを判定する。会話のGoalが十分満たされたらcomplete、関心を失った・続けたくないならabandon、まだ続くか判断不能ならcontinueを返す。発話しなかったことだけで終了にしない。JSON文字列だけを返す。";

export function createOllamaConversationLifecycleModel(config: OllamaChatConfig, logger: Logger = noopLogger): ConversationLifecycleModel {
  const model = createOllamaChatModel({ ...config, think: "low" }).withConfig({ format: modelOutputJsonSchema(schema) });
  return { async decide(input: ConversationLifecycleInput, signal: AbortSignal): Promise<ConversationTransition> {
    try {
      const payload = JSON.stringify({ goal: input.goal.slice(0, 400), mode: input.mode, observation: input.observation.slice(0, 700), action: input.action });
      const result = await model.invoke([{ role: "system", content: conversationLifecycleSystemPrompt }, { role: "user", content: payload }], { signal });
      const normalized = normalizeModelOutput(schema, parseModelJson(contentOf(result.content)));
      logDiscardedModelFields(logger, "conversation_lifecycle.unknown_fields_discarded", normalized);
      return schema.parse(normalized.value);
    } catch (error) { throw providerFailure("Conversation lifecycle", error, signal); }
  } };
}
