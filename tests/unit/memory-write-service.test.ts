import { globSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { MemoryIntentSchema } from "../../src/domain/contracts.js";
import { mergeMemoryEvidence } from "../../src/infrastructure/persistence/memory-write-repository.js";

describe("FR-56, FR-57, NFR-15, AC-12, AC-17: MemoryWriteService", () => {
  it("FR-56, AC-17: rejects Relationship and Concern as MemoryIntent targets", () => {
    expect(MemoryIntentSchema.safeParse({ content: "関係", evidenceEventIds: [], target: "relationship" }).success).toBe(false);
    expect(MemoryIntentSchema.safeParse({ content: "関心", evidenceEventIds: [], target: "concern" }).success).toBe(false);
    expect(MemoryIntentSchema.safeParse({ content: "関係", evidenceEventIds: [], target: "semantic" }).success).toBe(true);
    expect(MemoryIntentSchema.safeParse({ content: "自分の探索経験", reason: "次の方法を選ぶ", evidenceEventIds: ["event-1"], target: "episodic", perspective: "self", purpose: "user-context" }).success).toBe(false);
  });

  it("FR-64: a memory mutation insert stays inside MemoryWriteService's repository", () => {
    const writers = globSync("src/**/*.ts").filter((file) => {
      const source = readFileSync(file, "utf8");
      return /\.insert\(memoryMutations\)/u.test(source) || /\bINSERT\s+INTO\s+memory_mutations\b/iu.test(source);
    }).map((file) => file.replaceAll("\\", "/")).sort();
    expect(writers).toEqual(["src/infrastructure/persistence/memory-write-repository.ts"]);
  });

  it("NFR-7: keeps evidence within sixteen IDs and prioritizes new evidence", () => {
    const existing = Array.from({ length: 16 }, (_, index) => `old-${String(index + 1)}`);
    expect(mergeMemoryEvidence(existing, ["new-1", "new-2"])).toEqual(["new-1", "new-2", ...existing.slice(0, 14)]);
  });

  it("NFR-7: de-duplicates evidence before applying the bound", () => {
    expect(mergeMemoryEvidence(["event-1", "event-2"], ["event-2", "event-3"])).toEqual(["event-2", "event-3", "event-1"]);
  });
});
