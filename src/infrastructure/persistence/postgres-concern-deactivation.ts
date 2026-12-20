import { and, eq, isNull, sql } from "drizzle-orm";

import type { ConcernLifecycleRepository, ConcernReviewSignals } from "../../application/concern-deactivation.js";
import { ConcernSchema, DomainError, type Concern, type ConcernCloseReason, type MotiveKind } from "../../domain/contracts.js";
import { emotionProfile, type EmotionCode } from "../../domain/emotion.js";
import type { RuntimeDatabase } from "./runtime-database.js";
import { PostgresEmotionEpisodeRepository } from "./postgres-emotion-episode.js";
import { autonomousSchedules, concernActivities, concerns, emotionEpisodes } from "./schema.js";

const DAY_MS = 86_400_000;

function daysBetween(from: Date, to: Date): number {
  return Math.max(0, Math.floor((to.getTime() - from.getTime()) / DAY_MS));
}

function textArray(value: unknown): readonly string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

/**
 * Read-only signal collection plus the transactional close. The reason is
 * written to `concern_activities.reason`, so the close and its audit record
 * commit atomically.
 */
export class PostgresConcernDeactivationRepository implements ConcernLifecycleRepository {
  constructor(private readonly database: RuntimeDatabase) {}

  async loadActive(agentId: string): Promise<Concern | undefined> {
    const row = (await this.database.db.select().from(concerns).where(and(
      eq(concerns.agentId, agentId),
      eq(concerns.status, "active"),
      isNull(concerns.deletedAt)
    )).limit(1))[0];
    return row === undefined ? undefined : ConcernSchema.parse({ id: row.id, focus: row.focus, motiveKinds: row.motiveKinds, status: row.status });
  }

  async loadEmotionEpisodes(agentId: string) {
    return new PostgresEmotionEpisodeRepository({ db: this.database.db }).listAll(agentId, ["active", "residual"]);
  }

  async loadSignals(agentId: string, concern: Concern, _now: string): Promise<ConcernReviewSignals> {
    const row = await this.database.db.select({ count: sql<number>`count(*)::int` }).from(concernActivities).where(and(
      eq(concernActivities.concernId, concern.id),
      eq(concernActivities.kind, "reviewed"),
      eq(concernActivities.direction, "keep")
    )).then((rows) => rows[0]);
    return { keepReviewCount: row?.count ?? 0 };
  }

  async recordReview(input: {
    readonly agentId: string;
    readonly concernId: string;
    readonly decision: "keep" | "close";
    readonly reason: string;
    readonly now: string;
    readonly evidenceMemoryIds?: readonly string[];
    readonly eventId?: string;
    readonly runId?: string;
    readonly reflectionId?: string;
  }): Promise<void> {
    await this.database.db.insert(concernActivities).values({
      id: `review:${input.agentId}:${input.concernId}:${input.now}`,
      concernId: input.concernId,
      kind: "reviewed",
      direction: input.decision,
      reason: input.reason,
      evidenceMemoryIds: [...(input.evidenceMemoryIds ?? [])],
      ...(input.eventId === undefined ? {} : { eventId: input.eventId }),
      ...(input.runId === undefined ? {} : { runId: input.runId }),
      ...(input.reflectionId === undefined ? {} : { reflectionId: input.reflectionId }),
      occurredAt: new Date(input.now)
    }).onConflictDoNothing({ target: concernActivities.id });
  }

