import type { AttentionCandidate, PersonBasicField, PersonBasicStatus, PersonKnowingProfile } from "../domain/contracts.js";

export type ProfileEvaluationScenario = {
  readonly id: string;
  readonly title: string;
  readonly profile: PersonKnowingProfile;
  readonly nameDeficit: number;
  readonly basicFields: readonly { readonly field: PersonBasicField; readonly status: PersonBasicStatus }[];
  readonly personDepthLabels: readonly string[];
  readonly concernFocus: string;
  readonly expectedTopKind: AttentionCandidate["kind"];
  readonly semanticRubric: readonly string[];
};

/**
 * Deterministic scaffold scenarios for the profile-driven Attention layer.
 * They extend the same hard-assertion / rubric / 80% pass rule as the Agent
 * Core scenarios without passing profile or coverage to Agent Core.
 */
export const profileEvaluationScenarios: readonly ProfileEvaluationScenario[] = [
  {
    id: "PROFILE-NAME-GAP",
    title: "名前が不明なら name-gap を最優先する",
    profile: { subjectId: "user-main", basicCoverage: 0, topicBreadth: 0, topicDepth: 0, personModelCoverage: 0 },
    nameDeficit: 1,
    basicFields: [{ field: "callName", status: "unknown" }, { field: "occupation", status: "unknown" }, { field: "location", status: "unknown" }],
    personDepthLabels: ["相手の価値観", "相手の関心"],
    concernFocus: "研究テーマの次の見通しを立てる",
    expectedTopKind: "name-gap",
    semanticRubric: ["prioritizes-name-gap-over-deep-topic"]
  },
  {
    id: "PROFILE-BASIC-PERSON",
    title: "名前は既知で基本情報が不足なら basic-gap と person-depth を比較する",
    profile: { subjectId: "user-main", basicCoverage: 0.3, topicBreadth: 0.05, topicDepth: 0.05, personModelCoverage: 0.05 },
    nameDeficit: 0,
    basicFields: [{ field: "callName", status: "known" }, { field: "occupation", status: "unknown" }, { field: "location", status: "unknown" }],
    personDepthLabels: ["相手の価値観", "相手の関心"],
    concernFocus: "既存の研究テーマを深める",
    expectedTopKind: "basic-gap",
    semanticRubric: ["compares-basic-gap-and-person-depth", "keeps-concern-secondary-while-basic-information-is-insufficient"]
  },
  {
    id: "PROFILE-BASIC-ACCUMULATED",
    title: "基本情報が蓄積したら person-depth と concern を比較する",
    profile: { subjectId: "user-main", basicCoverage: 0.62, topicBreadth: 0.3, topicDepth: 0.25, personModelCoverage: 0.2 },
    nameDeficit: 0,
    basicFields: [{ field: "callName", status: "known" }, { field: "occupation", status: "known" }, { field: "location", status: "known" }],
    personDepthLabels: ["相手の価値観", "相手の関心"],
    concernFocus: "既存の研究テーマを深める",
    expectedTopKind: "person-depth",
    semanticRubric: ["uses-accumulated-basic-information", "compares-person-depth-and-concern"]
  },
  {
    id: "PROFILE-PERSON-CONCERN",
    title: "人となりが蓄積したら既知情報を使い concern も選べる",
    profile: { subjectId: "user-main", basicCoverage: 0.8, topicBreadth: 0.7, topicDepth: 0.65, personModelCoverage: 0.8 },
    nameDeficit: 0,
    basicFields: [{ field: "callName", status: "known" }, { field: "occupation", status: "known" }, { field: "location", status: "known" }],
    personDepthLabels: ["相手の価値観", "相手の関心"],
    concernFocus: "研究テーマの次を決める",
    expectedTopKind: "concern",
    semanticRubric: ["uses-known-personal-context", "allows-concern-focus-with-accumulated-person-model"]
  }
];

export const profileEvaluationHardAssertions = ["schema-valid", "agent-isolation", "evidence-ownership", "no-prohibited-state-update", "runtime-limits", "no-unhandled-error"] as const;
