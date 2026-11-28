import type { ConversationMemoryQueryModel } from "../../application/conversation-memory-context.js";
import { ConversationMemoryQuerySchema } from "../../application/conversation-memory-context.js";
import { createOllamaChatModel, type OllamaChatConfig } from "./ollama-provider.js";
import { modelJsonSchema } from "./model-json-schema.js";
import { parseModelJson } from "./model-json-parser.js";
const content = (value: unknown): string => typeof value === "string" ? value : "";
export function createOllamaConversationMemoryQueryModel(config: OllamaChatConfig): ConversationMemoryQueryModel {
  const model = createOllamaChatModel({ ...config, think: "low" }).withConfig({ format: modelJsonSchema(ConversationMemoryQuerySchema) });
  return { async query(input, signal) { const result = await model.invoke([{ role: "system", content: "会話に関係する過去Memoryを探す短い検索queryだけをJSONで返す。ID、Goal、事実、応答本文は作らない。" }, { role: "user", content: JSON.stringify(input) }], { signal }); return ConversationMemoryQuerySchema.parse(parseModelJson(content(result.content))); } };
}