  async update(input: { readonly agentId: string; readonly concernId: string; readonly focus: string; readonly motiveKinds: readonly MotiveKind[]; readonly evidenceMemoryIds?: readonly string[]; readonly eventId?: string; readonly runId?: string; readonly reflectionId?: string; readonly now: string }): Promise<void> {
    await this.database.transaction(async (transaction) => {
      await transaction.delete(autonomousSchedules).where(and(eq(autonomousSchedules.agentId, input.agentId), eq(autonomousSchedules.kind, "concern-due")));
      const updated = await transaction.update(concerns).set({ focus: input.focus, motiveKinds: [...input.motiveKinds], version: sql`${concerns.version}+1`, updatedAt: new Date(input.now) }).where(and(
        eq(concerns.agentId, input.agentId),
        eq(concerns.id, input.concernId),
        eq(concerns.status, "active"),
        isNull(concerns.deletedAt)
      )).returning({ id: concerns.id });
      if (updated.length === 0) throw new DomainError("CONFLICT", `Active Concern was not found: ${input.concernId}`);
      await transaction.insert(concernActivities).values({
        id: `update:${input.agentId}:${input.concernId}:${input.now}`,
        concernId: input.concernId,
        kind: "reviewed",
        evidenceMemoryIds: [...(input.evidenceMemoryIds ?? [])],
        ...(input.eventId === undefined ? {} : { eventId: input.eventId }),
        ...(input.runId === undefined ? {} : { runId: input.runId }),
        ...(input.reflectionId === undefined ? {} : { reflectionId: input.reflectionId }),
        occurredAt: new Date(input.now)
      }).onConflictDoNothing({ target: concernActivities.id });
    });
  }

  async close(input: { readonly agentId: string; readonly concernId: string; readonly reason: ConcernCloseReason; readonly evidenceMemoryIds?: readonly string[]; readonly eventId?: string; readonly runId?: string; readonly reflectionId?: string; readonly now: string }): Promise<void> {
    await this.database.transaction(async (transaction) => {
      const concern = (await transaction.select({ focus: concerns.focus }).from(concerns).where(and(eq(concerns.agentId, input.agentId), eq(concerns.id, input.concernId))).limit(1))[0];
      await transaction.delete(autonomousSchedules).where(and(eq(autonomousSchedules.agentId, input.agentId), eq(autonomousSchedules.kind, "concern-due")));
      const updated = await transaction.update(concerns).set({ status: "inactive", version: sql`${concerns.version}+1`, updatedAt: new Date(input.now) }).where(and(
        eq(concerns.agentId, input.agentId),
        eq(concerns.id, input.concernId),
        eq(concerns.status, "active"),
        isNull(concerns.deletedAt)
      )).returning({ id: concerns.id });
      if (updated.length === 0) {
        const current = (await transaction.select({ status: concerns.status }).from(concerns).where(and(eq(concerns.agentId, input.agentId), eq(concerns.id, input.concernId))).limit(1))[0];
        if (current?.status === "inactive") return;
        throw new DomainError("CONFLICT", `Active Concern was not found: ${input.concernId}`);
      }
      const targeted = await transaction.select({ id: emotionEpisodes.id, emotion: emotionEpisodes.emotion, intensity: emotionEpisodes.intensity, targetId: emotionEpisodes.targetId, targetLabel: emotionEpisodes.targetLabel }).from(emotionEpisodes).where(and(
        eq(emotionEpisodes.agentId, input.agentId),
        eq(emotionEpisodes.targetKind, "concern"),
        eq(emotionEpisodes.status, "active")
      ));
      for (const episode of targeted) {
        const matches = episode.targetId === input.concernId || (episode.targetId === null && concern !== undefined && episode.targetLabel === concern.focus);
        if (!matches) continue;
        const residual = Math.floor(episode.intensity * emotionProfile(episode.emotion as EmotionCode).residualRate);
        await transaction.update(emotionEpisodes).set({
          intensity: residual,
          status: residual < 1 ? "ended" : "residual",
          resolvedAt: new Date(input.now),
          updatedAt: new Date(input.now)
        }).where(eq(emotionEpisodes.id, episode.id));
      }
      await transaction.insert(concernActivities).values({
        id: `deactivation:${input.agentId}:${input.concernId}:${input.now}`,
        concernId: input.concernId,
        kind: "deactivated",
        reason: input.reason,
        evidenceMemoryIds: [...(input.evidenceMemoryIds ?? [])],
        ...(input.eventId === undefined ? {} : { eventId: input.eventId }),
        ...(input.runId === undefined ? {} : { runId: input.runId }),
        ...(input.reflectionId === undefined ? {} : { reflectionId: input.reflectionId }),
        occurredAt: new Date(input.now)
      }).onConflictDoNothing({ target: concernActivities.id });
    });
  }
}
