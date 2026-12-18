import type { ConcernActivityIntent } from "../domain/contracts.js";
import {
  EmotionAppraisalSchema,
  EmotionEpisodeSchema,
  EmotionResolutionSchema,
  emotionDecayFactor,
  emotionProfile,
  type EmotionAppraisal,
  type EmotionEpisode,
  type EmotionResolution
} from "../domain/emotion.js";

export type EmotionEventInput = {
  readonly agentId: string;
  readonly eventId: string;
  readonly occurredAt: string;
  readonly episodes: readonly EmotionEpisode[];
  /** Evaluations produced by Agent Core for this Event. */
  readonly appraisals?: readonly EmotionAppraisal[];
  /** ProcessState evaluations owned by Runtime. */
  readonly processAppraisals?: readonly EmotionAppraisal[];
  /** Targets that this Event resolved. */
  readonly resolutions?: readonly EmotionResolution[];
  readonly newId: () => string;
};

export type EmotionEventResult = {
  /** Current rows including ended rows; callers persist changed rows only. */
  readonly episodes: readonly EmotionEpisode[];
  readonly changed: readonly EmotionEpisode[];
  /** Optional concern activities produced by the same Runtime update. */
  readonly concernActivities?: readonly ConcernActivityIntent[];
};

const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));

function sameTarget(episode: EmotionEpisode, appraisal: EmotionAppraisal): boolean {
  return episode.emotion === appraisal.emotion
    && episode.targetKind === appraisal.targetKind
    && episode.targetLabel === appraisal.targetLabel
    && (episode.causeLabel ?? "") === (appraisal.causeLabel ?? "");
}

function mergeSourceKinds(left: readonly EmotionAppraisal["sourceKinds"][number][], right: readonly EmotionAppraisal["sourceKinds"][number][]): EmotionEpisode["sourceKinds"] {
  const merged = [...new Set([...left, ...right])];
  return merged.slice(0, 4) as EmotionEpisode["sourceKinds"];
}

function matchesResolution(episode: EmotionEpisode, resolution: EmotionResolution): boolean {
  if (episode.status !== "active") return false;
  if (episode.emotion !== resolution.emotion || episode.targetKind !== resolution.targetKind || episode.targetLabel !== resolution.targetLabel) return false;
  return resolution.causeLabel === undefined || episode.causeLabel === resolution.causeLabel;
}

function decay(episode: EmotionEpisode, occurredAt: string): EmotionEpisode {
  if (episode.status === "ended") return episode;
  const nextIntensity = Math.floor(episode.intensity * emotionDecayFactor(episode.emotion));
  if (nextIntensity < 1) {
    return EmotionEpisodeSchema.parse({ ...episode, intensity: 0, status: "ended", updatedAt: occurredAt });
  }
  return EmotionEpisodeSchema.parse({ ...episode, intensity: nextIntensity, updatedAt: occurredAt });
}

function resolve(episode: EmotionEpisode, occurredAt: string): EmotionEpisode {
  const residual = Math.floor(episode.intensity * emotionProfile(episode.emotion).residualRate);
  return EmotionEpisodeSchema.parse({
    ...episode,
    intensity: residual,
    status: residual < 1 ? "ended" : "residual",
    resolvedAt: occurredAt,
    updatedAt: occurredAt
  });
}

function addAppraisal(episodes: EmotionEpisode[], appraisal: EmotionAppraisal, origin: "agent" | "process", input: EmotionEventInput): void {
  const existingIndex = episodes.findIndex((episode) => episode.status === "active" && sameTarget(episode, appraisal));
  const added = appraisal.intensity * 20;
  if (existingIndex >= 0) {
    const existing = episodes[existingIndex] as EmotionEpisode;
    episodes[existingIndex] = EmotionEpisodeSchema.parse({
      ...existing,
      intensity: clamp(existing.intensity + added, 1, 100),
      sourceKinds: mergeSourceKinds(existing.sourceKinds, appraisal.sourceKinds),
      causeEventId: input.eventId,
      updatedAt: input.occurredAt
    });
    return;
  }
  episodes.push(EmotionEpisodeSchema.parse({
    id: input.newId(),
    agentId: input.agentId,
    emotion: appraisal.emotion,
    targetKind: appraisal.targetKind,
    targetLabel: appraisal.targetLabel,
    ...(appraisal.targetKind === "self" ? { targetId: input.agentId } : appraisal.targetKind === "event" ? { targetId: input.eventId } : {}),
    ...(appraisal.causeLabel === undefined ? {} : { causeLabel: appraisal.causeLabel }),
    causeEventId: input.eventId,
    sourceKinds: appraisal.sourceKinds,
    intensity: clamp(added, 1, 100),
    status: "active",
    origin,
    createdAt: input.occurredAt,
    updatedAt: input.occurredAt
  }));
}

/**
 * Applies one Agent Core Event to the target-directed emotion episodes.
 *
 * The function is independent of storage. The caller persists the returned
 * changed rows with the Event and Action in the same transaction.
 */
export function applyEmotionEvent(input: EmotionEventInput): EmotionEventResult {
  const appraisals = [...(input.appraisals ?? []), ...(input.processAppraisals ?? [])].map((appraisal) => EmotionAppraisalSchema.parse(appraisal));
  const resolutions = (input.resolutions ?? []).map((resolution) => EmotionResolutionSchema.parse(resolution));
  const before = input.episodes.map((episode) => EmotionEpisodeSchema.parse(episode));
  let next = before.map((episode) => decay(episode, input.occurredAt));
  for (let index = 0; index < next.length; index += 1) {
    const episode = next[index];
    if (episode === undefined || !resolutions.some((resolution) => matchesResolution(episode, resolution))) continue;
    next[index] = resolve(episode, input.occurredAt);
  }
  for (const appraisal of input.appraisals ?? []) addAppraisal(next, EmotionAppraisalSchema.parse(appraisal), "agent", input);
  for (const appraisal of input.processAppraisals ?? []) addAppraisal(next, EmotionAppraisalSchema.parse(appraisal), "process", input);
  const changed = next.filter((episode) => {
    const previous = before.find(({ id }) => id === episode.id);
    return previous === undefined || JSON.stringify(previous) !== JSON.stringify(episode);
  });
  return { episodes: next, changed };
}

export function activeEmotionEpisodes(episodes: readonly EmotionEpisode[]): readonly EmotionEpisode[] {
  return episodes.filter(({ status }) => status === "active");
}

export function residualEmotionEpisodes(episodes: readonly EmotionEpisode[]): readonly EmotionEpisode[] {
  return episodes.filter(({ status }) => status === "residual");
}
