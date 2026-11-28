import { z } from "zod";

export type ModelJsonSchema = Record<string, unknown> & { readonly type: "object" };

function withoutProviderNoise(value: unknown, allowUnknownFields: boolean): unknown {
  if (Array.isArray(value)) return value.map((item) => withoutProviderNoise(item, allowUnknownFields));
  if (typeof value !== "object" || value === null) return value;
  return Object.fromEntries(Object.entries(value)
    .filter(([key, item]) => key !== "$schema" && !(key === "pattern" && typeof item === "string"))
    .map(([key, item]) => [key, key === "additionalProperties" && item === false && allowUnknownFields ? true : withoutProviderNoise(item, allowUnknownFields)]));
}

/** Strict schema for Tool arguments and other authority boundaries. */
export function modelJsonSchema(schema: z.ZodType): ModelJsonSchema {
  return withoutProviderNoise(z.toJSONSchema(schema), false) as ModelJsonSchema;
}

/** Provider-facing schema for a final LLM output. Runtime drops unknown fields before strict validation. */
export function modelOutputJsonSchema(schema: z.ZodType): ModelJsonSchema {
  return withoutProviderNoise(z.toJSONSchema(schema), true) as ModelJsonSchema;
}
