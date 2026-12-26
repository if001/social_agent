import { z } from "zod";
import type { MotiveKind } from "../domain/contracts.js";

import type { Concern, ConcernCloseReason, Observation } from "../domain/contracts.js";
import type { EmotionEpisode, EmotionEpisodeView } from "../domain/emotion.js";
import type { ConcernLifecycleCreate, CreateConcernInput } from "./concern-create.js";

/**
 * The Runtime-owned signals that inform the LLM review. Raw Event counts and
 * timestamps are collected deterministically; the LLM only interprets their
 * meaning for the current Concern.
 */
export type ConcernReviewSignals = {
  /** Number of previous reviews that returned keep for this active Concern. */
  readonly keepReviewCount: number;
};


export const ConcernReviewCloseReasonSchema = z.enum(["satisfied", "abandoned", "superseded", "stagnant", "bored", "stale"]);
export type ConcernReviewCloseReason = z.infer<typeof ConcernReviewCloseReasonSchema>;

export const ConcernReviewDecisionSchema = z.discriminatedUnion("decision", [
  z.object({
    decision: z.literal("keep"),
    reason: z.string().trim().min(1).max(400)
  }).strict(),
  z.object({
    decision: z.literal("close"),
    reason: z.string().trim().min(1).max(400),
    closeReason: ConcernReviewCloseReasonSchema
  }).strict()
]).describe("現在のConcernを続けるか閉じるか。closeでは理由を一つだけ選ぶ");
export type ConcernReviewDecision = z.infer<typeof ConcernReviewDecisionSchema>;

export type ConcernReviewInput = {
  readonly agentId: string;
  readonly concern: Concern;
  readonly signals: ConcernReviewSignals;
  readonly observation?: Observation;
  readonly experience?: { readonly summary: string; readonly facts: readonly string[] };
  readonly currentDesire?: { readonly focus: string; readonly intention: string };
  readonly createdMemories?: readonly { readonly content: string }[];
  readonly emotionEpisodes?: readonly EmotionEpisode[];
};

export interface ConcernReviewer {
  review(input: ConcernReviewInput, signal: AbortSignal): Promise<ConcernReviewDecision>;
}

export type DeactivateInput = {
  readonly agentId: string;
  readonly trigger: "concern-due" | "post-event" | "reflection" | "stale" | "reset" | "manual";
  readonly now: string;
  readonly observation?: Observation;
  readonly experience?: { readonly summary: string; readonly facts: readonly string[] };
  readonly currentDesire?: { readonly focus: string; readonly intention: string };
  readonly createdMemories?: readonly { readonly content: string }[];
  readonly emotionEpisodes?: readonly EmotionEpisode[];
  readonly explicitReason?: ConcernCloseReason;
  readonly evidenceMemoryIds?: readonly string[];
  /** Expected active Concern; protects retries from closing a newer successor. */
  readonly concernId?: string;
  /** Audit linkage for the Event/run that caused this close. */
  readonly eventId?: string;
  readonly runId?: string;
  readonly reflectionId?: string;
};

export type DeactivateResult =
  | { readonly closed: false; readonly reason: string }
  | { readonly closed: true; readonly concernId: string; readonly reason: ConcernCloseReason; readonly emotionEpisodes?: readonly EmotionEpisode[] };

/**
 * Persistence port. `close` must update the active Concern and write its
 * `deactivated` Activity in one transaction; it must be idempotent for a
 * Concern that is already inactive.
 */
export interface ConcernContextLoader {
  loadActive(agentId: string): Promise<Concern | undefined>;
  loadSignals(agentId: string, concern: Concern, now: string): Promise<ConcernReviewSignals>;
  /** Current emotion state after a close, used by successor Concern creation. */
  loadEmotionEpisodes?(agentId: string): Promise<readonly EmotionEpisode[]>;
}

export interface ConcernLifecycleRepository extends ConcernContextLoader {
  recordReview(input: {
    readonly agentId: string;
    readonly concernId: string;
    readonly decision: "keep" | "close";
    readonly reason: string;
    readonly now: string;
    readonly evidenceMemoryIds?: readonly string[];
    readonly eventId?: string;
    readonly runId?: string;
    readonly reflectionId?: string;
  }): Promise<void>;
  update(input: {
    readonly agentId: string;
    readonly concernId: string;
    readonly focus: string;
    readonly motiveKinds: readonly MotiveKind[];
    readonly evidenceMemoryIds?: readonly string[];
    readonly eventId?: string;
    readonly runId?: string;
    readonly reflectionId?: string;
    readonly now: string;
  }): Promise<void>;
  close(input: {
    readonly agentId: string;
    readonly concernId: string;
    readonly reason: ConcernCloseReason;
    readonly evidenceMemoryIds?: readonly string[];
    readonly now: string;
  }): Promise<void>;
}

