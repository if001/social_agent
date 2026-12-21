import { describe, expect, it } from "vitest";

import { PersonModelViewSchema } from "../../src/domain/contracts.js";
import { aspectCoverage, basicFieldCoverage, computePersonKnowingProfile } from "../../src/application/person-knowing-profile.js";

const model = (overrides: { subjectId?: string; aspects?: readonly { aspect: "character" | "values" | "communicationStyle" | "boundaries" | "stance"; summary: string }[] } = {}) => PersonModelViewSchema.parse({
  id: "model-1", observerAgentId: "aka", subjectId: overrides.subjectId ?? "user-main", version: 1,
  aspects: (overrides.aspects ?? [{ aspect: "character", summary: "落ち着いて判断する" }]).map((aspect) => ({ ...aspect, sourceKind: "initial-self" as const, updatedAt: "2026-12-14T00:00:00.000Z" }))
});

describe("person knowing profile", () => {
  it("FR-90: calculates basicCoverage from core and secondary fields", () => {
    const fields = [{ field: "callName" as const, status: "known" as const }, { field: "occupation" as const, status: "stale" as const }];
    expect(basicFieldCoverage(fields)).toBeCloseTo((0.30 + 0.18 * 0.5) / 1.10, 6);
    expect(basicFieldCoverage([{ field: "age", status: "known" }, { field: "livingSituation", status: "known" }])).toBeCloseTo(0.10 / 1.10, 6);
    expect(computePersonKnowingProfile({ subjectId: "user-main", basicFields: [{ field: "callName", status: "unknown" }], clusters: [] }).nameDeficit).toBe(1);
    expect(computePersonKnowingProfile({ subjectId: "user-main", basicFields: [{ field: "callName", status: "unknown" }, { field: "location", status: "stale" }], clusters: [] }).basicGaps).toEqual(["callName", "location"]);
    expect(computePersonKnowingProfile({ subjectId: "user-main", basicFields: [{ field: "age", status: "unknown" }, { field: "livingSituation", status: "unknown" }], clusters: [] }).basicGaps).toEqual(["age", "livingSituation"]);
    expect(computePersonKnowingProfile({ subjectId: "user-main", basicFields: [{ field: "callName", status: "stale" }], clusters: [] }).nameDeficit).toBe(0.5);
  });

  it("FR-90: calculates topic metrics from cluster sizes", () => {
    const oneTopic = computePersonKnowingProfile({ subjectId: "user-main", basicFields: [], clusters: [{ size: 20 }, { size: 1 }] });
    expect(oneTopic.clusterCount).toBe(2);
    expect(oneTopic.topicCount).toBe(1);
    expect(oneTopic.profile.topicDepth).toBeCloseTo(1 - Math.exp(-20 / 5), 6);
    expect(oneTopic.profile.topicBreadth).toBeCloseTo(1 - Math.exp(-1 / 3), 6);
    const balanced = computePersonKnowingProfile({ subjectId: "user-main", basicFields: [], clusters: [{ size: 8 }, { size: 7 }, { size: 6 }] });
    expect(balanced.topicCount).toBe(3);
    expect(balanced.topicBalance).toBeGreaterThan(0.99);
    expect(balanced.profile.topicBreadth).toBeCloseTo((1 - Math.exp(-1)) * balanced.topicBalance, 6);
    const mixed = computePersonKnowingProfile({ subjectId: "user-main", basicFields: [], clusters: [{ size: 20 }, { size: 10 }, { size: 1 }] });
    const probabilities = [20, 10, 1].map((size) => size / 31);
    const expectedBalance = -probabilities.reduce((sum, probability) => sum + probability * Math.log(probability), 0) / Math.log(3);
    expect(mixed.topicCount).toBe(2);
    expect(mixed.topicBalance).toBeCloseTo(expectedBalance, 6);
  });

  it("FR-90: calculates personModelCoverage and excludes self", () => {
    const other = model({ aspects: [{ aspect: "character", summary: "落ち着いて判断する" }, { aspect: "values", summary: "根拠を重視する" }] });
    expect(aspectCoverage(other)).toBeCloseTo((1 + 1) / 4.8, 6);
    expect(aspectCoverage(model({ aspects: [{ aspect: "character", summary: "落ち着いて判断する" }] }))).toBeCloseTo(1 / 4.8, 6);
    expect(aspectCoverage(PersonModelViewSchema.parse({ id: "model-1", observerAgentId: "aka", subjectId: "user-main", version: 1, aspects: [{ aspect: "character", summary: "形成元なし", updatedAt: "2026-12-14T00:00:00.000Z" }] }))).toBe(0);
    const result = computePersonKnowingProfile({ subjectId: "user-main", basicFields: [], clusters: [], personModel: other });
    expect(result.profile.personModelCoverage).toBeCloseTo((1 + 1) / 4.8, 6);
    const self = computePersonKnowingProfile({ subjectId: "aka", basicFields: [], clusters: [], personModel: model({ subjectId: "aka" }) });
    expect(self.profile.personModelCoverage).toBe(0);
  });

  it("FR-90: combines profile components with configured weights", () => {
    const result = computePersonKnowingProfile({ subjectId: "user-main", basicFields: [{ field: "callName", status: "known" }, { field: "occupation", status: "known" }, { field: "location", status: "known" }], clusters: [{ size: 8 }, { size: 7 }, { size: 6 }], personModel: model() });
    expect(result.personCoverage).toBeCloseTo(0.35 * result.profile.topicBreadth + 0.25 * result.profile.topicDepth + 0.40 * result.profile.personModelCoverage, 6);
    expect(result.personDeficit).toBeCloseTo(1 - result.personCoverage, 6);
  });
});
