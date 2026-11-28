import type { ConversationMemoryQueryModel } from "../../application/conversation-memory-context.js";
import { ConversationMemoryQuerySchema } from "../../application/conversation-memory-context.js";
import { createOllamaChatModel, type OllamaChatConfig } from "./ollama-provider.js";
import { modelOutputJsonSchema } from "./model-json-schema.js";
import { parseModelJson } from "./model-json-parser.js";
import { logDiscardedModelFields, normalizeModelOutput } from "./model-output-normalizer.js";
import { noopLogger, type Logger } from "../../observability/logger.js";
const content = (value: unknown): string => typeof value === "string" ? value : "";
export function createOllamaConversationMemoryQueryModel(config: OllamaChatConfig, logger: Logger = noopLogger): ConversationMemoryQueryModel {
  const model = createOllamaChatModel({ ...config, think: "low" }).withConfig({ format: modelOutputJsonSchema(ConversationMemoryQuerySchema) });
  return { async query(input, signal) { const result = await model.invoke([{ role: "system", content: "会話に関係する過去Memoryを探す短い検索queryだけをJSONで返す。ID、Goal、事実、応答本文は作らない。" }, { role: "user", content: JSON.stringify(input) }], { signal }); const normalized = normalizeModelOutput(ConversationMemoryQuerySchema, parseModelJson(content(result.content))); logDiscardedModelFields(logger, "conversation_memory_query.unknown_fields_discarded", normalized); return ConversationMemoryQuerySchema.parse(normalized.value); } };
}