export type ConcernLifecycleDecision =
  | { readonly decision: "keep" }
  | { readonly decision: "update"; readonly intent: ConcernUpdateIntent; readonly reason: string }
  | { readonly decision: "close"; readonly closeReason: ConcernCloseReason; readonly evidenceMemoryIds?: readonly string[] };

export type ConcernUpdateIntent = "refine" | "shorten" | "correct" | "reframe";

export type ConcernUpdateInput = {
  readonly agentId: string;
  readonly intent: ConcernUpdateIntent;
  readonly reason: string;
  readonly memories?: readonly { readonly content: string }[];
  readonly concernContext?: unknown;
  readonly concernFocusContext?: import("./concern-create.js").ConcernFocusContext;
  readonly now: string;
  readonly evidenceMemoryIds?: readonly string[];
  readonly eventId?: string;
  readonly runId?: string;
  readonly reflectionId?: string;
  readonly emotionEpisodes?: readonly EmotionEpisodeView[];
};

export type ConcernUpdateCandidate = {
  readonly focus: string;
  readonly motiveKinds: readonly MotiveKind[];
};

export interface ConcernUpdateGenerator {
  generate(input: { readonly concern: Concern; readonly intent: ConcernUpdateIntent; readonly reason: string; readonly memories: readonly { readonly content: string }[]; readonly concernContext?: unknown; readonly concernFocusContext?: import("./concern-create.js").ConcernFocusContext; readonly emotionEpisodes?: readonly EmotionEpisodeView[] }, signal: AbortSignal): Promise<ConcernUpdateCandidate>;
}

export type ConcernLifecycleApplyInput = {
  readonly agentId: string;
  readonly concernId?: string;
  readonly trigger: "concern-due" | "post-event" | "reflection" | "stale" | "reset" | "manual";
  readonly now: string;
  readonly evidenceMemoryIds?: readonly string[];
  readonly eventId?: string;
  readonly runId?: string;
  readonly reflectionId?: string;
  readonly memories?: readonly { readonly content: string }[];
  readonly concernContext?: unknown;
};

export type ConcernLifecycleApplyResult =
  | { readonly applied: "keep" }
  | { readonly applied: "update"; readonly concernId: string }
  | { readonly applied: "close"; readonly concernId: string; readonly reason: ConcernCloseReason };

/**
 * The single close operation. It does not create a successor; callers invoke
 * ConcernLifecycle.create after a successful close.
 */
export class ConcernLifecycle {
  constructor(private readonly repository: ConcernLifecycleRepository, private readonly reviewer: ConcernReviewer, private readonly creation?: ConcernLifecycleCreate, private readonly updater?: ConcernUpdateGenerator) {}

  async create(input: CreateConcernInput, signal: AbortSignal): Promise<Concern | undefined> {
    if (this.creation === undefined) throw new Error("Concern creation is not configured");
    return this.creation.create(input, signal);
  }

  async applyDecision(input: ConcernLifecycleApplyInput, decision: ConcernLifecycleDecision, signal: AbortSignal): Promise<ConcernLifecycleApplyResult> {
    if (decision.decision === "keep") return { applied: "keep" };
    if (decision.decision === "update") {
      const concern = await this.update({ ...input, intent: decision.intent, reason: decision.reason }, signal);
      return { applied: "update", concernId: concern.id };
    }
    const closed = await this.deactivate({ ...input, explicitReason: decision.closeReason, ...(decision.evidenceMemoryIds === undefined ? {} : { evidenceMemoryIds: decision.evidenceMemoryIds }) }, signal);
    if (!closed.closed) throw new Error(closed.reason);
    return { applied: "close", concernId: closed.concernId, reason: closed.reason };
  }

