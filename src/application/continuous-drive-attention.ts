import { AttentionCandidateSchema, type AttentionCandidate, type MetaCognition, type PersonBasicField, type PersonBasicStatus, type PersonKnowingProfile, type PredictionContext, type ProcessState, type RewardSignal } from "../domain/contracts.js";
import type { EmotionEpisode } from "../domain/emotion.js";
import { selectEmotionWorkingSet } from "./emotion-working-set.js";
import { computeContinuousDrive, type ContinuousDriveWeights } from "./continuous-drive.js";

export type AttentionSignal = RewardSignal;

export type RewardSignalInput = {
  readonly progressChanged: boolean;
  readonly runFailure: boolean;
  readonly toolFailureCount: number;
  readonly processState?: ProcessState;
  readonly predictionContext?: PredictionContext;
  /** False for non-direct Events: their R_t must not reuse an older direct-message prediction error. */
  readonly includePredictionError?: boolean;
  /** Number of Memories formed by the latest Experience Integration. */
  readonly experienceMemoryCount?: number;
  readonly currentActivityLabel?: string;
  readonly currentIntention?: string;
  readonly concernUnresolved?: boolean;
};

/** Replace the prediction-error part of R_t with the prediction evaluated for the current Event. */
export function applyCurrentPredictionRewardSignals(existing: readonly AttentionSignal[] | undefined, predictionContext: PredictionContext | undefined): readonly AttentionSignal[] {
  const signals = buildRewardSignals({ progressChanged: false, runFailure: false, toolFailureCount: 0, ...(predictionContext === undefined ? {} : { predictionContext }) });
  const base = (existing ?? []).filter(({ targetLabel }) => targetLabel !== "予測と違った出来事");
  return [...signals, ...base].slice(0, 8);
}

function predictionAttentionCandidate(prediction: PredictionContext | undefined): AttentionCandidate | undefined {
  if (prediction === undefined || (prediction.previousPrediction === undefined && prediction.g3Summary === undefined && prediction.g3 === undefined && prediction.reconsideration === undefined)) return undefined;
  const reason = prediction.reconsideration !== undefined ? "再検討が必要な予測がある" : prediction.g3Summary !== undefined || prediction.g3 !== undefined ? "G3の未確定な解釈がある" : "前回の予測と今回のEventの差を確認する";
  return AttentionCandidateSchema.parse({
    source: "prediction", kind: "prediction", targetKind: "future", targetLabel: "前回の予測", label: "前回の予測との差",
    reason, score: normalized(prediction.reconsideration === undefined ? 0.55 : 0.7)
  });
}

/** Rebuild prediction-derived AttentionCandidates from the current R_t and prediction context. */
export function refreshPredictionAttentionCandidate(candidates: readonly AttentionCandidate[] | undefined, rewardSignals: readonly AttentionSignal[], predictionContext?: PredictionContext): readonly AttentionCandidate[] {
  const predictionLabels = new Set(["予測と違った出来事", "G3の調査結果"]);
  const base = (candidates ?? []).filter(({ source, targetLabel }) => source !== "prediction" && !(source === "reward" && predictionLabels.has(targetLabel)));
  const prediction = rewardSignals.filter(({ targetLabel }) => predictionLabels.has(targetLabel)).map((signal) => AttentionCandidateSchema.parse({
    source: "reward", kind: "reward", targetKind: signal.targetKind, targetLabel: signal.targetLabel, label: signal.targetLabel,
    reason: signal.reason, score: normalized(clamp01(signal.score))
  }));
  const generic = predictionAttentionCandidate(predictionContext);
  return [...base, ...(generic === undefined ? [] : [generic]), ...prediction].sort((left, right) => right.score - left.score || kindOrder[left.kind] - kindOrder[right.kind] || left.label.localeCompare(right.label)).slice(0, 3);
}

