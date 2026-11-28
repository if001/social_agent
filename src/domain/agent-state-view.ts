import type { ConversationMode, Feeling, Mood, MotiveKind } from "./contracts.js";
import { emotionLabels, motiveKindLabels } from "./agent-state-metadata.js";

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

export function describeFeeling(feeling: readonly { readonly emotion: string; readonly intensity: number }[] | undefined): string {
  if (feeling === undefined || feeling.length === 0) return "特に残る感情はない";
  return feeling.map(({ emotion, intensity }) => `${label(emotion, emotionLabels)}（強さ ${String(intensity)}）`).join("、");
}

export function describeMood(mood: Pick<Mood, "levels">, limit = 3): string {
  const parts = Object.entries(mood.levels)
    .filter((entry): entry is [string, number] => typeof entry[1] === "number" && Number.isFinite(entry[1]) && entry[1] > 0)
    .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
    .slice(0, limit)
    .map(([emotion, level]) => `${label(emotion, emotionLabels)}（強さ ${String(Math.max(1, Math.min(5, Math.round(level / 4))))}）`);
  return parts.length === 0 ? "特に強い気分はない" : parts.join("、");
}

export function describeConcern(focus: string, motiveKinds: readonly MotiveKind[] | readonly string[]): string {
  return `関心: ${focus}\n動機: ${describeMotiveKinds(motiveKinds)}`;
}

export function describeAssessment(feeling: Feeling | undefined): string {
  return `感情: ${describeFeeling(feeling)}`;
}

const conversationModeLabels: Readonly<Record<ConversationMode, string>> = {
  inquiry: "確かめたいことを掘る",
  share: "自分が伝えたいことを共有する",
  play: "連想や感情を少し遊ぶ",
  "know-peer": "相手の見方や好みを少し知る"
};

export function describeConversation(mode: ConversationMode, goal: string): string {
  return `会話の向き: ${conversationModeLabels[mode]}\n今回の目的: ${goal}`;
}
