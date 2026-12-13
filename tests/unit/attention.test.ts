import { describe, expect, it } from "vitest";

import { rankAttentionCandidates } from "../../src/application/attention.js";
import { AttentionWeightsSchema, PersonBasicKnowledgeViewSchema, type Mood } from "../../src/domain/contracts.js";

const mood = (levels: Record<string, number>): Mood => ({ updatedAt: "2026-12-13T00:00:00Z", levels: levels as Mood["levels"] });
const person = (known: boolean) => PersonBasicKnowledgeViewSchema.parse({
  subjectKind: "peer",
  stable: known,
  fields: [
    { field: "callName", status: known ? "known" : "unknown", askPolicy: "natural" },
    { field: "occupation", status: known ? "known" : "unknown", askPolicy: "natural" },
    { field: "location", status: known ? "known" : "unknown", askPolicy: "natural" },
    { field: "age", status: "unknown", askPolicy: "do-not-ask" }
  ]
});

describe("attention candidates", () => {
  it("prioritizes basic gaps over concern when anxious and unfamiliar", () => {
    const ranked = rankAttentionCandidates({ concernFocus: "論文の比較", personBasic: person(false), mood: mood({ anxiety: 16, vigilance: 14 }), now: new Date("2026-12-13T00:00:00Z"), weights: AttentionWeightsSchema.parse({ gap: 1.2, concern: 0.3, stability: 1 }) });
    expect(ranked[0]).toMatchObject({ kind: "person-gap", label: "callName" });
    expect(ranked.some(({ kind }) => kind === "concern")).toBe(false);
  });

  it("prioritizes a basic-information question when only the name is known", () => {
    const partial = PersonBasicKnowledgeViewSchema.parse({
      subjectKind: "peer",
      stable: false,
      fields: [
        { field: "callName", status: "known", askPolicy: "natural" },
        { field: "occupation", status: "unknown", askPolicy: "natural" },
        { field: "location", status: "unknown", askPolicy: "natural" }
      ]
    });
    const ranked = rankAttentionCandidates({ concernFocus: "論文の比較", personBasic: partial, mood: mood({ calm: 10 }), now: new Date("2026-12-13T00:00:00Z") });
    expect(ranked[0]).toMatchObject({ kind: "person-gap" });
    expect(ranked.findIndex(({ kind }) => kind === "person-gap")).toBeLessThan(ranked.findIndex(({ kind }) => kind === "concern"));
  });

  it("prioritizes concern when calm and basic information is known", () => {
    const ranked = rankAttentionCandidates({ concernFocus: "論文の比較", personBasic: person(true), mood: mood({ calm: 16, joy: 12 }), now: new Date("2026-12-13T00:00:00Z"), weights: AttentionWeightsSchema.parse({ concern: 1.2, gap: 0.2, stability: 0.2 }) });
    expect(ranked[0]).toMatchObject({ kind: "concern", label: "論文の比較" });
  });

  it("does not expose age as a candidate and ranks recent Memory", () => {
    const ranked = rankAttentionCandidates({ personBasic: person(false), memories: [{ content: "旅行の予定", occurredAt: "2026-12-12T00:00:00Z" }], mood: mood({ boredom: 8 }), now: new Date("2026-12-13T00:00:00Z") });
    expect(ranked.some(({ label }) => label === "age")).toBe(false);
    expect(ranked.some(({ kind }) => kind === "person-memory")).toBe(true);
  });
});