/** R_t: a transient view over existing signals. It is not persisted. */
export function buildRewardSignals(input: RewardSignalInput): readonly AttentionSignal[] {
  const currentEventSignals: AttentionSignal[] = [];
  const signals: AttentionSignal[] = [];
  if (input.progressChanged) signals.push({ targetKind: "event", targetLabel: "進展した経験", reason: "Concernまたは状態の進展があった", score: 0.65 });
  if (input.runFailure) signals.push({ targetKind: "activity", targetLabel: "失敗した実行", reason: "失敗または未完了の実行がある", score: 0.55 });
  if (input.toolFailureCount > 0) signals.push({ targetKind: "activity", targetLabel: "失敗したTool実行", reason: "Tool実行に失敗またはエラーがある", score: 0.6 });
  if (input.concernUnresolved === true) signals.push({ targetKind: "concern", targetLabel: "未解消のConcern", reason: "Concern Reviewで継続が選ばれた", score: 0.5 });
  if ((input.experienceMemoryCount ?? 0) > 0) signals.push({ targetKind: "activity", targetLabel: "経験が記憶として固定された", reason: `Experience Integrationが${String(input.experienceMemoryCount)}件のMemoryを形成した`, score: 0.45 });
  const activityLabel = input.currentActivityLabel?.trim() || input.currentIntention?.trim() || "現在の活動";
  const process = input.processState;
  if (process !== undefined) {
    if (process.activityStreak >= 2 || (process.recentActivityCount >= 4 && process.recentActivityShare >= 0.6)) {
      signals.push({ targetKind: "activity", targetLabel: "反復した活動", reason: `${activityLabel}で同じ意図の反復が続いている`, score: 0.5 });
    }
    if (process.continuousEngagement >= 3 && process.selfInitiatedRatio <= 0.25) {
      signals.push({ targetKind: "situation", targetLabel: "受け身のやり取り", reason: "受け身のやり取りが続いている", score: 0.5 });
    }
    if (process.toolCallLoad >= 8) signals.push({ targetKind: "activity", targetLabel: "Tool実行量が多い", reason: "直近のTool実行量が多い", score: 0.5 });
  }
  const g3 = input.predictionContext?.g3;
  const g3Items = g3 === undefined ? [] : [
    ...g3.findings.map((finding) => `finding: ${finding}`),
    ...g3.hypotheses.map((hypothesis) => `hypothesis: ${hypothesis}`),
    ...g3.evaluations.map((evaluation) => `evaluation: ${evaluation.hypothesis} -> ${evaluation.verdict} (${evaluation.uncertainty})`)
  ];
  if (g3Items.length > 0) currentEventSignals.push({ targetKind: "event", targetLabel: "G3の調査結果", reason: g3Items.join(" / ").slice(0, 400), score: 0.5 });
  const evaluations = input.includePredictionError === false ? [] : input.predictionContext?.previousPrediction?.output.predictionEvaluations ?? [];
  const predictionError = evaluations.some(({ match, surprise }) => match === "unexpected" || (surprise !== "none" && surprise !== "unknown"));
  if (predictionError) {
    const evaluation = evaluations.find(({ match, surprise }) => match === "unexpected" || (surprise !== "none" && surprise !== "unknown"));
    currentEventSignals.push({ targetKind: "event", targetLabel: "予測と違った出来事", reason: `前回予測との差: ${evaluation?.group ?? "g1"} ${evaluation?.match ?? "unexpected"} / ${evaluation?.surprise ?? "unknown"}`, score: 0.7 });
  }
  return [...currentEventSignals, ...signals].slice(0, 8);
}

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
  readonly metacognition?: MetaCognition;
  readonly memories?: readonly { readonly content: string }[];
  readonly histories?: readonly { readonly content: string }[];
  readonly selfBoundaries?: string;
  readonly subjectId?: string;
};

export function buildContinuousDriveCandidates(input: ContinuousDriveAttentionInput, limit = 3): readonly AttentionCandidate[] {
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
  if ((input.memories ?? []).some(({ content }) => content.trim() !== "")) {
    candidates.push(AttentionCandidateSchema.parse({ source: "memory", kind: "memory", targetKind: "event", targetLabel: "関連する過去の経験", label: "関連する過去の経験", reason: "現在の判断に関連するMemoryがある", score: normalized(0.45) }));
  }
  if ((input.histories ?? []).some(({ content }) => content.trim() !== "")) {
    candidates.push(AttentionCandidateSchema.parse({ source: "memory", kind: "history", targetKind: "event", targetLabel: "直近の会話", label: "直近の会話", reason: "直近の会話履歴がある", score: normalized(0.4) }));
  }
  if (input.selfBoundaries !== undefined && input.selfBoundaries.trim() !== "") {
    candidates.push(AttentionCandidateSchema.parse({ source: "self", kind: "self-boundary", targetKind: "self", targetLabel: "自己の境界", label: "自己の境界", reason: "自己の境界を判断材料にする", score: normalized(0.45) }));
  }
  const negativeEmotions = new Set(["anger", "fear", "anxiety", "sadness", "jealousy", "guilt", "shame", "loneliness", "regret"]);
  const repairSubjectId = input.subjectId ?? (input.profile.subjectId.trim() === "" ? undefined : input.profile.subjectId);
  if (repairSubjectId !== undefined && (input.emotionEpisodes ?? []).some((episode) => episode.status === "active" && episode.targetKind === "subject" && episode.targetId === repairSubjectId && episode.targetId !== episode.agentId && negativeEmotions.has(episode.emotion))) {
    candidates.push(AttentionCandidateSchema.parse({ source: "relationship", kind: "relationship-repair", targetKind: "subject", targetLabel: "現在の相手", label: "関係の緊張を確認", reason: "否定的な感情が現在の相手へ向いている", score: normalized(0.5) }));
  }
  if (input.metacognition?.selfChange !== undefined && input.metacognition.selfChange.trim() !== "") {
    candidates.push(AttentionCandidateSchema.parse({
      source: "metacognition", kind: "metacognition", targetKind: "self", targetLabel: "自己の変化", label: "自己の変化",
      reason: input.metacognition.selfChange.slice(0, 400), score: normalized(0.45)
    }));
  }
  const activeEmotionWorkingSet = selectEmotionWorkingSet((input.emotionEpisodes ?? []).filter(({ status }) => status === "active"));
  for (const episode of activeEmotionWorkingSet) {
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
  const predictionCandidate = predictionAttentionCandidate(input.predictionContext);
  if (predictionCandidate !== undefined) candidates.push(predictionCandidate);
  return candidates.sort((left, right) => right.score - left.score || kindOrder[left.kind] - kindOrder[right.kind] || left.label.localeCompare(right.label)).slice(0, limit);
}

const kindOrder: Readonly<Record<AttentionCandidate["kind"], number>> = { "name-gap": 0, "basic-gap": 1, "person-depth": 2, "memory-gap": 3, concern: 4, emotion: 5, reward: 6, prediction: 7, metacognition: 8, memory: 9, history: 10, "self-boundary": 11, "relationship-repair": 12 };

const normalized = (value: number): number => Number(value.toFixed(4));
const clamp01 = (value: number): number => Math.max(0, Math.min(1, value));
