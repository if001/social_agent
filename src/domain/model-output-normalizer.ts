import { z } from "zod";

type JsonSchema = Record<string, unknown>;
export type ModelOutputNormalization = { readonly value: unknown; readonly discardedFieldPaths: readonly string[] };
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

function dereference(schema: JsonSchema, root: JsonSchema): JsonSchema {
  const reference = schema.$ref;
  if (typeof reference !== "string" || !reference.startsWith("#/$defs/")) return schema;
  const definitions = root.$defs;
  const value = isRecord(definitions) ? definitions[reference.slice("#/$defs/".length)] : undefined;
  return isRecord(value) ? value : schema;
}
function primitiveMatches(value: unknown, schema: JsonSchema): boolean {
  if (schema.type === "object") return isRecord(value);
  if (schema.type === "array") return Array.isArray(value);
  if (schema.type === "string") return typeof value === "string";
  if (schema.type === "number" || schema.type === "integer") return typeof value === "number";
  if (schema.type === "boolean") return typeof value === "boolean";
  if (schema.type === "null") return value === null;
  return true;
}
function branchScore(value: unknown, candidate: JsonSchema, root: JsonSchema): number {
  const schema = dereference(candidate, root);
  if (!primitiveMatches(value, schema)) return -1_000;
  if (!isRecord(value)) return 0;
  const properties = isRecord(schema.properties) ? schema.properties : {};
  return Object.entries(properties).reduce((score, [key, property]) => {
    if (!isRecord(property) || !(key in value)) return score;
    if ("const" in property && value[key] === property.const) return score + 100;
    if (Array.isArray(property.enum) && property.enum.includes(value[key])) return score + 20;
    return score + 1;
  }, 0);
}
function chooseBranch(value: unknown, schema: JsonSchema, root: JsonSchema): JsonSchema {
  const branches = Array.isArray(schema.oneOf) ? schema.oneOf : Array.isArray(schema.anyOf) ? schema.anyOf : undefined;
  if (branches === undefined) return dereference(schema, root);
  const choices = branches.filter(isRecord);
  return choices.reduce((best, candidate) => branchScore(value, candidate, root) > branchScore(value, best, root) ? candidate : best, choices[0] ?? schema);
}
function project(value: unknown, schema: JsonSchema, root: JsonSchema, path: string, discarded: string[]): unknown {
  const selected = dereference(chooseBranch(value, schema, root), root);
  if (Array.isArray(value)) {
    const items = isRecord(selected.items) ? selected.items : undefined;
    return items === undefined ? value : value.map((item, index) => project(item, items, root, `${path}/${String(index)}`, discarded));
  }
  if (!isRecord(value)) return value;
  const properties = isRecord(selected.properties) ? selected.properties : undefined;
  const additional = selected.additionalProperties;
  if (properties === undefined && additional === undefined) return value;
  return Object.fromEntries(Object.entries(value).flatMap(([key, nested]) => {
    const fieldSchema = properties?.[key];
    if (isRecord(fieldSchema)) return [[key, project(nested, fieldSchema, root, `${path}/${key}`, discarded)]];
    if (additional === false) { discarded.push(`${path}/${key}`); return []; }
    return [[key, isRecord(additional) ? project(nested, additional, root, `${path}/${key}`, discarded) : nested]];
  }));
}

/** Drops only fields outside a strict output schema; validation of known fields remains strict. */
export function normalizeModelOutput(schema: z.ZodType, value: unknown): ModelOutputNormalization {
  const jsonSchema = z.toJSONSchema(schema) as JsonSchema;
  const discardedFieldPaths: string[] = [];
  return { value: project(value, jsonSchema, jsonSchema, "", discardedFieldPaths), discardedFieldPaths };
}
export function parseNormalizedModelOutput<T>(schema: z.ZodType<T>, value: unknown): T { return schema.parse(normalizeModelOutput(schema, value).value); }
export function safeParseNormalizedModelOutput<T>(schema: z.ZodType<T>, value: unknown): z.ZodSafeParseResult<T> { return schema.safeParse(normalizeModelOutput(schema, value).value); }
