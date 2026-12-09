import { describe, expect, it } from "vitest";

import {
  ConcernReflectorOutputSchema,
  TargetStructuredReflectionModel,
  TargetedReflection,
  targetedReflectionSystemPrompt
} from "../../src/index.js";

describe("Targeted Reflection public API", () => {
  it("exports the Targeted Reflection entry points", () => {
    expect(typeof TargetedReflection).toBe("function");
    expect(typeof TargetStructuredReflectionModel).toBe("function");
    expect(targetedReflectionSystemPrompt("concern")).toContain("reflection-concern");
    expect(ConcernReflectorOutputSchema.safeParse({ concernChanges: [] }).success).toBe(true);
  });
});
