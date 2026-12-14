import { AttentionCandidateSchema, type AttentionCandidate, type PersonBasicField, type PersonBasicStatus, type PersonKnowingProfile } from "../domain/contracts.js";
import { computeContinuousDrive, type ContinuousDriveWeights } from "./continuous-drive.js";

export type ContinuousDriveAttentionInput = {
  readonly profile: PersonKnowingProfile;
  readonly nameDeficit: number;
  readonly basicFields: readonly { readonly field: PersonBasicField; readonly status: PersonBasicStatus }[];
  readonly personDepthLabels?: readonly string[];
  readonly concernFocus?: string;
  readonly weights?: ContinuousDriveWeights;
};

export function buildContinuousDriveCandidates(input: ContinuousDriveAttentionInput): readonly AttentionCandidate[] {
  const drive = computeContinuousDrive({ profile: input.profile, nameDeficit: input.nameDeficit }, input.weights);
  const candidates: AttentionCandidate[] = [];
  if (drive.nameScore > 0) {
    candidates.push(AttentionCandidateSchema.parse({ kind: "name-gap", label: "相手の呼び名", reason: input.nameDeficit >= 1 ? "名前をまだ知らない" : "名前の確認が必要", score: normalized(drive.nameScore) }));
  }
  const missing = input.basicFields.filter(({ field, status }) => field !== "callName" && field !== "age" && field !== "livingSituation" && status !== "known").map(({ field }) => field);
  if (drive.basicScore > 0 && missing.length > 0) {
    candidates.push(AttentionCandidateSchema.parse({ kind: "basic-gap", label: "相手の基本情報", reason: `${missing.join(" / ")}が未確認`, score: normalized(drive.basicScore) }));
  }
  if (drive.personScore > 0) {
    for (const label of input.personDepthLabels ?? []) {
      const trimmed = label.trim().slice(0, 240);
      if (trimmed === "") continue;
      candidates.push(AttentionCandidateSchema.parse({ kind: "person-depth", label: trimmed, reason: "人となりを知る材料がまだ少ない", score: normalized(drive.personScore) }));
    }
  }
  if (input.concernFocus !== undefined && input.concernFocus.trim() !== "") {
    candidates.push(AttentionCandidateSchema.parse({ kind: "concern", label: input.concernFocus.slice(0, 240), reason: "現在のConcernを進められる", score: normalized(drive.concernScore) }));
  }
  return candidates.sort((left, right) => right.score - left.score || left.kind.localeCompare(right.kind) || left.label.localeCompare(right.label)).slice(0, 3);
}

const normalized = (value: number): number => Number(value.toFixed(4));
