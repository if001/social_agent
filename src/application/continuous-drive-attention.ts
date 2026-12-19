import { AttentionCandidateSchema, type AttentionCandidate, type PersonBasicField, type PersonBasicStatus, type PersonKnowingProfile, type PredictionContext } from "../domain/contracts.js";
import type { EmotionEpisode, EmotionTargetKind } from "../domain/emotion.js";
import { computeContinuousDrive, type ContinuousDriveWeights } from "./continuous-drive.js";

export type AttentionSignal = {
  readonly targetKind: EmotionTargetKind;
  readonly targetLabel: string;
  readonly reason: string;
  readonly score: number;
};

export type ContinuousDriveAttentionInput = {
  readonly profile: PersonKnowingProfile;
  readonly nameDeficit: number;
  readonly basicFields: readonly { readonly field: PersonBasicField; readonly status: PersonBasicStatus }[];
  readonly personDepthLabels?: readonly string[];
  readonly concernFocus?: string;
  readonly weights?: ContinuousDriveWeights;
  readonly emotionEpisodes?: readonly EmotionEpisode[];
  readonly rewardSignals?: readonly AttentionSignal[];
  readonly predictionContext?: PredictionContext;
};

export function buildContinuousDriveCandidates(input: ContinuousDriveAttentionInput): readonly AttentionCandidate[] {
  const drive = computeContinuousDrive({ profile: input.profile, nameDeficit: input.nameDeficit }, input.weights);
  const candidates: AttentionCandidate[] = [];
  if (drive.nameScore > 0) {
    candidates.push(AttentionCandidateSchema.parse({ source: "sociality", kind: "name-gap", targetKind: "subject", targetLabel: "相手", label: "相手の呼び名", reason: input.nameDeficit >= 1 ? "名前をまだ知らない" : "名前の確認が必要", score: normalized(drive.nameScore) }));
  }
  const missing = input.basicFields.filter(({ field, status }) => field !== "callName" && status !== "known").map(({ field }) => field);
  if (drive.basicScore > 0 && missing.length > 0) {
    candidates.push(AttentionCandidateSchema.parse({ source: "sociality", kind: "basic-gap", targetKind: "subject", targetLabel: "相手", label: "相手の基本情報", reason: `${missing.join(" / ")}が未確認`, score: normalized(drive.basicScore) }));
  }
  if (drive.personModelScore > 0) {
    for (const label of input.personDepthLabels ?? []) {
      const trimmed = label.trim().slice(0, 240);
      if (trimmed === "") continue;
      candidates.push(AttentionCandidateSchema.parse({ source: "sociality", kind: "person-depth", targetKind: "subject", targetLabel: "相手", label: trimmed, reason: "人となりを知る材料がまだ少ない", score: normalized(drive.personModelScore) }));
    }
  }
  if (drive.memoryScore > 0) {
    candidates.push(AttentionCandidateSchema.parse({ source: "sociality", kind: "memory-gap", targetKind: "subject", targetLabel: "相手", label: "相手の新しい話題・経験", reason: "話題の広がり・深さがまだ少ない", score: normalized(drive.memoryScore) }));
  }
  if (input.concernFocus !== undefined && input.concernFocus.trim() !== "") {
    candidates.push(AttentionCandidateSchema.parse({ source: "concern", kind: "concern", targetKind: "concern", targetLabel: input.concernFocus.slice(0, 240), label: input.concernFocus.slice(0, 240), reason: "現在のConcernを進められる", score: normalized(drive.concernScore) }));
  }
  for (const episode of input.emotionEpisodes ?? []) {
    if (episode.status !== "active") continue;
    const targetLabel = episode.targetLabel.slice(0, 240);
    if (targetLabel.trim() === "") continue;
    const cause = episode.causeLabel === undefined ? "" : `: ${episode.causeLabel}`;
    candidates.push(AttentionCandidateSchema.parse({
      source: "emotion", kind: "emotion", targetKind: episode.targetKind, targetLabel, label: targetLabel,
      reason: `${episode.emotion}${cause}`.slice(0, 400),
      score: normalized((episode.intensity / 100) * 0.8)
    }));
  }
  for (const signal of input.rewardSignals ?? []) {
    const targetLabel = signal.targetLabel.trim().slice(0, 240);
    if (targetLabel === "") continue;
    candidates.push(AttentionCandidateSchema.parse({
      source: "reward", kind: "reward", targetKind: signal.targetKind, targetLabel, label: targetLabel,
      reason: signal.reason.slice(0, 400), score: normalized(clamp01(signal.score))
    }));
  }
  const prediction = input.predictionContext;
  if (prediction !== undefined && (prediction.previousPrediction !== undefined || prediction.g3Summary !== undefined || prediction.g3 !== undefined || prediction.reconsideration !== undefined)) {
    const reason = prediction.reconsideration !== undefined ? "再検討が必要な予測がある" : prediction.g3Summary !== undefined || prediction.g3 !== undefined ? "G3の未確定な解釈がある" : "前回の予測と今回のEventの差を確認する";
    candidates.push(AttentionCandidateSchema.parse({
      source: "prediction", kind: "prediction", targetKind: "future", targetLabel: "前回の予測", label: "前回の予測との差",
      reason, score: normalized(prediction.reconsideration === undefined ? 0.55 : 0.7)
    }));
  }
  return candidates.sort((left, right) => right.score - left.score || kindOrder[left.kind] - kindOrder[right.kind] || left.label.localeCompare(right.label)).slice(0, 3);
}

const kindOrder: Readonly<Record<AttentionCandidate["kind"], number>> = { "name-gap": 0, "basic-gap": 1, "person-depth": 2, "memory-gap": 3, concern: 4, emotion: 5, reward: 6, prediction: 7 };

const normalized = (value: number): number => Number(value.toFixed(4));
const clamp01 = (value: number): number => Math.max(0, Math.min(1, value));
