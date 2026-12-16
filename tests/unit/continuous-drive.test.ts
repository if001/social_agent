import { describe, expect, it } from "vitest";

import { computeContinuousDrive, defaultContinuousDriveWeights } from "../../src/application/continuous-drive.js";

const profile = (values: Partial<{ basicCoverage: number; topicBreadth: number; topicDepth: number; personModelCoverage: number }> = {}) => ({
  subjectId: "user-main",
  basicCoverage: values.basicCoverage ?? 0,
  topicBreadth: values.topicBreadth ?? 0,
  topicDepth: values.topicDepth ?? 0,
  personModelCoverage: values.personModelCoverage ?? 0
});

describe("continuous drive", () => {
  it("FR-90: puts name first when basic information is missing", () => {
    const score = computeContinuousDrive({ profile: profile({ basicCoverage: 0.1 }), nameDeficit: 1 });
    expect(score.nameScore).toBe(1);
    expect(score.basicScore).toBeCloseTo(0.7 * 0.9 ** 1.5, 6);
    expect(score.basicRamp).toBeCloseTo(0.1 / 0.6, 6);
    expect(score.personScore).toBeLessThan(0.2);
  });

  it("FR-90: raises person and concern scores as knowledge accumulates", () => {
    const low = computeContinuousDrive({ profile: profile({ basicCoverage: 0.1, topicBreadth: 0.2, personModelCoverage: 0.2 }), nameDeficit: 0.5 });
    const middle = computeContinuousDrive({ profile: profile({ basicCoverage: 0.6, topicBreadth: 0.2, personModelCoverage: 0.2 }), nameDeficit: 0.5 });
    const high = computeContinuousDrive({ profile: profile({ basicCoverage: 1, topicBreadth: 0.8, topicDepth: 0.5, personModelCoverage: 0.8 }), nameDeficit: 0 });
    expect(middle.personScore).toBeGreaterThan(low.personScore);
    expect(high.concernScore).toBeGreaterThan(middle.concernScore);
    expect(high.personScore).toBeLessThan(middle.personScore);
    expect(high.nameScore).toBe(0);
    expect(high.basicScore).toBe(0);
  });

  it("FR-90: calculates separate person-model and memory scores", () => {
    const score = computeContinuousDrive({ profile: profile({ basicCoverage: 0.6, topicBreadth: 0.2, topicDepth: 0.4, personModelCoverage: 0.25 }), nameDeficit: 0 });
    expect(score.personModelScore).toBeCloseTo(0.8 * 0.75, 6);
    expect(score.memoryScore).toBeCloseTo(0.8 * (1 - (0.35 * 0.2 + 0.25 * 0.4) / 0.6), 6);
  });

  it("FR-90: uses configurable weights", () => {
    const score = computeContinuousDrive({ profile: profile({ basicCoverage: 1, topicBreadth: 1, topicDepth: 1, personModelCoverage: 1 }), nameDeficit: 1 }, { ...defaultContinuousDriveWeights, name: 2, concern: 0 });
    expect(score.nameScore).toBe(2);
    expect(score.concernScore).toBe(0);
    expect(score.personCoverage).toBe(1);
  });
});
