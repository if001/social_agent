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
  /** A known future Event is approaching; active future-targeted emotions do not decay yet. */
  readonly futureProximity?: { readonly approaching: boolean };
  /** Resolves the current Event target to a canonical ID when one exists. */
  readonly resolveTargetId?: (target: Pick<EmotionAppraisal, "targetKind" | "targetLabel">, phase: "appraisal" | "resolution") => string | undefined;
  readonly newId: () => string;
};

export type EmotionEventResult = {
  /** Current rows including ended rows; callers persist changed rows only. */
  readonly episodes: readonly EmotionEpisode[];
  readonly changed: readonly EmotionEpisode[];
  /** Optional concern activities produced by the same Runtime update. */
  readonly concernActivities?: readonly ConcernActivityIntent[];
};


export type EmotionTargetResolutionContext = {
  readonly agentId: string;
  readonly eventId: string;
  readonly subjectId?: string;
  readonly activeConcernId?: string;
  readonly activeConcernFocus?: string;
  readonly subjectLabels?: readonly string[];
  /** Runtime-only aliases for known Relationship subjects, never model output. */
  readonly subjectAliases?: readonly { readonly subjectId: string; readonly label: string }[];
};

/** Resolves only targets whose identity is available from the current Event context. */
export function resolveEmotionTargetId(context: EmotionTargetResolutionContext, target: Pick<EmotionAppraisal, "targetKind" | "targetLabel">): string | undefined {
  if (target.targetKind === "self") return context.agentId;
  if (target.targetKind === "event") return context.eventId;
  if (target.targetKind === "subject") {
    const resolutionLabels = new Set([...(context.subjectId === undefined ? [] : [context.subjectId]), ...(context.subjectLabels ?? [])].map((value) => value.trim()).filter((value) => value !== ""));
    if (context.subjectId !== undefined && resolutionLabels.has(target.targetLabel)) return context.subjectId;
    const matchingAliases = context.subjectAliases?.filter(({ label }) => label === target.targetLabel) ?? [];
    const matchingIds = new Set(matchingAliases.map(({ subjectId }) => subjectId));
    return matchingIds.size === 1 ? matchingIds.values().next().value : undefined;
  }
  if (target.targetKind === "concern") {
    if (context.activeConcernId === undefined) return undefined;
    const labels = new Set([context.activeConcernId, ...(context.activeConcernFocus === undefined ? [] : [context.activeConcernFocus])].map((value) => value.trim()).filter((value) => value !== ""));
    return labels.has(target.targetLabel) ? context.activeConcernId : undefined;
  }
  return undefined;
}

const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));

function sameTarget(episode: EmotionEpisode, appraisal: EmotionAppraisal, targetId: string | undefined): boolean {
  if (episode.targetId !== undefined && targetId !== undefined) {
    if (episode.targetId !== targetId) return false;
  } else if (episode.targetLabel !== appraisal.targetLabel) {
    return false;
  }
  return episode.emotion === appraisal.emotion
    && episode.targetKind === appraisal.targetKind
    && (episode.causeLabel ?? "") === (appraisal.causeLabel ?? "");
}

function mergeSourceKinds(left: readonly EmotionAppraisal["sourceKinds"][number][], right: readonly EmotionAppraisal["sourceKinds"][number][]): EmotionEpisode["sourceKinds"] {
  const merged = [...new Set([...left, ...right])];
  return merged.slice(0, 4) as EmotionEpisode["sourceKinds"];
}

function matchesResolution(episode: EmotionEpisode, resolution: EmotionResolution, targetId: string | undefined): boolean {
  if (episode.status !== "active") return false;
  if (episode.emotion !== resolution.emotion || episode.targetKind !== resolution.targetKind) return false;
  if (episode.targetId !== undefined) {
    if (targetId !== undefined) {
      if (episode.targetId !== targetId) return false;
    } else if (resolution.targetKind !== "event" || episode.targetLabel !== resolution.targetLabel) {
      return false;
    }
  } else if (episode.targetLabel !== resolution.targetLabel) {
    return false;
  }
  return resolution.causeLabel === undefined || episode.causeLabel === resolution.causeLabel;
}

function decay(episode: EmotionEpisode, occurredAt: string, preserveFuture: boolean): EmotionEpisode {
  if (episode.status === "ended") return episode;
  if (preserveFuture && episode.status === "active" && episode.targetKind === "future") {
    return EmotionEpisodeSchema.parse({ ...episode, updatedAt: occurredAt });
  }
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
  const targetId = input.resolveTargetId?.(appraisal, "appraisal") ?? (appraisal.targetKind === "self" ? input.agentId : appraisal.targetKind === "event" ? input.eventId : undefined);
  const existingIndex = episodes.findIndex((episode) => episode.status === "active" && sameTarget(episode, appraisal, targetId));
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
    ...(targetId === undefined ? {} : { targetId }),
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
function appraisalTargetId(appraisal: EmotionAppraisal, input: EmotionEventInput): string | undefined {
  return input.resolveTargetId?.(appraisal, "appraisal") ?? (appraisal.targetKind === "self" ? input.agentId : appraisal.targetKind === "event" ? input.eventId : undefined);
}

function appraisalKey(appraisal: Pick<EmotionAppraisal, "emotion" | "targetKind" | "targetLabel" | "causeLabel">, targetId: string | undefined): string {
  const target = targetId === undefined ? `label:${appraisal.targetLabel}` : `id:${targetId}`;
  return `${appraisal.emotion}\u0000${appraisal.targetKind}\u0000${target}\u0000${appraisal.causeLabel ?? ""}`;
}

export function applyEmotionEvent(input: EmotionEventInput): EmotionEventResult {
  const resolutions = (input.resolutions ?? []).map((resolution) => EmotionResolutionSchema.parse(resolution));
  const before = input.episodes.map((episode) => EmotionEpisodeSchema.parse(episode));
  let next = before.map((episode) => decay(episode, input.occurredAt, input.futureProximity?.approaching === true));
  for (let index = 0; index < next.length; index += 1) {
    const episode = next[index];
    if (episode === undefined || !resolutions.some((resolution) => matchesResolution(episode, resolution, input.resolveTargetId?.(resolution, "resolution")))) continue;
    next[index] = resolve(episode, input.occurredAt);
  }
  const agentAppraisals = (input.appraisals ?? []).map((appraisal) => EmotionAppraisalSchema.parse(appraisal));
  const processAppraisals = (input.processAppraisals ?? []).map((appraisal) => EmotionAppraisalSchema.parse(appraisal));
  const agentKeys = new Set(agentAppraisals.map((appraisal) => appraisalKey(appraisal, appraisalTargetId(appraisal, input))));
  for (const appraisal of agentAppraisals) addAppraisal(next, appraisal, "agent", input);
  for (const appraisal of processAppraisals) {
    if (!agentKeys.has(appraisalKey(appraisal, appraisalTargetId(appraisal, input)))) addAppraisal(next, appraisal, "process", input);
  }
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
