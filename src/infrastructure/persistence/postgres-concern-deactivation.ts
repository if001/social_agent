import { and, asc, desc, eq, gte, isNull, sql } from "drizzle-orm";

import type { ConcernLifecycleRepository, ConcernReviewSignals } from "../../application/concern-deactivation.js";
import { AgentRunResultSchema, ConcernSchema, DomainError, type Concern, type ConcernCloseReason, type MotiveKind } from "../../domain/contracts.js";
import type { RuntimeDatabase } from "./runtime-database.js";
import { agentRuns, agentStates, concernActivities, concerns, memories, toolExecutions } from "./schema.js";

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

  async loadSignals(agentId: string, concern: Concern, now: string): Promise<ConcernReviewSignals> {
    const nowDate = new Date(now);
    const concernRow = (await this.database.db.select({ createdAt: concerns.createdAt }).from(concerns).where(eq(concerns.id, concern.id)).limit(1))[0];
    const createdAt = concernRow?.createdAt ?? nowDate;

    const activities = await this.database.db.select({ kind: concernActivities.kind, occurredAt: concernActivities.occurredAt }).from(concernActivities).where(eq(concernActivities.concernId, concern.id)).orderBy(asc(concernActivities.occurredAt));
    const reviews = activities.filter(({ kind }) => kind === "presented" || kind === "reviewed");
    const lastReview = reviews.at(-1);

    const runs = await this.database.db.select({ result: agentRuns.result }).from(agentRuns).where(and(eq(agentRuns.agentId, agentId), gte(agentRuns.startedAt, createdAt))).orderBy(desc(agentRuns.startedAt)).limit(20);
    // anger/anxiety are the closest existing EmotionCodes for frustration/restlessness.
    let boredom = 0, frustration = 0, restlessness = 0, avoid = 0, rest = 0, play = 0;
    for (const run of runs) {
      const parsed = AgentRunResultSchema.safeParse(run.result);
      if (!parsed.success) continue;
      for (const affect of parsed.data.assessment?.feeling ?? []) {
        if (affect.emotion === "boredom") boredom += 1;
        else if (affect.emotion === "anger") frustration += 1;
        else if (affect.emotion === "anxiety") restlessness += 1;
      }
      const intention = parsed.data.output.desire?.intention;
      if (intention === "rest") { rest += 1; avoid += 1; }
      else if (intention === "play") play += 1;
    }

    const recentTools = await this.database.db.select({ tool: toolExecutions.tool, input: toolExecutions.input, error: toolExecutions.error }).from(toolExecutions).innerJoin(agentRuns, eq(toolExecutions.runId, agentRuns.id)).where(and(eq(agentRuns.agentId, agentId), gte(toolExecutions.startedAt, createdAt))).orderBy(desc(toolExecutions.startedAt)).limit(50);
    const approachCounts = new Map<string, number>();
    let recentFailures = 0;
    for (const execution of recentTools) {
      if (execution.error === null) continue;
      recentFailures += 1;
      const key = `${execution.tool}:${JSON.stringify(execution.input)}`;
      approachCounts.set(key, (approachCounts.get(key) ?? 0) + 1);
    }
    const sameApproachRepeats = [...approachCounts.values()].reduce((total, count) => total + Math.max(0, count - 1), 0);

    const since = createdAt;
    const recentMemories = await this.database.db.select({ content: memories.content, occurredAt: memories.occurredAt }).from(memories).where(and(eq(memories.agentId, agentId), sql`${memories.occurredAt} >= ${since}`)).orderBy(desc(memories.occurredAt)).limit(50);
    const lastProgressAt = recentMemories[0]?.occurredAt ?? createdAt;
    const eventCountRow = (await this.database.db.select({ count: sql<number>`count(*)::int` }).from(agentRuns).where(and(eq(agentRuns.agentId, agentId), gte(agentRuns.startedAt, lastProgressAt))))[0];
    const eventsSinceProgress = eventCountRow?.count ?? 0;
    const themeTokens = concern.focus.split(/[\s、。・/]+/u).filter((token) => token.length >= 2);
    const sameThemeRepeats = themeTokens.length === 0 ? 0 : recentMemories.filter(({ content }) => themeTokens.some((token) => content.includes(token))).length;

    const state = (await this.database.db.select({ commitments: agentStates.commitments, moodVector: agentStates.moodVector }).from(agentStates).where(eq(agentStates.agentId, agentId)).limit(1))[0];
    const commitments = textArray(state?.commitments);
    const moodLevels = typeof state?.moodVector === "object" && state.moodVector !== null ? (state.moodVector as { levels?: Record<string, number> }).levels : undefined;
    const moodBoredom = Math.round((moodLevels?.boredom ?? 0) / 25);
    // There is no structural Concern-to-Commitment link yet; the LLM receives
    // the commitments themselves and decides whether the Concern is protected.
    const commitmentFlag = false;
    boredom += moodBoredom;

    return {
      activeForDays: daysBetween(createdAt, nowDate),
      createdAt: createdAt.toISOString(),
      eventsSinceProgress,
      lastProgressAt: lastProgressAt.toISOString(),
      recentFeelings: { boredom, frustration, restlessness },
      recentDesires: { avoid, rest, play },
      recentFailures,
      sameApproachRepeats,
      newMemoryCount: recentMemories.length,
      sameThemeRepeats,
      commitmentFlag,
      commitments,
      ...(lastReview === undefined ? {} : { lastReviewAt: lastReview.occurredAt.toISOString() }),
      reviewCount: reviews.length
    };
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
