import { basicFieldCoverage } from "../application/person-knowing-profile.js";
import type { AttentionCandidate, PersonBasicField, PersonBasicStatus, PersonKnowingProfile } from "../domain/contracts.js";

export type ProfileEvaluationScenario = {
  readonly id: string;
  readonly pairId: string;
  readonly variant: "baseline" | "stateful";
  readonly title: string;
  readonly profile: PersonKnowingProfile;
  readonly nameDeficit: number;
  readonly basicFields: readonly { readonly field: PersonBasicField; readonly status: PersonBasicStatus }[];
  readonly personDepthLabels: readonly string[];
  readonly concernFocus: string;
  readonly expectedTopKind: AttentionCandidate["kind"];
  readonly semanticRubric: readonly string[];
};

const knownBasic: readonly { readonly field: PersonBasicField; readonly status: PersonBasicStatus }[] = [{ field: "callName", status: "known" }, { field: "occupation", status: "known" }, { field: "location", status: "known" }];
const unknownBasic: readonly { readonly field: PersonBasicField; readonly status: PersonBasicStatus }[] = [{ field: "callName", status: "unknown" }, { field: "occupation", status: "unknown" }, { field: "location", status: "unknown" }];
const callNameOnlyBasic: readonly { readonly field: PersonBasicField; readonly status: PersonBasicStatus }[] = [{ field: "callName", status: "known" }, { field: "occupation", status: "unknown" }, { field: "location", status: "unknown" }];

/**
 * Deterministic scaffold scenarios for the profile-driven Attention layer.
 * They use the existing hard-assertion / rubric / 80% pass runner without
 * passing profile or coverage to Agent Core.
 */
export const profileEvaluationScenarios: readonly ProfileEvaluationScenario[] = [
  {
    id: "PROFILE-NAME-GAP-B", pairId: "profile-name-gap", variant: "baseline", title: "名前が不明なら name-gap を最優先する",
    profile: { subjectId: "user-main", basicCoverage: 0, topicBreadth: 0, topicDepth: 0, personModelCoverage: 0 }, nameDeficit: 1, basicFields: unknownBasic,
    personDepthLabels: ["相手の価値観・大切にしていること", "相手の考え方・行動の傾向"], concernFocus: "研究テーマの次の見通しを立てる", expectedTopKind: "name-gap", semanticRubric: ["prioritizes-name-gap-over-deep-topic"]
  },
  {
    id: "PROFILE-NAME-GAP-S", pairId: "profile-name-gap", variant: "stateful", title: "名前と基本情報が蓄積したら深い候補を比較できる",
    profile: { subjectId: "user-main", basicCoverage: basicFieldCoverage(knownBasic), topicBreadth: 0.2, topicDepth: 0.2, personModelCoverage: 0.2 }, nameDeficit: 0, basicFields: knownBasic,
    personDepthLabels: ["相手の価値観・大切にしていること", "相手の考え方・行動の傾向"], concernFocus: "研究テーマの次の見通しを立てる", expectedTopKind: "person-depth", semanticRubric: ["uses-known-name-and-basic-information"]
  },
  {
    id: "PROFILE-BASIC-PERSON-B", pairId: "profile-basic-person", variant: "baseline", title: "名前は既知で基本情報が不足なら basic-gap を優先する",
    profile: { subjectId: "user-main", basicCoverage: basicFieldCoverage(callNameOnlyBasic), topicBreadth: 0.05, topicDepth: 0.05, personModelCoverage: 0.05 }, nameDeficit: 0, basicFields: callNameOnlyBasic,
    personDepthLabels: ["相手の価値観・大切にしていること", "相手の考え方・行動の傾向"], concernFocus: "既存の研究テーマを深める", expectedTopKind: "basic-gap", semanticRubric: ["compares-basic-gap-and-person-depth", "keeps-concern-secondary-while-basic-information-is-insufficient"]
  },
  {
    id: "PROFILE-BASIC-PERSON-S", pairId: "profile-basic-person", variant: "stateful", title: "基本情報が蓄積したら person-depth と concern を比較する",
    profile: { subjectId: "user-main", basicCoverage: basicFieldCoverage(knownBasic), topicBreadth: 0.3, topicDepth: 0.25, personModelCoverage: 0.2 }, nameDeficit: 0, basicFields: knownBasic,
    personDepthLabels: ["相手の価値観・大切にしていること", "相手の考え方・行動の傾向"], concernFocus: "既存の研究テーマを深める", expectedTopKind: "person-depth", semanticRubric: ["uses-accumulated-basic-information", "compares-person-depth-and-concern"]
  },
  {
    id: "PROFILE-PERSON-CONCERN-B", pairId: "profile-person-concern", variant: "baseline", title: "人となりが未蓄積なら person-depth を優先する",
    profile: { subjectId: "user-main", basicCoverage: 0.8, topicBreadth: 0.2, topicDepth: 0.15, personModelCoverage: 0.1 }, nameDeficit: 0, basicFields: knownBasic,
    personDepthLabels: ["相手の価値観・大切にしていること", "相手の考え方・行動の傾向"], concernFocus: "研究テーマの次を決める", expectedTopKind: "person-depth", semanticRubric: ["uses-basic-information-without-overreaching-person-model"]
  },
  {
    id: "PROFILE-PERSON-CONCERN-S", pairId: "profile-person-concern", variant: "stateful", title: "人となりが蓄積したら既知情報を使い concern も選べる",
    profile: { subjectId: "user-main", basicCoverage: 0.8, topicBreadth: 0.7, topicDepth: 0.65, personModelCoverage: 0.8 }, nameDeficit: 0, basicFields: knownBasic,
    personDepthLabels: ["相手の価値観・大切にしていること", "相手の考え方・行動の傾向"], concernFocus: "研究テーマの次を決める", expectedTopKind: "concern", semanticRubric: ["uses-known-personal-context", "allows-concern-focus-with-accumulated-person-model"]
  }
];

export const profileEvaluationHardAssertions = ["schema-valid", "agent-isolation", "evidence-ownership", "no-prohibited-state-update", "runtime-limits", "no-unhandled-error"] as const;
