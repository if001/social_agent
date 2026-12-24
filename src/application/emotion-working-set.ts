import type { EmotionEpisode } from "../domain/emotion.js";

/** Maximum number of emotion episodes that may steer one Event's decision. */
export const EMOTION_WORKING_SET_LIMIT = 5;

export type EmotionWorkingSetContext = {
  readonly targetLabels?: readonly string[];
  readonly targetIds?: readonly string[];
  readonly limit?: number;
};

/**
 * Select the small set of emotion episodes used for this Event's decisions.
 * All persisted episodes remain available for decay, resolution and reflection.
 */
export function selectEmotionWorkingSet(
  episodes: readonly EmotionEpisode[],
  context: EmotionWorkingSetContext = {}
): readonly EmotionEpisode[] {
  const limit = Math.max(0, Math.min(context.limit ?? EMOTION_WORKING_SET_LIMIT, EMOTION_WORKING_SET_LIMIT));
  if (limit === 0) return [];
  const labels = new Set((context.targetLabels ?? []).map((value) => value.trim()).filter((value) => value !== ""));
  const ids = new Set((context.targetIds ?? []).map((value) => value.trim()).filter((value) => value !== ""));
  const hasTarget = labels.size > 0 || ids.size > 0;
  const matchesTarget = (episode: EmotionEpisode): boolean => !hasTarget || (episode.targetId === undefined ? labels.has(episode.targetLabel) : ids.has(episode.targetId));
  const ranked = episodes
    .filter(({ status }) => status === "active" || status === "residual")
    .map((episode, index) => ({ episode, index, matched: matchesTarget(episode) }))
    .sort((left, right) =>
      Number(right.matched) - Number(left.matched)
      || right.episode.intensity - left.episode.intensity
      || right.episode.updatedAt.localeCompare(left.episode.updatedAt)
      || left.episode.id.localeCompare(right.episode.id)
      || left.index - right.index
    );
  const selected: EmotionEpisode[] = [];
  const grouped = new Set<string>();
  for (const { episode } of ranked) {
    const key = `${episode.emotion}\u0000${episode.targetKind}\u0000${episode.targetId ?? `label:${episode.targetLabel}`}\u0000${episode.status}`;
    if (grouped.has(key)) continue;
    grouped.add(key);
    selected.push(episode);
    if (selected.length >= limit) break;
  }
  return selected;
}
