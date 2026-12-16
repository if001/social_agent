import type { PersonKnowingProfile } from "../domain/contracts.js";

export type ContinuousDriveWeights = {
  readonly name: number;
  readonly basic: number;
  readonly person: number;
  readonly concern: number;
  readonly breadth: number;
  readonly depth: number;
  readonly model: number;
  readonly basicRamp: number;
};

export const defaultContinuousDriveWeights: ContinuousDriveWeights = {
  name: 1.0,
  basic: 0.7,
  person: 0.8,
  concern: 0.6,
  breadth: 0.35,
  depth: 0.25,
  model: 0.40,
  basicRamp: 0.6
};

export type ContinuousDriveInput = {
  readonly profile: PersonKnowingProfile;
  readonly nameDeficit: number;
};

export type ContinuousDriveScore = {
  readonly nameDeficit: number;
  readonly basicDeficit: number;
  readonly personCoverage: number;
  readonly personDeficit: number;
  readonly basicRamp: number;
  readonly nameScore: number;
  readonly basicScore: number;
  readonly personScore: number;
  readonly personModelScore: number;
  readonly memoryScore: number;
  readonly concernScore: number;
};

export function computeContinuousDrive(input: ContinuousDriveInput, weights: ContinuousDriveWeights = defaultContinuousDriveWeights): ContinuousDriveScore {
  const { nameDeficit } = input;
  const profile = input.profile;
  const basicDeficit = 1 - profile.basicCoverage;
  const personCoverage = clamp01(weights.breadth * profile.topicBreadth + weights.depth * profile.topicDepth + weights.model * profile.personModelCoverage);
  const personDeficit = 1 - personCoverage;
  const basicRamp = clamp01(profile.basicCoverage / weights.basicRamp);
  const topicWeightTotal = weights.breadth + weights.depth;
  const topicCoverage = topicWeightTotal === 0 ? 1 : clamp01((weights.breadth * profile.topicBreadth + weights.depth * profile.topicDepth) / topicWeightTotal);
  return {
    nameDeficit,
    basicDeficit,
    personCoverage,
    personDeficit,
    basicRamp,
    nameScore: weights.name * nameDeficit,
    basicScore: weights.basic * basicDeficit ** 1.5,
    personScore: weights.person * personDeficit * basicRamp,
    personModelScore: weights.person * (1 - profile.personModelCoverage) * basicRamp,
    memoryScore: weights.person * (1 - topicCoverage) * basicRamp,
    concernScore: weights.concern * (0.3 + 0.7 * basicRamp) * (0.4 + 0.6 * personCoverage)
  };
}

const clamp01 = (value: number): number => Math.max(0, Math.min(1, value));
