import type { ConversationMemoryQueryModel } from "../../application/conversation-memory-context.js";
import { ConversationMemoryQuerySchema } from "../../application/conversation-memory-context.js";
import type { OllamaChatConfig } from "./ollama-provider.js";
import { logDiscardedModelFields, normalizeModelOutput } from "./model-output-normalizer.js";
import { noopLogger, type Logger } from "../../observability/logger.js";
import { createOllamaFunctionCallingModel } from "./ollama-structured-output.js";
export function createOllamaConversationMemoryQueryModel(config: OllamaChatConfig, logger: Logger = noopLogger): ConversationMemoryQueryModel {
  const model = createOllamaFunctionCallingModel(ConversationMemoryQuerySchema, "compose_conversation_memory_query", config);
  return { async query(input, signal) { const result = await model.invoke([{ role: "system", content: "会話に関係する過去Memoryを探す短い検索queryだけを返す。ID、Goal、事実、応答本文は作らない。compose_conversation_memory_queryを一度呼び出して返す。" }, { role: "user", content: JSON.stringify(input) }], { signal }); const normalized = normalizeModelOutput(ConversationMemoryQuerySchema, result); logDiscardedModelFields(logger, "conversation_memory_query.unknown_fields_discarded", normalized); return ConversationMemoryQuerySchema.parse(normalized.value); } };
}