  async update(input: ConcernUpdateInput, signal: AbortSignal): Promise<Concern> {
    if (this.updater === undefined) throw new Error("Concern update generator is not configured");
    const concern = await this.repository.loadActive(input.agentId);
    if (concern === undefined) throw new Error("Active Concern was not found");
    const candidate = await this.generateUpdate({ ...input, concern }, signal);
    await this.repository.update({
      agentId: input.agentId,
      concernId: concern.id,
      focus: candidate.focus,
      motiveKinds: candidate.motiveKinds,
      now: input.now,
      ...(input.evidenceMemoryIds === undefined ? {} : { evidenceMemoryIds: input.evidenceMemoryIds }),
      ...(input.eventId === undefined ? {} : { eventId: input.eventId }),
      ...(input.runId === undefined ? {} : { runId: input.runId }),
      ...(input.reflectionId === undefined ? {} : { reflectionId: input.reflectionId })
    });
    return { ...concern, focus: candidate.focus, motiveKinds: [...candidate.motiveKinds] };
  }

  async generateUpdate(input: ConcernUpdateInput & { readonly concern: Concern }, signal: AbortSignal): Promise<ConcernUpdateCandidate> {
    if (this.updater === undefined) throw new Error("Concern update generator is not configured");
    return this.updater.generate({ concern: input.concern, intent: input.intent, reason: input.reason, memories: input.memories ?? [], ...(input.concernContext === undefined ? {} : { concernContext: input.concernContext }), ...(input.concernFocusContext === undefined ? {} : { concernFocusContext: input.concernFocusContext }), ...(input.emotionEpisodes === undefined ? {} : { emotionEpisodes: input.emotionEpisodes }) }, signal);
  }

  async deactivate(input: DeactivateInput, signal: AbortSignal): Promise<DeactivateResult> {
    const concern = await this.repository.loadActive(input.agentId);
    if (concern === undefined) return { closed: false, reason: "active concern is absent" };
    if (input.concernId !== undefined && concern.id !== input.concernId) return { closed: false, reason: "active Concern changed" };

    if (input.explicitReason !== undefined) {
      await this.repository.close({
        agentId: input.agentId,
        concernId: concern.id,
        reason: input.explicitReason,
        now: input.now,
        ...(input.evidenceMemoryIds === undefined ? {} : { evidenceMemoryIds: input.evidenceMemoryIds }),
        ...(input.eventId === undefined ? {} : { eventId: input.eventId }),
        ...(input.runId === undefined ? {} : { runId: input.runId }),
        ...(input.reflectionId === undefined ? {} : { reflectionId: input.reflectionId })
      });
      const emotionEpisodes = this.repository.loadEmotionEpisodes === undefined ? undefined : await this.repository.loadEmotionEpisodes(input.agentId);
      return { closed: true, concernId: concern.id, reason: input.explicitReason, ...(emotionEpisodes === undefined ? {} : { emotionEpisodes }) };
    }

    const signals = await this.repository.loadSignals(input.agentId, concern, input.now);
    const review = await this.reviewer.review({ agentId: input.agentId, concern, signals, ...(input.observation === undefined ? {} : { observation: input.observation }), ...(input.experience === undefined ? {} : { experience: input.experience }), ...(input.currentDesire === undefined ? {} : { currentDesire: input.currentDesire }), ...(input.createdMemories === undefined ? {} : { createdMemories: input.createdMemories }), ...(input.emotionEpisodes === undefined ? {} : { emotionEpisodes: input.emotionEpisodes }) }, signal);
    if (review.decision === "keep") {
      await this.repository.recordReview({
        agentId: input.agentId,
        concernId: concern.id,
        decision: "keep",
        reason: review.reason,
        now: input.now,
        ...(input.evidenceMemoryIds === undefined ? {} : { evidenceMemoryIds: input.evidenceMemoryIds }),
        ...(input.eventId === undefined ? {} : { eventId: input.eventId }),
        ...(input.runId === undefined ? {} : { runId: input.runId }),
        ...(input.reflectionId === undefined ? {} : { reflectionId: input.reflectionId })
      });
      return { closed: false, reason: review.reason };
    }

    await this.repository.close({
      agentId: input.agentId,
      concernId: concern.id,
      reason: review.closeReason,
      now: input.now,
      ...(input.evidenceMemoryIds === undefined ? {} : { evidenceMemoryIds: input.evidenceMemoryIds }),
      ...(input.eventId === undefined ? {} : { eventId: input.eventId }),
      ...(input.runId === undefined ? {} : { runId: input.runId })
    });
    const emotionEpisodes = this.repository.loadEmotionEpisodes === undefined ? undefined : await this.repository.loadEmotionEpisodes(input.agentId);
    return { closed: true, concernId: concern.id, reason: review.closeReason, ...(emotionEpisodes === undefined ? {} : { emotionEpisodes }) };
  }
}
