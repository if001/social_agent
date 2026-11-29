import type { z } from "zod";

import { modelOutputJsonSchema } from "./model-json-schema.js";
import { createOllamaChatModel, type OllamaChatConfig } from "./ollama-provider.js";

/**
 * Creates the only direct-Ollama structured-output path.  A plain JSON Schema
 * deliberately keeps unknown fields available to Runtime's common normalizer.
 */
export function createOllamaFunctionCallingModel(schema: z.ZodType, functionName: string, config: OllamaChatConfig) {
  return createOllamaChatModel({ ...config, think: "low" }).withStructuredOutput(
    modelOutputJsonSchema(schema),
    { name: functionName, method: "functionCalling" }
  );
}
