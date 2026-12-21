import type { PersonBasicField, PersonBasicStatus, PersonKnowingProfile, PersonModelView } from "../domain/contracts.js";

const basicFieldWeights: Readonly<Partial<Record<PersonBasicField, number>>> = {
  callName: 0.30,
  occupation: 0.18,
  location: 0.14,
  affiliation: 0.10,
  language: 0.08,
  timezone: 0.05,
  workStudyStatus: 0.10,
  pronouns: 0.05,
  livingSituation: 0.05,
  age: 0.05
};

const basicFieldWeightTotal = Object.values(basicFieldWeights).reduce<number>((sum, weight) => sum + weight, 0);

const personAspectWeights = {
  character: 1,
  values: 1,
  communicationStyle: 1,
  boundaries: 1,
  stance: 0.8
} as const;


export type PersonKnowingProfileInput = {
  readonly subjectId: string;
  readonly basicFields: readonly { readonly field: PersonBasicField; readonly status: PersonBasicStatus }[];
  readonly clusters: readonly { readonly size: number }[];
  readonly personModel?: PersonModelView;
};

export type PersonKnowingProfileComputation = {
  readonly profile: PersonKnowingProfile;
  readonly clusterCount: number;
  readonly topicCount: number;
  readonly topicBalance: number;
  readonly personCoverage: number;
  readonly personDeficit: number;
  readonly nameDeficit: number;
  readonly basicGaps: readonly PersonBasicField[];
};

export function computePersonKnowingProfile(input: PersonKnowingProfileInput): PersonKnowingProfileComputation {
  const basicCoverage = basicFieldCoverage(input.basicFields);
  const sizes = input.clusters.map(({ size }) => size).filter((size) => size > 0);
  const topicSizes = sizes.filter((size) => size >= 2);
  const clusterCount = sizes.length;
  const topicCount = topicSizes.length;
  const topicDepth = topicSizes.length === 0 ? 0 : 1 - Math.exp(-median(topicSizes) / 5);
  const topicBalance = topicCount <= 1 ? 1 : normalizedEntropy(sizes);
  const topicBreadth = (1 - Math.exp(-topicCount / 3)) * topicBalance;
  const personModelCoverage = input.personModel === undefined || input.personModel.observerAgentId === input.personModel.subjectId ? 0 : aspectCoverage(input.personModel);
  const personCoverage = 0.35 * topicBreadth + 0.25 * topicDepth + 0.40 * personModelCoverage;
  const callName = input.basicFields.find(({ field }) => field === "callName")?.status;
  return {
    profile: { subjectId: input.subjectId, basicCoverage, topicBreadth, topicDepth, personModelCoverage },
    clusterCount,
    topicCount,
    topicBalance,
    personCoverage,
    personDeficit: 1 - personCoverage,
    nameDeficit: callName === "known" ? 0 : callName === "stale" ? 0.5 : 1,
    basicGaps: input.basicFields.filter(({ field, status }) => status !== "known" && field in basicFieldWeights).map(({ field }) => field)
  };
}

export function basicFieldCoverage(fields: readonly { readonly field: PersonBasicField; readonly status: PersonBasicStatus }[]): number {
  let value = 0;
  for (const [field, weight] of Object.entries(basicFieldWeights) as [PersonBasicField, number][]) {
    const status = fields.find((item) => item.field === field)?.status ?? "unknown";
    value += weight * (status === "known" ? 1 : status === "stale" ? 0.5 : 0);
  }
  return value / basicFieldWeightTotal;
}

export function aspectCoverage(model: PersonModelView): number {
  let numerator = 0;
  let denominator = 0;
  for (const aspect of Object.keys(personAspectWeights) as (keyof typeof personAspectWeights)[]) {
    const weight = personAspectWeights[aspect];
    denominator += weight;
    const record = model.aspects.find((item) => item.aspect === aspect);
    if (record !== undefined && record.summary.trim() !== "" && aspectHasFormationSource(record)) numerator += weight;
  }
  return denominator === 0 ? 0 : numerator / denominator;
}

function aspectHasFormationSource(record: PersonModelView["aspects"][number]): boolean {
  return (record.sourceKind !== undefined && record.sourceKind !== "unknown") || (record.evidenceMemoryIds?.length ?? 0) > 0 || (record.evidenceEventIds?.length ?? 0) > 0 || record.sourceReflectionId !== undefined;
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2 : (sorted[middle] ?? 0);
}

function normalizedEntropy(sizes: readonly number[]): number {
  if (sizes.length <= 1) return 1;
  const total = sizes.reduce((sum, size) => sum + size, 0);
  if (total <= 0) return 0;
  const entropy = sizes.reduce((sum, size) => {
    const probability = size / total;
    return probability === 0 ? sum : sum - probability * Math.log(probability);
  }, 0);
  return entropy / Math.log(sizes.length);
}
