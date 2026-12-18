import type { EventAssessment, MotiveKind } from "./contracts.js";
import { describeEmotionEpisodeView, type EmotionEpisodeView } from "./emotion.js";
import { motiveKindLabels } from "./agent-state-metadata.js";
import { emotionLabels } from "./emotion.js";

/**
 * Canonical enum code to model-facing wording. These labels are a rendering
 * aid, not persisted state: an unknown future code remains readable by
 * falling back to the code itself.
 */
function label(value: string, labels: Readonly<Record<string, string>>): string {
  return labels[value] ?? value;
}

export function describeMotiveKinds(motiveKinds: readonly string[]): string {
  return motiveKinds.length === 0 ? "特定できていない" : motiveKinds.map((value) => label(value, motiveKindLabels)).join("、");
}

export function describeEmotionEpisodes(views: readonly EmotionEpisodeView[], limit = 5): string {
  if (views.length === 0) return "特に残る感情はない";
  return views.slice(0, limit).map(describeEmotionEpisodeView).join("、");
}

export function describeConcern(focus: string, motiveKinds: readonly MotiveKind[] | readonly string[]): string {
  return `関心: ${focus}\n動機: ${describeMotiveKinds(motiveKinds)}`;
}

export function describeAssessment(assessment: EventAssessment | undefined): string {
  if (assessment === undefined) return "感情評価なし";
  const appraisals = assessment.emotions === undefined ? "なし" : assessment.emotions.map(({ emotion, targetLabel, intensity }) => `${label(emotion, emotionLabels)}（対象: ${targetLabel}、強さ ${String(intensity)}）`).join("、");
  const resolutions = assessment.emotionResolutions === undefined ? "なし" : assessment.emotionResolutions.map(({ emotion, targetLabel }) => `${label(emotion, emotionLabels)}（対象: ${targetLabel}）`).join("、");
  return `感情評価: ${appraisals}。解消: ${resolutions}`;
}
