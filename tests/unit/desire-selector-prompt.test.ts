import { describe, expect, it } from "vitest";

import { desireIntentPolicy } from "../../src/application/desire-selector.js";
import { desireSelectorSystemPrompt } from "../../src/infrastructure/agent/desire-selector-model.js";

describe("Desire Selector prompt", () => {
  it("reads upper layers in order before deciding a current-event Desire", () => {
    expect(desireSelectorSystemPrompt).toContain("1. Event");
    expect(desireSelectorSystemPrompt).toContain("2. currentConcern");
    expect(desireSelectorSystemPrompt).toContain("3. conversation");
    expect(desireSelectorSystemPrompt).toContain("4. histories");
    expect(desireSelectorSystemPrompt).toContain("5. Self");
    expect(desireSelectorSystemPrompt).toContain("6. Relationship");
    expect(desireSelectorSystemPrompt).toContain("7. Mood");
    expect(desireSelectorSystemPrompt).toContain("今回働きかけたい具体的な対象");
  });

  it("derives the execution policy from the selected intention", () => {
    expect(desireIntentPolicy("verify")).toContain("根拠");
    expect(desireIntentPolicy("protect")).toContain("守る対象");
    expect(desireIntentPolicy("rest")).toContain("休む");
  });
});
