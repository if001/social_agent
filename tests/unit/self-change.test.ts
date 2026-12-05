import { describe, expect, it } from "vitest";

import { selfChangeFromChanges } from "../../src/application/self-change.js";

describe("SelfChange", () => {
  it("FR-129: builds a bounded observation only for self / relationship / concern changes", () => {
    expect(selfChangeFromChanges([{ target: "memory", operation: "set" }])).toEqual({});
    const result = selfChangeFromChanges([{ target: "relationships", operation: "set" }, { target: "concerns", operation: "set" }]);
    expect(result.selfChange?.changed).toContain("Relationship");
    expect(result.selfChange?.changed).toContain("Concern");
    expect(result.selfChange).not.toHaveProperty("before");
    expect(JSON.stringify(result)).not.toContain("run-");
  });
});
