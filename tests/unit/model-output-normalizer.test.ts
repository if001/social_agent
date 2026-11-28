import { describe, expect, it } from "vitest";
import { z } from "zod";

import { logDiscardedModelFields, normalizeModelOutput, parseNormalizedModelOutput } from "../../src/infrastructure/agent/model-output-normalizer.js";
import { EventExperienceSchema } from "../../src/application/experience-integration.js";
import { modelJsonSchema, modelOutputJsonSchema } from "../../src/infrastructure/agent/model-json-schema.js";

describe("model output normalizer", () => {
  it("FR-13, AC-26: discards unknown root and nested fields before strict validation", () => {
    const schema = z.object({ event: EventExperienceSchema }).strict();
    const normalized = normalizeModelOutput(schema, {
      event: { summary: "確認した", facts: ["事実"], memories: [] },
      relationship: { description: "別判断のfield" }
    });

    expect(normalized.value).toEqual({ event: { summary: "確認した", facts: ["事実"] } });
    expect(normalized.discardedFieldPaths).toEqual(["/event/memories", "/relationship"]);
    expect(schema.parse(normalized.value)).toEqual({ event: { summary: "確認した", facts: ["事実"] } });
  });

  it("NFR-23, AC-26: does not repair missing or invalid known fields", () => {
    expect(() => parseNormalizedModelOutput(EventExperienceSchema, { summary: "確認した", facts: "配列ではない", memories: [] })).toThrow();
    expect(() => parseNormalizedModelOutput(EventExperienceSchema, { memories: [] })).toThrow();
  });

  it("FR-13: chooses the matching discriminated union branch", () => {
    const schema = z.discriminatedUnion("operation", [
      z.object({ operation: z.literal("upsert"), description: z.string() }).strict(),
      z.object({ operation: z.literal("remove") }).strict()
    ]);
    expect(parseNormalizedModelOutput(schema, { operation: "remove", description: "obsolete" })).toEqual({ operation: "remove" });
  });

  it("FR-13: relaxes provider schemas only for final model output, not Tool input", () => {
    const schema = z.object({ value: z.string() }).strict();
    expect(modelJsonSchema(schema)).toMatchObject({ additionalProperties: false });
    expect(modelOutputJsonSchema(schema)).toMatchObject({ additionalProperties: true });
  });

  it("FR-13: audits only discarded field paths and count, never values", () => {
    const logs: unknown[] = [];
    const logger = { child: () => logger, log: (_level: string, _step: string, context?: unknown) => { logs.push(context); } };
    const normalized = normalizeModelOutput(z.object({ value: z.string() }).strict(), { value: "kept", secret: "do-not-log" });
    logDiscardedModelFields(logger, "model.unknown_fields_discarded", normalized);
    expect(logs).toEqual([{ fieldCount: 1, fields: "[\"/secret\"]" }]);
    expect(JSON.stringify(logs)).not.toContain("do-not-log");
  });
});
