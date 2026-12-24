import { and, asc, desc, eq, gt, gte, inArray, isNotNull, like, lte, ne, notLike, sql } from "drizzle-orm";
import type { Pool, QueryResultRow } from "pg";
import type { z } from "zod";

import type { IdGenerator, MemoryEmbeddingPreparer, RetrievalService } from "../../application/ports.js";
import type { ConcernCloseReason } from "../../domain/contracts.js";
import { ConcernLifecycle } from "../../application/concern-deactivation.js";
import { MemoryWriteService, recordMemoryMutationFailure } from "./memory-write-repository.js";
import { reflectionConcernContext } from "../../application/reflection-concern-context.js";
import { selectReactivationAnchors, type ReactivationCandidate } from "../../application/memory-reconciliation.js";
import type { MemoryUpdateSink } from "../../application/memory-update.js";
import { userMainSubjectId } from "../../application/canonical-subject.js";
import { buildConcernFocusContext, concernFocusSubjectForUpdate } from "../../application/concern-create.js";
import { ConcernLifecycleService } from "../../application/concern-lifecycle.js";
import { toEmotionEpisodeView } from "../../domain/emotion.js";
import { PostgresEmotionEpisodeRepository } from "./postgres-emotion-episode.js";
import { ConcernReflectorOutputSchema, MemoryReconciliationOutputSchema, MemoryReflectorOutputSchema, ReflectionInputSchema, ReflectionMemoryBatchSchema, ReflectionPlanSchema, RelationshipReflectorOutputSchema, PersonBasicReflectorOutputSchema, SelfReflectorOutputSchema, type PersonBasicExtractionUnit, type ReflectionInput, type ReflectionMemoryBatch, type ReflectionTarget, type ReflectorResult, type TargetedReflectionRepository } from "../../application/reflection.js";
import { SelfChangeReflectorOutputSchema, selfChangeText, type SelfChangeSchema, type SelfChangeSearchResult } from "../../application/self-change.js";
import { buildAgentSubstrate, defaultStaticSubstrateProfile, substrateView, type StaticSubstrateProfile, type SubstrateCapabilities } from "../../application/substrate.js";
import { AgentStateSchema, DomainError, EpisodicMemorySchema, PersistedSelfSchema, ToolExecutionRecordSchema, type Concern, type ConcernChangeSchema, type ToolExecutionRecord } from "../../domain/contracts.js";
import type { RuntimeDatabase } from "./runtime-database.js";
import { agentRuns, agents, agentStates, concernActivities, concerns as concernRecords, eventExperiences, events, memories, memorySubjects, personBasicKnowledge, personModelAspects, personModels, observationGateDecisions, reflectionAttempts, reflectionMemoryBatches, reflectionResolutions, reflectionRuns, reflectionToolExecutions, selfChangeRecords, selfChanges, stateChanges } from "./schema.js";
import { ConcernRepository } from "./concern-repository.js";
import { PostgresPersonKnowingProfileService } from "./postgres-person-knowing-profile.js";
import { PostgresPersonModelRepository } from "./postgres-person-model.js";
import { PostgresPersonTopicClusterRepository } from "./postgres-person-topic-cluster.js";
import { SequenceIdGenerator } from "../system.js";
import { PostgresMemoryTopicAssignmentService } from "./postgres-memory-topic-assignment.js";
import { PostgresConcernEmbeddingLifecycle } from "./postgres-concern-embedding.js";
import { PostgresConcernDeactivationRepository } from "./postgres-concern-deactivation.js";
import { recordPersonModelAspectHistory } from "./postgres-person-model-history.js";

type ConcernChange = z.infer<typeof ConcernChangeSchema>;
type EventProjectionRow = QueryResultRow & { id: string; content: string; subjects: unknown; occurred_at: Date; vector_score: number | null };
type MemoryRow = QueryResultRow & { id: string; kind: "episodic" | "semantic" | "self-related" | "self-change" | "common-ground"; content: string; occurred_at: Date; created_at: Date; evidence_event_ids: unknown; subjects: unknown };

export type ConcernLifecycleSettings = {
  readonly staleAfterMs: number;
  readonly minReflectionSessions: number;
};

const defaultConcernLifecycleSettings: ConcernLifecycleSettings = { staleAfterMs: 2_592_000_000, minReflectionSessions: 2 };
const formationResolverVersion = "formation-hybrid-v1";
const formationMinimumScore = 0.16;

function formationTerms(value: string): readonly string[] {
  return [...new Set(value.toLocaleLowerCase("ja-JP").split(/[\s、。,.!?！？「」()（）]+/u).map((term) => term.trim()).filter((term) => term.length >= 2))];
}

function scoreKeyword(queryTerms: readonly string[], content: string): number {
  if (queryTerms.length === 0) return 0;
  const haystack = content.toLocaleLowerCase("ja-JP");
  return queryTerms.filter((term) => haystack.includes(term)).length / queryTerms.length;
}

function failureReason(error: unknown): string {
  if (!(error instanceof Error)) return "Reflection failed";
  const cause = error.cause;
  if (typeof cause !== "object" || cause === null || !("validationIssues" in cause) || !Array.isArray(cause.validationIssues)) return error.message;
  const issues = cause.validationIssues.slice(0, 8).flatMap((value) => {
    if (typeof value !== "object" || value === null) return [];
    const issue = value as { path?: unknown; message?: unknown; code?: unknown };
    return [{ ...(Array.isArray(issue.path) ? { path: issue.path.map(String) } : {}), ...(typeof issue.message === "string" ? { message: issue.message } : {}), ...(typeof issue.code === "string" ? { code: issue.code } : {}) }];
  });
  return issues.length === 0 ? error.message : `${error.message}: ${JSON.stringify(issues)}`;
}

function toolExecutionsFromFailure(error: unknown): readonly ToolExecutionRecord[] {
  if (!(error instanceof Error) || typeof error.cause !== "object" || error.cause === null || !("toolExecutions" in error.cause)) return [];
  if (!Array.isArray(error.cause.toolExecutions)) return [];
  return error.cause.toolExecutions.flatMap((record) => {
    const parsed = ToolExecutionRecordSchema.safeParse(record);
    return parsed.success ? [parsed.data] : [];
  });
}

const concernLifecycle = new ConcernLifecycleService();


export class PostgresReflectionRepository implements TargetedReflectionRepository {
  constructor(private readonly database: RuntimeDatabase, private readonly ids: IdGenerator, private readonly now: () => Date, private readonly memoryUpdateSink?: MemoryUpdateSink, private readonly memoryEmbedding?: MemoryEmbeddingPreparer, private readonly concernLifecycle: ConcernLifecycleSettings = defaultConcernLifecycleSettings, private readonly concernLifecycleRuntime?: ConcernLifecycle, private readonly substrateTools: readonly string[] = [], private readonly substrateProfile: StaticSubstrateProfile = defaultStaticSubstrateProfile, private readonly substrateCapabilities?: SubstrateCapabilities, private readonly retrievalService?: RetrievalService) {}

  /** PostgreSQL-native access is limited to complex ranking/RAG queries. */
  private get pool(): Pool { return this.database.native; }

  async #state(agentId: string) {
    const row = await this.database.db.select({ version: agentStates.version })
      .from(agents).innerJoin(agentStates, eq(agentStates.agentId, agents.id)).where(and(eq(agents.id, agentId), eq(agents.active, true))).limit(1).then((rows) => rows[0]);
    return row === undefined ? undefined : { ...row, self: await this.#self(agentId), relationshipTargets: await this.#relationshipTargets(agentId), concerns: await new ConcernRepository(this.database.db).list(agentId) };
  }
  async #relationshipTargets(agentId: string) {
    const models = await this.database.db.select({ id: personModels.id, subjectId: personModels.subjectId }).from(personModels).where(and(eq(personModels.observerAgentId, agentId), ne(personModels.subjectId, agentId)));
    const targets = [];
    for (const model of models) {
      const aspects = await this.database.db.select({ aspect: personModelAspects.aspect, summary: personModelAspects.summary }).from(personModelAspects).where(eq(personModelAspects.personModelId, model.id));
      const values = Object.fromEntries(aspects.map(({ aspect, summary }) => [aspect, { summary }]));
      targets.push({ subjectId: model.subjectId, aspects: values });
    }
    return targets;
  }
  async #self(agentId: string) {
    const model = (await this.database.db.select({ id: personModels.id }).from(personModels).where(and(eq(personModels.observerAgentId, agentId), eq(personModels.subjectId, agentId))).limit(1))[0];
    const aspects = model === undefined ? [] : await this.database.db.select({ aspect: personModelAspects.aspect, summary: personModelAspects.summary }).from(personModelAspects).where(eq(personModelAspects.personModelId, model.id));
    return PersistedSelfSchema.parse(Object.fromEntries(aspects.map(({ aspect, summary }) => [aspect, summary])));
  }

  async #memories(agentId: string) {
    const rows = await this.database.db.select().from(memories).where(and(eq(memories.agentId, agentId), ne(memories.kind, "self-change"))).orderBy(desc(memories.occurredAt), desc(memories.id)).limit(32);
    const ids = rows.map(({ id }) => id);
    const subjects = ids.length === 0 ? [] : await this.database.db.select().from(memorySubjects).where(inArray(memorySubjects.memoryId, ids)).orderBy(memorySubjects.subjectId);
    const byMemory = new Map<string, string[]>();
    for (const subject of subjects) byMemory.set(subject.memoryId, [...(byMemory.get(subject.memoryId) ?? []), subject.subjectId]);
    return rows.map((memory) => EpisodicMemorySchema.parse({ id: memory.id, summary: memory.content, subjects: byMemory.get(memory.id) ?? [], occurredAt: memory.occurredAt.toISOString(), createdAt: memory.createdAt.toISOString(), kind: memory.kind, evidenceEventIds: Array.isArray(memory.evidenceEventIds) ? memory.evidenceEventIds : [] }));
  }

  async #recentSelfChange(agentId: string): Promise<z.infer<typeof SelfChangeSchema> | undefined> {
    return (await this.database.db.select({ changed: selfChanges.changed, preserved: selfChanges.preserved, reason: selfChanges.reason, uncertainty: selfChanges.uncertainty }).from(selfChanges).where(eq(selfChanges.agentId, agentId)).orderBy(desc(selfChanges.occurredAt), desc(selfChanges.id)).limit(1))[0];
  }

  async load(reflectionId: string, agentId: string): Promise<ReflectionInput | undefined> {
    const personReview = reflectionId.startsWith("person-review:");
    const existing = await this.database.db.select({ id: reflectionRuns.id, input: reflectionRuns.input }).from(reflectionRuns).where(and(eq(reflectionRuns.id, reflectionId), eq(reflectionRuns.agentId, agentId))).limit(1);
    if (existing[0] !== undefined) return ReflectionInputSchema.parse(existing[0].input);
    const retries = await this.database.db.select({ id: reflectionRuns.id, input: reflectionRuns.input }).from(reflectionRuns).where(and(
      eq(reflectionRuns.agentId, agentId), eq(reflectionRuns.status, "pending"), eq(reflectionRuns.failureReason, "Reflection has retryable target failures"),
      personReview ? like(reflectionRuns.id, "person-review:%") : notLike(reflectionRuns.id, "person-review:%")
    )).orderBy(asc(reflectionRuns.updatedAt), asc(reflectionRuns.id));
    for (const retry of retries) return ReflectionInputSchema.parse(retry.input);
    const row = await this.#state(agentId); if (row === undefined) return undefined;
    const last = await this.database.db.select({ completedAt: reflectionRuns.completedAt, input: reflectionRuns.input }).from(reflectionRuns).where(and(
      eq(reflectionRuns.agentId, agentId), eq(reflectionRuns.status, "completed"),
      personReview ? undefined : notLike(reflectionRuns.id, "person-review:%")
    )).orderBy(desc(reflectionRuns.completedAt), desc(reflectionRuns.id)).limit(1);
    const previousInput = last[0]?.input as { eventWindowEnd?: unknown } | undefined;
    const since = typeof previousInput?.eventWindowEnd === "string" ? new Date(previousInput.eventWindowEnd) : last[0]?.completedAt ?? new Date(0);
    // PostgreSQL-native database clock keeps the fixed Event window aligned
    // with occurred_at values written by other workers and test fixtures.
    const window = await this.database.db.execute(sql<{ eventWindowEnd: Date | string }>`SELECT now() AS "eventWindowEnd"`);
    const windowValue = window.rows[0]?.eventWindowEnd;
    if (!(windowValue instanceof Date) && typeof windowValue !== "string") throw new DomainError("EXTERNAL", "Could not determine Reflection Event window");
    const eventWindowEnd = windowValue instanceof Date ? windowValue : new Date(windowValue);
    const [eventRows, memoryRows] = await Promise.all([
      this.database.db.select({ id: events.id, occurredAt: events.occurredAt, summary: eventExperiences.summary, subjects: eventExperiences.subjects }).from(events).innerJoin(eventExperiences, eq(eventExperiences.eventId, events.id)).where(and(eq(events.agentId, agentId), eq(events.status, "completed"), gt(events.occurredAt, since), lte(events.occurredAt, eventWindowEnd))).orderBy(asc(events.occurredAt), asc(events.id)),
      this.#memories(agentId)
    ]);
    if (eventRows.length === 0 && !personReview) return undefined;
    const changeRows = await this.database.db.select({ id: stateChanges.id, target: stateChanges.target, operation: stateChanges.operation }).from(stateChanges)
      .innerJoin(agentRuns, eq(agentRuns.id, stateChanges.runId))
      .where(and(eq(agentRuns.agentId, agentId), inArray(agentRuns.eventId, eventRows.map(({ id }) => id)))).limit(200);
    const reflectionState = AgentStateSchema.parse({ concerns: row.concerns });
    const recentSelfChange = await this.#recentSelfChange(agentId);
    const emotionEpisodes = (await new PostgresEmotionEpisodeRepository({ db: this.database.db }).listAll(agentId, ["active", "residual"])).filter(({ status }) => status === "active" || status === "residual").slice(0, 12).map(toEmotionEpisodeView);
    const input = ReflectionInputSchema.parse({
      reflectionId, agentId, eventWindowEnd: eventWindowEnd.toISOString(), expectedVersion: row.version,
      ...(personReview ? { reviewScope: "person-review" as const } : {}),
      self: row.self,
      state: reflectionState,
      relationshipTargets: row.relationshipTargets,
      events: eventRows.map((event) => ({ id: event.id, occurredAt: event.occurredAt.toISOString(), summary: event.summary, subjects: Array.isArray(event.subjects) ? event.subjects.filter((subject): subject is string => typeof subject === "string") : [] })), memories: memoryRows, stateChanges: changeRows,
      ...(recentSelfChange === undefined ? {} : { recentSelfChange }),
      ...(emotionEpisodes.length === 0 ? {} : { emotionEpisodes }),
      substrate: substrateView(buildAgentSubstrate(this.substrateProfile, this.substrateTools, this.substrateCapabilities))
    });
    await this.database.db.insert(reflectionRuns).values({ id: reflectionId, agentId, inputStateVersion: input.expectedVersion, status: "pending", input }).onConflictDoNothing({ target: reflectionRuns.id });
    const stored = await this.database.db.select({ input: reflectionRuns.input }).from(reflectionRuns).where(and(eq(reflectionRuns.id, reflectionId), eq(reflectionRuns.agentId, agentId))).limit(1);
    return stored[0] === undefined ? undefined : ReflectionInputSchema.parse(stored[0].input);
  }

  /**
   * A Session is deliberately refreshed after each committed target.  This is
   * not a new selection window: its Event window stays fixed, while later
   * Reflectors can ground their changes in the Memory/State just committed by
   * an earlier target in the same Session.
   */
  async refresh(input: ReflectionInput): Promise<ReflectionInput> {
    const [state, memoryRows, stored, recentSelfChange] = await Promise.all([
      this.#state(input.agentId),
      this.#memories(input.agentId),
      this.database.db.select({ input: reflectionRuns.input }).from(reflectionRuns).where(eq(reflectionRuns.id, input.reflectionId)).limit(1),
      this.#recentSelfChange(input.agentId)
    ]);
    if (state === undefined) throw new DomainError("NOT_FOUND", "Agent State was not found");
    const self = state.self;
    const original = stored[0] === undefined ? undefined : ReflectionInputSchema.safeParse(stored[0].input).data;
    const selfChanged = original !== undefined && JSON.stringify(original.self) !== JSON.stringify(self);
    const concernsChanged = original !== undefined && JSON.stringify(original.state.concerns) !== JSON.stringify(state.concerns);
    const stateChanges = [...(original?.stateChanges ?? input.stateChanges ?? [])];
    if (selfChanged && !stateChanges.some(({ target }) => target === "self")) stateChanges.push({ target: "self", operation: "set" });
    if (concernsChanged && !stateChanges.some(({ target }) => target === "concerns")) stateChanges.push({ target: "concerns", operation: "upsert" });
    return ReflectionInputSchema.parse({
      reflectionId: input.reflectionId,
      agentId: input.agentId,
      ...(input.eventWindowEnd === undefined ? {} : { eventWindowEnd: input.eventWindowEnd }),
      expectedVersion: state.version,
      self,
      state: AgentStateSchema.parse({ concerns: state.concerns }),
      relationshipTargets: state.relationshipTargets,
      events: input.events,
      ...(stateChanges.length === 0 ? {} : { stateChanges }),
      ...(recentSelfChange === undefined ? {} : { recentSelfChange }),
      ...(input.substrate === undefined ? {} : { substrate: input.substrate }),
      ...(input.reconciliationAnchors === undefined ? {} : { reconciliationAnchors: input.reconciliationAnchors }),
      ...(input.targetSnapshots === undefined ? {} : { targetSnapshots: input.targetSnapshots }),
      ...(input.emotionEpisodes === undefined ? {} : { emotionEpisodes: input.emotionEpisodes }),
      memories: memoryRows
    });
  }

  async reconciliationInput(input: ReflectionInput): Promise<ReflectionInput> {
    if (input.reconciliationAnchors !== undefined) {
      const completed = await this.database.db.select({ anchorMemoryId: reflectionResolutions.anchorMemoryId }).from(reflectionResolutions).where(and(eq(reflectionResolutions.reflectionId, input.reflectionId), eq(reflectionResolutions.target, "reconciliation"), isNotNull(reflectionResolutions.anchorMemoryId), inArray(reflectionResolutions.outcome, ["committed", "no-op"])));
      const completedIds = new Set(completed.flatMap(({ anchorMemoryId }) => anchorMemoryId === null ? [] : [anchorMemoryId]));
      return ReflectionInputSchema.parse({ ...input, memories: input.reconciliationAnchors.filter(({ id }) => !completedIds.has(id)) });
    }
    // One newest eligible Memory per reason keeps the pass bounded while the
    // recorded reason makes the selection auditable in reflection_attempts.
    const rows = await this.pool.query<MemoryRow & { reason: ReactivationCandidate["reason"] }>(`WITH memory_pool AS (
      SELECT * FROM memories m WHERE m.agent_id=$1
        -- Reconciliation may only revise non-episodic Memory from known
        -- later experience.  Do not ask the Reflector to decide an update
        -- which the commit layer must reject for lack of temporal evidence.
        AND m.kind <> 'episodic'
        AND EXISTS (
          SELECT 1 FROM events e
          WHERE e.agent_id=m.agent_id AND e.status='completed'
            AND e.occurred_at>m.occurred_at
            AND e.occurred_at<=COALESCE($3::timestamptz,now())
        )
        -- Formation has just evaluated these Memories from this Session's
        -- fixed Event window.  They cannot yet have later evidence, so they
        -- are not eligible for immediate Reconciliation.
        AND NOT EXISTS (
          SELECT 1 FROM memory_mutations formed
          WHERE formed.agent_id=m.agent_id AND formed.memory_id=m.id
            AND formed.source_event_id LIKE $2
        )
        -- A completed/no-op anchor is durable session progress.  A retry
        -- resumes only anchors that have not yet reached a resolution.
        AND NOT EXISTS (
          SELECT 1 FROM reflection_resolutions resolution
          WHERE resolution.reflection_id=$4 AND resolution.anchor_memory_id=m.id
            AND resolution.target='reconciliation'
            AND resolution.outcome IN ('committed','no-op')
        )
      ORDER BY updated_at DESC,id DESC LIMIT 64
    ), candidates AS (
      SELECT m.*, 'formation'::text AS reason FROM memory_pool m JOIN memory_mutations mm ON mm.memory_id=m.id
        WHERE m.agent_id=$1 AND mm.agent_id=$1 AND mm.operation='create' AND mm.created_at >= now()-interval '30 days'
      UNION ALL
      SELECT m.*, 'concern'::text AS reason FROM memory_pool m JOIN concern_activities ca ON m.id=ANY(ARRAY(SELECT jsonb_array_elements_text(ca.evidence_memory_ids)))
        JOIN concerns c ON c.id=ca.concern_id WHERE m.agent_id=$1 AND c.agent_id=$1
      UNION ALL
      SELECT m.*, 'unreviewed'::text AS reason FROM memory_pool m WHERE NOT EXISTS (SELECT 1 FROM memory_mutations mm WHERE mm.memory_id=m.id AND mm.source_event_id LIKE 'reflection:%:reconciliation%')
      UNION ALL
      SELECT m.*, 'distant'::text AS reason FROM memory_pool m
    ), ranked AS (SELECT candidates.*, row_number() OVER (PARTITION BY reason ORDER BY CASE WHEN reason='distant' THEN occurred_at END ASC NULLS LAST, CASE WHEN reason<>'distant' THEN occurred_at END DESC NULLS LAST,id) AS row_number FROM candidates)
      SELECT r.id,r.kind,r.content,r.occurred_at,r.created_at,r.evidence_event_ids,
        COALESCE(jsonb_agg(ms.subject_id ORDER BY ms.subject_id) FILTER (WHERE ms.subject_id IS NOT NULL),'[]'::jsonb) AS subjects,r.reason
      FROM ranked r LEFT JOIN memory_subjects ms ON ms.memory_id=r.id WHERE r.row_number=1
      GROUP BY r.id,r.kind,r.content,r.occurred_at,r.created_at,r.evidence_event_ids,r.reason`, [input.agentId, `${input.reflectionId}:memory:%`, input.eventWindowEnd ?? null, input.reflectionId]);
    const candidates = rows.rows.map((row) => ({ memoryId: row.id, reason: row.reason, occurredAt: row.occurred_at.toISOString() }));
    const chosen = new Set(selectReactivationAnchors(candidates).map(({ memoryId }) => memoryId));
    const byId = new Map(rows.rows.map((row) => [row.id, row]));
    const memories = [...chosen].flatMap((id) => {
      const memory = byId.get(id); if (memory === undefined) return [];
      return [EpisodicMemorySchema.parse({ id: memory.id, summary: memory.content, subjects: memory.subjects, occurredAt: memory.occurred_at.toISOString(), createdAt: memory.created_at.toISOString(), kind: memory.kind, evidenceEventIds: Array.isArray(memory.evidence_event_ids) ? memory.evidence_event_ids : [] })];
    });
    const session = ReflectionInputSchema.parse({ ...input, reconciliationAnchors: memories });
    const run = await this.database.db.select({ input: reflectionRuns.input }).from(reflectionRuns).where(eq(reflectionRuns.id, input.reflectionId)).limit(1);
    const storedInput = typeof run[0]?.input === "object" && run[0].input !== null && !Array.isArray(run[0].input) ? run[0].input : {};
    await this.database.db.update(reflectionRuns).set({ input: { ...storedInput, reconciliationAnchors: memories }, updatedAt: this.now() }).where(eq(reflectionRuns.id, input.reflectionId));
    return ReflectionInputSchema.parse({ ...session, memories });
  }

  async #replaceToolExecutions(input: ReflectionInput, target: ReflectionTarget, executions: readonly ToolExecutionRecord[], batchIndex?: number, anchorMemoryId?: string): Promise<void> {
    const nullableEqual = (column: typeof reflectionToolExecutions.batchIndex | typeof reflectionToolExecutions.anchorMemoryId, value: number | string | undefined) => value === undefined ? sql`${column} IS NULL` : eq(column, value as never);
    await this.database.db.delete(reflectionToolExecutions).where(and(eq(reflectionToolExecutions.reflectionId, input.reflectionId), eq(reflectionToolExecutions.target, target), nullableEqual(reflectionToolExecutions.batchIndex, batchIndex), nullableEqual(reflectionToolExecutions.anchorMemoryId, anchorMemoryId)));
    for (const [executionIndex, execution] of executions.entries()) {
      await this.database.db.insert(reflectionToolExecutions).values({ id: `${input.reflectionId}:${target}:${batchIndex === undefined ? "target" : String(batchIndex)}:${anchorMemoryId ?? "none"}:${String(executionIndex)}`, reflectionId: input.reflectionId, target, batchIndex: batchIndex ?? null, anchorMemoryId: anchorMemoryId ?? null, executionIndex, toolCallId: execution.callId, tool: execution.name, input: execution.input, result: execution.ok ? execution.result : null, error: execution.ok ? null : execution.error, startedAt: new Date(execution.startedAt), finishedAt: new Date(execution.finishedAt) });
    }
  }

  async beginTarget(input: ReflectionInput, target: ReflectionTarget): Promise<"pending" | "completed"> {
    const existing = await this.database.db.select({ status: reflectionAttempts.status }).from(reflectionAttempts).where(and(eq(reflectionAttempts.reflectionId, input.reflectionId), eq(reflectionAttempts.target, target))).limit(1);
    if (existing[0]?.status === "completed") return "completed";
    const snapshot = { self: input.self, state: input.state, events: input.events, memories: input.memories };
    const run = await this.database.db.select({ input: reflectionRuns.input }).from(reflectionRuns).where(eq(reflectionRuns.id, input.reflectionId)).limit(1);
    const storedInput = (run[0]?.input ?? {}) as Record<string, unknown>;
    await this.database.db.update(reflectionRuns).set({ input: { ...storedInput, targetSnapshots: { ...((storedInput.targetSnapshots as Record<string, unknown> | undefined) ?? {}), [target]: snapshot } }, updatedAt: this.now() }).where(eq(reflectionRuns.id, input.reflectionId));
    const at = this.now();
    await this.database.db.insert(reflectionAttempts).values({ id: `${input.reflectionId}:${target}`, reflectionId: input.reflectionId, target, status: "pending", input: this.#targetInput(input, target), startedAt: at }).onConflictDoUpdate({ target: [reflectionAttempts.reflectionId, reflectionAttempts.target], set: { status: "pending", failureReason: null, startedAt: at, updatedAt: at } });
    return "pending";
  }

  async personBasicUnits(input: ReflectionInput): Promise<readonly PersonBasicExtractionUnit[]> {
    const subjects = [...new Set([...(input.relationshipTargets ?? []).map(({ subjectId }) => subjectId), ...input.memories.flatMap(({ subjects: ids }) => ids)])]
      .slice(0, 3);
    if (subjects.length === 0) return [];
    const latestRows = await this.database.db.select({ subjectId: memorySubjects.subjectId, latestOccurredAt: sql<Date | string | null>`max(${memories.occurredAt})` })
      .from(memorySubjects).innerJoin(memories, eq(memories.id, memorySubjects.memoryId))
      .where(and(eq(memories.agentId, input.agentId), ne(memories.kind, "self-change"), inArray(memorySubjects.subjectId, subjects)))
      .groupBy(memorySubjects.subjectId);
    const latestMemoryAtBySubject = new Map<string, number>();
    for (const row of latestRows) {
      const value = row.latestOccurredAt;
      const occurredAt = value instanceof Date ? value.getTime() : value === null ? Number.NaN : Date.parse(value);
      if (!Number.isNaN(occurredAt)) latestMemoryAtBySubject.set(row.subjectId, occurredAt);
    }
    const existingRows = await this.database.db.select({ subjectId: personBasicKnowledge.subjectId, field: personBasicKnowledge.field, status: personBasicKnowledge.status, value: personBasicKnowledge.value, lastConfirmedAt: personBasicKnowledge.lastConfirmedAt }).from(personBasicKnowledge).where(and(eq(personBasicKnowledge.agentId, input.agentId), inArray(personBasicKnowledge.subjectId, subjects)));
    const staleAfterDays: Readonly<Record<string, number>> = { callName: 3650, pronouns: 3650, language: 3650, timezone: 365, location: 365, occupation: 180, affiliation: 365, workStudyStatus: 180, livingSituation: 365, age: 3650 };
    const queryFor: Readonly<Record<string, string>> = { callName: "名前 呼び名 呼ばれ方", pronouns: "呼称 代名詞 呼ばれ方", language: "言語 話す言葉", timezone: "時間帯 タイムゾーン 生活時間", location: "住まい 居住地 住んでいる場所", occupation: "仕事 役職 職業 役割", affiliation: "所属 会社 学校 家族", workStudyStatus: "仕事 学業 働いている 学生", livingSituation: "暮らし 同居 一人暮らし", age: "年齢 誕生日" };
    const fieldPriority = ["callName", "occupation", "location", "affiliation", "language", "timezone", "workStudyStatus", "pronouns", "livingSituation", "age"] as const;
    const retrieve = async (subjectId: string, field: typeof fieldPriority[number], occurredAfter?: string): Promise<PersonBasicExtractionUnit["memories"]> => {
      if (this.retrievalService === undefined) {
        return input.memories.filter(({ subjects: ids }) => ids.length === 1 && ids[0] === subjectId)
          .filter(({ occurredAt }) => occurredAfter === undefined || Date.parse(occurredAt) >= Date.parse(occurredAfter))
          .slice(0, 5);
      }
      try {
        const items = await this.retrievalService.retrieve({ agentId: input.agentId, query: queryFor[field] ?? field, scope: "all", subjectIds: [subjectId], subjectFilter: true, exactSubject: true, limit: 6, ...(occurredAfter === undefined ? {} : { occurredAfter }) });
        return items.map((item) => ({ id: item.id, summary: item.content, subjects: [subjectId], occurredAt: item.occurredAt, createdAt: item.occurredAt, kind: item.kind as "episodic" | "semantic" | "self-related" | "self-change" | "common-ground", evidenceEventIds: [] }));
      } catch {
        return [];
      }
    };
    const units: PersonBasicExtractionUnit[] = [];
    for (const subjectId of subjects) {
      const latestMemoryAt = latestMemoryAtBySubject.get(subjectId);
      for (const field of fieldPriority) {
        const existing = existingRows.find((row) => row.subjectId === subjectId && row.field === field);
        const confirmedAt = existing?.lastConfirmedAt === null || existing?.lastConfirmedAt === undefined ? undefined : existing.lastConfirmedAt.getTime();
        const stale = confirmedAt === undefined || this.now().getTime() - confirmedAt > (staleAfterDays[field] ?? 365) * 86_400_000;
        const hasNewMemory = latestMemoryAt !== undefined && (confirmedAt === undefined || latestMemoryAt > confirmedAt);
        if (existing?.status === "known" && !stale && !hasNewMemory) continue;
        const occurredAfter = existing?.status === "known" && hasNewMemory && confirmedAt !== undefined ? new Date(confirmedAt + 1).toISOString() : undefined;
        let retrieved = await retrieve(subjectId, field, occurredAfter);
        if (occurredAfter !== undefined && confirmedAt !== undefined) retrieved = retrieved.filter(({ occurredAt }) => Date.parse(occurredAt) > confirmedAt);
        if (retrieved.length === 0 && existing?.status === "known" && stale && occurredAfter !== undefined) retrieved = await retrieve(subjectId, field);
        if (retrieved.length === 0) continue;
        units.push({ subjectId, subjectKind: subjectId === userMainSubjectId ? "user" : "peer", field, ...(existing?.value === null || existing?.value === undefined ? {} : { currentValue: existing.value }), ...(existing?.lastConfirmedAt === null || existing?.lastConfirmedAt === undefined ? {} : { lastConfirmedAt: existing.lastConfirmedAt.toISOString() }), memories: retrieved });
      }
    }
    return units;
  }

  async memoryBatches(input: ReflectionInput): Promise<readonly ReflectionMemoryBatch[]> {
    const batches = Array.from({ length: Math.ceil(input.events.length / 16) }, (_, batchIndex) => ReflectionMemoryBatchSchema.parse({ batchIndex, events: input.events.slice(batchIndex * 16, (batchIndex + 1) * 16) }));
    for (const batch of batches) await this.database.db.insert(reflectionMemoryBatches).values({ id: `${input.reflectionId}:memory:${String(batch.batchIndex)}`, reflectionId: input.reflectionId, batchIndex: batch.batchIndex, status: "pending", input: { batchIndex: batch.batchIndex, eventIds: batch.events.map(({ id }) => id) } }).onConflictDoNothing({ target: [reflectionMemoryBatches.reflectionId, reflectionMemoryBatches.batchIndex] });
    return batches;
  }

  async beginMemoryBatch(input: ReflectionInput, batch: ReflectionMemoryBatch): Promise<"pending" | "completed"> {
    const existing = await this.database.db.select({ status: reflectionMemoryBatches.status }).from(reflectionMemoryBatches).where(and(eq(reflectionMemoryBatches.reflectionId, input.reflectionId), eq(reflectionMemoryBatches.batchIndex, batch.batchIndex))).limit(1);
    if (existing[0]?.status === "completed") return "completed";
    const at = this.now(); await this.database.db.update(reflectionMemoryBatches).set({ status: "pending", failureReason: null, startedAt: at, updatedAt: at }).where(and(eq(reflectionMemoryBatches.reflectionId, input.reflectionId), eq(reflectionMemoryBatches.batchIndex, batch.batchIndex)));
    return "pending";
  }

  async commitMemoryBatch(input: ReflectionInput, batch: ReflectionMemoryBatch, result: ReflectorResult): Promise<void> {
    await this.#commitMemoryTarget({ ...input, events: batch.events }, MemoryReflectorOutputSchema.parse(result.output), `${input.reflectionId}:memory:${String(batch.batchIndex)}`);
    await this.#replaceToolExecutions(input, "memory", result.toolExecutions, batch.batchIndex);
    const at = this.now(); await this.database.db.update(reflectionMemoryBatches).set({ status: "completed", output: result.output, toolExecutions: null, failureReason: null, completedAt: at, updatedAt: at }).where(and(eq(reflectionMemoryBatches.reflectionId, input.reflectionId), eq(reflectionMemoryBatches.batchIndex, batch.batchIndex)));
  }

  async failMemoryBatch(input: ReflectionInput, batch: ReflectionMemoryBatch, error: unknown): Promise<void> {
    await this.#replaceToolExecutions(input, "memory", toolExecutionsFromFailure(error), batch.batchIndex);
    await this.database.db.update(reflectionMemoryBatches).set({ status: "failed", toolExecutions: null, failureReason: failureReason(error), updatedAt: this.now() }).where(and(eq(reflectionMemoryBatches.reflectionId, input.reflectionId), eq(reflectionMemoryBatches.batchIndex, batch.batchIndex)));
  }

  async completeMemoryTarget(input: ReflectionInput): Promise<void> {
    const batches = await this.database.db.select({ batchIndex: reflectionMemoryBatches.batchIndex, status: reflectionMemoryBatches.status, output: reflectionMemoryBatches.output }).from(reflectionMemoryBatches).where(eq(reflectionMemoryBatches.reflectionId, input.reflectionId)).orderBy(reflectionMemoryBatches.batchIndex);
    if (batches.length === 0 || batches.some(({ status }) => status !== "completed")) throw new DomainError("CONFLICT", "Reflection Memory batches are not all completed");
    const at = this.now(); await this.database.db.update(reflectionAttempts).set({ status: "completed", output: { batches: batches.map(({ batchIndex, output }) => ({ batchIndex, output })) }, toolExecutions: null, failureReason: null, completedAt: at, updatedAt: at }).where(and(eq(reflectionAttempts.reflectionId, input.reflectionId), eq(reflectionAttempts.target, "memory")));
  }

  async searchSelfChanges(agentId: string, query: string, limit = 5): Promise<readonly SelfChangeSearchResult[]> {
    const bounded = Math.max(1, Math.min(limit, 20));
    const embedding = this.memoryEmbedding === undefined ? undefined : await this.memoryEmbedding.prepareMemory(query);
    if (embedding?.status === "ready" && embedding.vector !== undefined) {
      const vector = `[${embedding.vector.join(",")}]`;
      const rows = await this.pool.query<{ id: string; changed: string; preserved: string; reason: string; uncertainty: string; occurred_at: Date }>("SELECT id,changed,preserved,reason,uncertainty,occurred_at FROM app.self_changes WHERE agent_id=$1 ORDER BY embedding <=> $2::vector NULLS LAST LIMIT $3", [agentId, vector, bounded]);
      return rows.rows.map((row) => ({ id: row.id, changed: row.changed, preserved: row.preserved, reason: row.reason, uncertainty: row.uncertainty, occurredAt: row.occurred_at.toISOString() }));
    }
    const rows = await this.pool.query<{ id: string; changed: string; preserved: string; reason: string; uncertainty: string; occurred_at: Date }>("SELECT id,changed,preserved,reason,uncertainty,occurred_at FROM app.self_changes WHERE agent_id=$1 AND (changed ILIKE $2 OR preserved ILIKE $2 OR reason ILIKE $2 OR uncertainty ILIKE $2) ORDER BY occurred_at DESC LIMIT $3", [agentId, `%${query}%`, bounded]);
    return rows.rows.map((row) => ({ id: row.id, changed: row.changed, preserved: row.preserved, reason: row.reason, uncertainty: row.uncertainty, occurredAt: row.occurred_at.toISOString() }));
  }

  async commitTarget(input: ReflectionInput, target: ReflectionTarget, result: ReflectorResult): Promise<void> {
    if (target === "memory") await this.#commitMemoryTarget(input, MemoryReflectorOutputSchema.parse(result.output));
    if (target === "reconciliation") await this.#commitReconciliationTarget(input, MemoryReconciliationOutputSchema.parse(result.output));
    if (target === "concern") await this.#commitConcernTarget(input, ConcernReflectorOutputSchema.parse(result.output));
    if (target === "relationship") await this.#commitRelationshipTarget(input, RelationshipReflectorOutputSchema.parse(result.output));
    if (target === "person-basic") await this.#commitPersonBasicTarget(input, PersonBasicReflectorOutputSchema.parse(result.output));
    if (target === "self") await this.#commitSelfTarget(input, SelfReflectorOutputSchema.parse(result.output));
    if (target === "self-change") await this.#commitSelfChangeTarget(input, SelfChangeReflectorOutputSchema.parse(result.output));
    const anchorMemoryId = target === "reconciliation" ? input.memories[0]?.id : undefined;
    await this.#replaceToolExecutions(input, target, result.toolExecutions, undefined, anchorMemoryId);
    const status = target === "reconciliation" ? "pending" : "completed"; const at = this.now();
    await this.database.db.update(reflectionAttempts).set({ status, output: result.output, toolExecutions: null, failureReason: null, completedAt: status === "completed" ? at : null, updatedAt: at }).where(and(eq(reflectionAttempts.reflectionId, input.reflectionId), eq(reflectionAttempts.target, target)));
  }

  async completeTarget(input: ReflectionInput, target: ReflectionTarget): Promise<void> {
    const at = this.now(); await this.database.db.update(reflectionAttempts).set({ status: "completed", toolExecutions: null, failureReason: null, completedAt: at, updatedAt: at }).where(and(eq(reflectionAttempts.reflectionId, input.reflectionId), eq(reflectionAttempts.target, target)));
  }

  async failTarget(input: ReflectionInput, target: ReflectionTarget, error: unknown): Promise<void> {
    const anchorMemoryId = target === "reconciliation" ? input.memories[0]?.id : undefined;
    if (target !== "memory") await this.#replaceToolExecutions(input, target, toolExecutionsFromFailure(error), undefined, anchorMemoryId);
    await this.database.db.update(reflectionAttempts).set({ status: "failed", toolExecutions: null, failureReason: failureReason(error), updatedAt: this.now() }).where(and(eq(reflectionAttempts.reflectionId, input.reflectionId), eq(reflectionAttempts.target, target)));
  }

  async blockTarget(input: ReflectionInput, target: ReflectionTarget): Promise<void> {
    const at = this.now(); await this.database.db.insert(reflectionAttempts).values({ id: `${input.reflectionId}:${target}`, reflectionId: input.reflectionId, target, status: "blocked", input: this.#targetInput(input, target), completedAt: at }).onConflictDoUpdate({ target: [reflectionAttempts.reflectionId, reflectionAttempts.target], set: { status: "blocked", updatedAt: at } });
  }

  async complete(input: ReflectionInput): Promise<void> {
    const rows = await this.database.db.select({ target: reflectionAttempts.target, status: reflectionAttempts.status, failureReason: reflectionAttempts.failureReason }).from(reflectionAttempts).where(eq(reflectionAttempts.reflectionId, input.reflectionId)).orderBy(reflectionAttempts.target);
    const attempts = new Map(rows.map((row) => [row.target, row]));
    const plan = ReflectionPlanSchema.parse({
      memory: attempts.get("memory")?.status ?? "pending",
      reconciliation: attempts.get("reconciliation")?.status ?? "pending",
      concern: attempts.get("concern")?.status ?? "pending",
      relationship: attempts.get("relationship")?.status ?? "pending",
      personBasic: attempts.get("person-basic")?.status ?? "pending",
      self: attempts.get("self")?.status ?? "pending",
      selfChange: attempts.get("self-change")?.status ?? "pending",
      errors: rows.filter((row) => row.status === "failed" && row.failureReason !== null).map((row) => ({ target: row.target === "self" ? "self" : row.target === "person-basic" ? "personBasic" : row.target, message: row.failureReason ?? "Reflection target failed" }))
    });
    const retryable = rows.some((row) => row.status === "failed" || row.status === "blocked");
    try {
      if (attempts.get("concern")?.status === "completed") {
        const activity = await this.database.db.selectDistinct({ concernId: concernActivities.concernId }).from(concernActivities).innerJoin(concernRecords, eq(concernRecords.id, concernActivities.concernId)).where(and(eq(concernRecords.agentId, input.agentId), eq(concernActivities.reflectionId, input.reflectionId), ne(concernActivities.kind, "presented")));
        await this.#closeStaleAfter(input, new Set(activity.map(({ concernId }) => concernId)), this.now());
      }
    } catch (error) {
      if (!(error instanceof DomainError) || error.code !== "CONFLICT") throw error;
      const failureReason = "Reflection has retryable target failures";
      const retryPlan = ReflectionPlanSchema.parse({ ...plan, errors: [...plan.errors, { target: "concern", message: error.message }] });
      await this.database.db.update(reflectionRuns).set({ status: "pending", plan: retryPlan, failureReason, completedAt: null, updatedAt: this.now() }).where(eq(reflectionRuns.id, input.reflectionId));
      throw new DomainError("EXTERNAL", failureReason, { cause: error });
    }
    const retryFailureReason = "Reflection has retryable target failures";
    const status = retryable ? "pending" : "completed"; const at = this.now(); await this.database.db.update(reflectionRuns).set({ status, plan, failureReason: retryable ? retryFailureReason : null, completedAt: status === "completed" ? at : null, updatedAt: at }).where(eq(reflectionRuns.id, input.reflectionId));
    if (retryable) throw new DomainError("EXTERNAL", retryFailureReason);
  }

  #targetInput(input: ReflectionInput, target: ReflectionTarget): unknown {
    // Memory batch inputs are persisted in reflection_memory_batches.  Keeping
    // only their count here prevents a maintenance-attempt audit row from
    // accidentally becoming a second, unbounded model input.
    if (target === "memory") return { target, eventIds: input.events.map(({ id }) => id), batchCount: Math.ceil(input.events.length / 16) };
    if (target === "reconciliation") return { target, anchorMemoryIds: input.memories.map(({ id }) => id) };
    if (target === "concern") {
      const context = reflectionConcernContext(input);
      return { target, concernIds: input.state.concerns.map(({ id }) => id), memoryIds: input.memories.map(({ id }) => id), concernContext: context.stats };
    }
    if (target === "relationship") return { target, eventIds: input.events.slice(-32).map(({ id }) => id), memoryIds: input.memories.map(({ id }) => id), subjectIds: (input.relationshipTargets ?? []).map(({ subjectId }) => subjectId) };
    if (target === "person-basic") return { target, memoryIds: input.memories.map(({ id }) => id), subjectIds: (input.relationshipTargets ?? []).map(({ subjectId }) => subjectId) };
    if (target === "self-change") return { target, stateChanges: (input.stateChanges ?? []).map(({ target, operation }) => ({ target, operation })), ...(input.recentSelfChange === undefined ? {} : { recentSelfChange: input.recentSelfChange }) };
    return { target, memoryIds: input.memories.map(({ id }) => id) };
  }

  async #commitConcernTarget(input: ReflectionInput, output: z.infer<typeof ConcernReflectorOutputSchema>): Promise<void> {
    const currentActive = input.state.concerns.find(({ status }) => status === "active");
    const change = output.concernChange;
    const closeChange = change?.operation === "deactivate" ? change : undefined;
    const parentToClose = closeChange === undefined ? undefined : currentActive;
    const closeReason: ConcernCloseReason = closeChange === undefined ? "superseded" : closeChange.closeReason;
    const profileSubjectId = concernFocusSubjectForUpdate(input.relationshipTargets ?? []);
    const profile = change?.operation === "update" ? await new PostgresPersonKnowingProfileService(this.database, new PostgresPersonModelRepository(this.database, new SequenceIdGenerator([]), () => new Date()), new PostgresPersonTopicClusterRepository(this.database)).compute(input.agentId, profileSubjectId) : undefined;
    const updateCandidate = change?.operation === "update"
      ? await (currentActive === undefined ? Promise.reject(new Error("Active Concern was not found")) : this.concernLifecycleRuntime?.generateUpdate({
          agentId: input.agentId,
          concern: currentActive,
          intent: change.intent,
          reason: change.reason,
          memories: input.memories.map(({ summary }) => ({ content: summary })),
          ...(profile === undefined ? {} : { concernFocusContext: buildConcernFocusContext(profile.profile, profile.basicGaps) }),
          ...(input.emotionEpisodes === undefined ? {} : { emotionEpisodes: input.emotionEpisodes }),
          now: this.now().toISOString(),
          reflectionId: input.reflectionId
        }, AbortSignal.timeout(30_000)) ?? Promise.reject(new Error("Concern update generator is not configured")))
      : undefined;
    await this.database.transaction(async (client) => {
      const state = await client.select({ version: agentStates.version }).from(agentStates).where(eq(agentStates.agentId, input.agentId)).limit(1);
      const row = state[0]; if (row === undefined) throw new DomainError("NOT_FOUND", "Agent State was not found");
      const repository = new ConcernRepository(client);
      const current = await repository.list(input.agentId);
      const byFocus = new Map(current.map((concern) => [concern.focus, concern]));
      const changes: Extract<ConcernChange, { operation: "upsert" }>[] = updateCandidate !== undefined && currentActive !== undefined
        ? (() => {
            const previous = byFocus.get(currentActive.focus);
            if (previous === undefined) return [];
            return [{ operation: "upsert" as const, concern: { id: previous.id, focus: updateCandidate.focus, motiveKinds: [...updateCandidate.motiveKinds], status: "active" as const } }];
          })()
        : [];
      const reconciled = concernLifecycle.reconcile(current, changes);
      const applied = reconciled;
      const at = this.now();
      const updated = await client.update(agentStates).set({ version: sql`${agentStates.version}+1`, updatedAt: at }).where(and(eq(agentStates.agentId, input.agentId), eq(agentStates.version, row.version))).returning({ version: agentStates.version });
      if (updated.length !== 1) throw new DomainError("CONFLICT", "Reflection Concern state version conflict");
      const changed = new Set(reconciled.activities.map(({ concernId }) => concernId));
      await repository.upsert(input.agentId, applied.concerns.filter(({ id }) => changed.has(id)), at);
      // Every active Concern was presented to this successful Reflection Session.
      for (const [index, concern] of applied.concerns.filter(({ status }) => status === "active").entries()) await client.insert(concernActivities).values({ id: `reflection:${input.reflectionId}:target-concern:presented:${String(index)}:${concern.id}`, concernId: concern.id, kind: "presented", reflectionId: input.reflectionId, evidenceMemoryIds: [], occurredAt: at }).onConflictDoNothing({ target: concernActivities.id });
      const activities = [...reconciled.activities];
      for (const [index, activity] of activities.entries()) await client.insert(concernActivities).values({ id: `reflection:${input.reflectionId}:target-concern:${String(index)}:${activity.kind}:${activity.concernId}`, concernId: activity.concernId, kind: activity.kind, reflectionId: input.reflectionId, evidenceMemoryIds: [], occurredAt: at }).onConflictDoNothing({ target: concernActivities.id });
    });
    if (parentToClose !== undefined) {
      const at = this.now();
      const closed = await this.#deactivateConcern(input, parentToClose.id, closeReason, at);
      if (closed) await this.#createAfterDeactivate(input, parentToClose.id, closeReason, at);
    }
    if (this.memoryEmbedding !== undefined) await new PostgresConcernEmbeddingLifecycle(this.database, this.memoryEmbedding).backfill({ agentId: input.agentId, limit: 20 });
  }

  /**
   * Formation has a fixed Event window.  The model describes an experience in
   * natural language; this runtime resolver ranks only projections inside that
   * window using keyword and, when available, vector evidence.  It is the
   * ownership boundary which prevents model-emitted IDs from becoming writes.
   */
  async #resolveFormationEvidence(input: ReflectionInput, memory: z.infer<typeof MemoryReflectorOutputSchema>["memories"][number]): Promise<{ readonly evidenceEventIds: readonly string[]; readonly subjectIds: readonly string[]; readonly score: Readonly<Record<string, { readonly score: number; readonly keyword: number; readonly semantic: number }>> }> {
    const query = memory.content;
    const embedding = this.memoryEmbedding === undefined ? undefined : await this.memoryEmbedding.prepareMemory(query);
    const vector = embedding?.status === "ready" && embedding.vector !== undefined ? `[${embedding.vector.join(",")}]` : null;
    const projections = await this.pool.query<EventProjectionRow>(`SELECT ep.event_id AS id,x.summary || ' ' || x.facts::text AS content,
        COALESCE((SELECT jsonb_agg(es.subject_id ORDER BY es.subject_id) FROM event_subjects es WHERE es.event_id=ep.event_id),'[]'::jsonb) AS subjects,e.occurred_at,
        CASE WHEN $3::vector IS NULL OR ep.embedding IS NULL THEN NULL ELSE 1-(ep.embedding <=> $3::vector) END AS vector_score
      FROM event_projections ep JOIN event_experiences x ON x.event_id=ep.event_id JOIN events e ON e.id=ep.event_id
      WHERE e.agent_id=$1 AND ep.event_id=ANY($2::text[])
      ORDER BY e.occurred_at DESC,ep.event_id DESC`, [input.agentId, input.events.map(({ id }) => id), vector]);
    const byId = new Map(projections.rows.map((row) => [row.id, row]));
    const terms = formationTerms(query);
    const ranked = input.events.map((event) => {
      const projection = byId.get(event.id);
      const content = projection?.content ?? event.summary;
      const keyword = scoreKeyword(terms, content);
      const semantic = projection?.vector_score ?? 0;
      // A vector hit and a lexical hit are complementary: either can support
      // a candidate, while agreement raises its ranking.  Recency breaks ties
      // deterministically inside the fixed window.
      const score = semantic > 0 && keyword > 0 ? semantic * 0.55 + keyword * 0.45 : Math.max(semantic, keyword);
      return { event, projection, score, keyword, semantic };
    }).filter(({ score }) => score >= formationMinimumScore).sort((left, right) => right.score - left.score || right.event.occurredAt.localeCompare(left.event.occurredAt) || left.event.id.localeCompare(right.event.id)).slice(0, 16);
    const subjectIds = [...new Set(ranked.flatMap(({ projection }) => Array.isArray(projection?.subjects) ? projection.subjects.filter((subject): subject is string => typeof subject === "string") : []))];
    return {
      evidenceEventIds: ranked.map(({ event }) => event.id),
      subjectIds,
      score: Object.fromEntries(ranked.map(({ event, score, keyword, semantic }) => [event.id, { score, keyword, semantic }]))
    };
  }

  async #commitMemoryTarget(input: ReflectionInput, output: z.infer<typeof MemoryReflectorOutputSchema>, sourceEventId = input.reflectionId): Promise<void> {
    const candidates = await Promise.all(output.memories.map(async (memory) => ({ memory, ...(await this.#resolveFormationEvidence(input, memory)) })));
    const resolved = candidates.filter(({ evidenceEventIds }) => evidenceEventIds.length > 0);
    const rejected = candidates.filter(({ evidenceEventIds }) => evidenceEventIds.length === 0).map(({ memory }) => ({ reason: "unsupported-by-fixed-event-window", content: memory.content.slice(0, 240) }));
    const batchIndex = /^.+:memory:(\d+)$/.exec(sourceEventId)?.[1];
    await this.database.db.insert(reflectionResolutions).values({ id: this.ids.next(), reflectionId: input.reflectionId, target: "formation", batchIndex: batchIndex === undefined ? null : Number(batchIndex), resolverVersion: formationResolverVersion, querySummary: output.memories.map(({ content }) => content.slice(0, 120)).join(" / "), candidateCount: output.memories.length, selectedEventIds: [...new Set(resolved.flatMap(({ evidenceEventIds }) => evidenceEventIds))], rejected, score: resolved.map(({ memory, score }) => ({ content: memory.content.slice(0, 120), score })), temporalDecision: "fixed-window-hybrid", outcome: resolved.length === 0 ? "no-op" : "committed" });
    const intents = resolved.map(({ memory, evidenceEventIds }) => ({ content: memory.content, evidenceEventIds: [...evidenceEventIds], target: memory.target, perspective: memory.perspective }));
    if (this.memoryUpdateSink !== undefined && intents.length > 0) {
      const sinkInput = { agentId: input.agentId, eventId: `${sourceEventId}:update`, sourceKind: "reflection-formation" as const, sourceId: sourceEventId, intents, subjectsByIntent: resolved.map(({ subjectIds }) => subjectIds), formation: true };
      if (this.memoryUpdateSink.enqueueAndWait !== undefined) await this.memoryUpdateSink.enqueueAndWait(sinkInput); else await this.memoryUpdateSink.enqueue(sinkInput);
      return;
    }
    const embeddingPreparer = this.memoryEmbedding;
    const embeddings = embeddingPreparer === undefined ? [] : await Promise.all(resolved.map(({ memory }) => embeddingPreparer.prepareMemory(memory.content)));
    let failedIntent: (typeof intents)[number] | undefined;
    let failedOptions: Parameters<MemoryWriteService["apply"]>[2] | undefined;
    const writtenMemoryIds: string[] = [];
    try {
      await this.database.transaction(async (client) => {
        for (const [index, { subjectIds }] of resolved.entries()) {
          const intent = intents[index]; if (intent === undefined) throw new DomainError("VALIDATION", "Reflection Memory intent was not created");
          const options = { subjectIds, sourceKind: "reflection-formation" as const, sourceId: sourceEventId, intentIndex: index, candidates: [], ...(embeddings[index] === undefined ? {} : { embedding: embeddings[index] }) };
          failedIntent = intent; failedOptions = options;
          const result = await new MemoryWriteService(client, this.ids, this.now).apply(input.agentId, intent, options);
          if (result.memoryId !== undefined) writtenMemoryIds.push(result.memoryId);
          failedIntent = undefined; failedOptions = undefined;
        }
      });
      const assignment = new PostgresMemoryTopicAssignmentService(this.database);
      for (const memoryId of writtenMemoryIds) await assignment.reassignMemory(memoryId).catch(() => 0);
    } catch (error) {
      if (failedIntent !== undefined && failedOptions !== undefined) await recordMemoryMutationFailure(this.pool, input.agentId, failedOptions, error, this.now());
      throw error;
    }
  }

  async #commitReconciliationTarget(input: ReflectionInput, output: z.infer<typeof MemoryReconciliationOutputSchema>): Promise<void> {
    const anchor = input.memories[0];
    if (anchor === undefined || input.memories.length !== 1) throw new DomainError("VALIDATION", "Reconciliation requires exactly one Runtime-bound anchor");
    let failedChange: z.infer<typeof MemoryReconciliationOutputSchema>["changes"][number] | undefined; let failedIndex: number | undefined;
    try {
      await this.database.transaction(async (client) => {
        for (const [index, change] of output.changes.entries()) {
          failedChange = change; failedIndex = index;
          if (change.operation !== "keep" && anchor.kind === "episodic") throw new DomainError("VALIDATION", "Episodic Memory cannot be changed");
          const evidence = await client.select({ id: events.id }).from(events).leftJoin(observationGateDecisions, eq(observationGateDecisions.eventId, events.id)).where(and(eq(events.agentId, input.agentId), eq(events.status, "completed"), sql`coalesce(${observationGateDecisions.decision}, 'engage') <> 'ignore'`, gt(events.occurredAt, new Date(anchor.occurredAt)), input.eventWindowEnd === undefined ? undefined : lte(events.occurredAt, new Date(input.eventWindowEnd)))).orderBy(asc(events.occurredAt), asc(events.id)).limit(16);
          if (change.operation !== "keep" && evidence.length === 0) throw new DomainError("VALIDATION", "Memory Reconciliation can only update from known later Events");
          const retainedContent = change.operation === "split" ? change.split?.[0]?.content : change.content;
          const retainedEmbedding = retainedContent === undefined || this.memoryEmbedding === undefined ? undefined : await this.memoryEmbedding.prepareMemory(retainedContent);
          const derivedContent = change.operation === "split" ? change.split?.[1]?.content : undefined;
          const derivedEmbedding = derivedContent === undefined || this.memoryEmbedding === undefined ? undefined : await this.memoryEmbedding.prepareMemory(derivedContent);
          await new MemoryWriteService(client, this.ids, this.now).reconcile(input.agentId, { ...change, memoryId: anchor.id, evidenceEventIds: evidence.map(({ id }) => id) }, { sourceKind: "reflection-reconciliation", sourceId: input.reflectionId, intentIndex: index, ...(retainedEmbedding === undefined ? {} : { embedding: retainedEmbedding }), ...(derivedEmbedding === undefined ? {} : { splitEmbedding: derivedEmbedding }) });
          await client.insert(reflectionResolutions).values({ id: this.ids.next(), reflectionId: input.reflectionId, target: "reconciliation", anchorMemoryId: anchor.id, resolverVersion: "reconciliation-v1", querySummary: anchor.summary.slice(0, 240), candidateCount: evidence.length, selectedEventIds: evidence.map(({ id }) => id), rejected: [], score: { operation: change.operation }, temporalDecision: "later-events-only", outcome: change.operation === "keep" ? "no-op" : "committed" });
          failedChange = undefined; failedIndex = undefined;
        }
      });
      const assignment = new PostgresMemoryTopicAssignmentService(this.database);
      await assignment.reassignMemory(anchor.id).catch(() => 0);
      await assignment.assignPending(input.agentId).catch(() => 0);
    } catch (error) { if (failedChange !== undefined && failedIndex !== undefined) await recordMemoryMutationFailure(this.pool, input.agentId, { sourceKind: "reflection-reconciliation", sourceId: input.reflectionId, intentIndex: failedIndex }, error, this.now()); throw error; }
  }

  async #commitRelationshipTarget(input: ReflectionInput, output: z.infer<typeof RelationshipReflectorOutputSchema>): Promise<void> {
    if (output.personModelChanges.length === 0) return;
    const targets = input.relationshipTargets ?? [];
    if (targets.length !== 1) throw new DomainError("VALIDATION", "Relationship Reflector requires exactly one Runtime-bound target");
    const target = targets[0];
    if (target === undefined) throw new DomainError("VALIDATION", "Relationship target was not provided");
    const subjectId = target.subjectId;
    if (subjectId === input.agentId) throw new DomainError("VALIDATION", "Relationship cannot update the self person model");
    if (subjectId !== "user-main") {
      const subject = (await this.database.db.select({ id: agents.id }).from(agents).where(eq(agents.id, subjectId)).limit(1))[0];
      if (subject === undefined) throw new DomainError("VALIDATION", `Unknown subject_id: ${subjectId}`);
    }
    const at = this.now();
    await this.database.transaction(async (tx) => {
      const existing = (await tx.select({ id: personModels.id }).from(personModels).where(and(eq(personModels.observerAgentId, input.agentId), eq(personModels.subjectId, subjectId))).limit(1))[0];
      const modelId = existing?.id ?? this.ids.next();
      if (existing === undefined) await tx.insert(personModels).values({ id: modelId, observerAgentId: input.agentId, subjectId, version: 0, createdAt: at, updatedAt: at });
      for (const change of output.personModelChanges) {
        const before = (await tx.select({ summary: personModelAspects.summary }).from(personModelAspects).where(and(eq(personModelAspects.personModelId, modelId), eq(personModelAspects.aspect, change.aspect))).limit(1))[0];
        if (change.operation === "remove") {
          await tx.delete(personModelAspects).where(and(eq(personModelAspects.personModelId, modelId), eq(personModelAspects.aspect, change.aspect)));
          await recordPersonModelAspectHistory(tx, { agentId: input.agentId, personModelId: modelId, subjectId, aspect: change.aspect, operation: "remove", ...(before === undefined ? {} : { beforeSummary: before.summary }), evidenceMemoryIds: input.memories.map(({ id }) => id).slice(0, 16), evidenceEventIds: input.events.map(({ id }) => id).slice(0, 16), sourceReflectionId: input.reflectionId, sourceKind: "reflection", changedAt: at });
        } else {
          await tx.insert(personModelAspects).values({ personModelId: modelId, aspect: change.aspect, summary: change.summary, evidenceMemoryIds: input.memories.map(({ id }) => id).slice(0, 16), evidenceEventIds: input.events.map(({ id }) => id).slice(0, 16), sourceReflectionId: input.reflectionId, sourceKind: "reflection", createdAt: at, updatedAt: at })
            .onConflictDoUpdate({ target: [personModelAspects.personModelId, personModelAspects.aspect], set: { summary: change.summary, evidenceMemoryIds: input.memories.map(({ id }) => id).slice(0, 16), evidenceEventIds: input.events.map(({ id }) => id).slice(0, 16), sourceReflectionId: input.reflectionId, sourceKind: "reflection", updatedAt: at } });
          await recordPersonModelAspectHistory(tx, { agentId: input.agentId, personModelId: modelId, subjectId, aspect: change.aspect, operation: "upsert", ...(before === undefined ? {} : { beforeSummary: before.summary }), afterSummary: change.summary, evidenceMemoryIds: input.memories.map(({ id }) => id).slice(0, 16), evidenceEventIds: input.events.map(({ id }) => id).slice(0, 16), sourceReflectionId: input.reflectionId, sourceKind: "reflection", changedAt: at });
        }
      }
      await tx.update(personModels).set({ version: sql`${personModels.version}+1`, updatedAt: at }).where(eq(personModels.id, modelId));
      const current = (await tx.select({ input: reflectionRuns.input }).from(reflectionRuns).where(eq(reflectionRuns.id, input.reflectionId)).limit(1))[0]?.input;
      if (typeof current === "object" && current !== null && !Array.isArray(current)) {
        const currentInput = current as Record<string, unknown>;
        const prior = Array.isArray(currentInput.stateChanges) ? currentInput.stateChanges : [];
        await tx.update(reflectionRuns).set({ input: { ...currentInput, stateChanges: [...prior, { target: "relationships", operation: "upsert" }] }, updatedAt: at }).where(eq(reflectionRuns.id, input.reflectionId));
      }
    });
  }

  async #commitPersonBasicTarget(input: ReflectionInput, output: z.infer<typeof PersonBasicReflectorOutputSchema>): Promise<void> {
    const claim = output.claim;
    const target = input.personBasicTarget;
    if (target === undefined || claim === undefined || claim.value.trim() === "") return;
    const evidenceIds = [...new Set(input.memories.map(({ id }) => id))];
    if (evidenceIds.length === 0) return;
    const latestTime = input.memories.map(({ occurredAt }) => Date.parse(occurredAt)).filter(Number.isFinite).reduce((latest, value) => Math.max(latest, value), Number.NEGATIVE_INFINITY);
    if (!Number.isFinite(latestTime)) return;
    const existing = (await this.database.db.select({ lastConfirmedAt: personBasicKnowledge.lastConfirmedAt }).from(personBasicKnowledge).where(and(eq(personBasicKnowledge.agentId, input.agentId), eq(personBasicKnowledge.subjectId, target.subjectId), eq(personBasicKnowledge.field, target.field))).limit(1))[0];
    if (existing?.lastConfirmedAt !== null && existing?.lastConfirmedAt !== undefined && latestTime < existing.lastConfirmedAt.getTime()) return;
    const latest = new Date(latestTime);
    const at = this.now();
    await this.database.db.insert(personBasicKnowledge).values({ agentId: input.agentId, subjectId: target.subjectId, field: target.field, status: "known", value: claim.value, evidenceMemoryIds: evidenceIds, lastConfirmedAt: latest, updatedAt: at })
      .onConflictDoUpdate({ target: [personBasicKnowledge.agentId, personBasicKnowledge.subjectId, personBasicKnowledge.field], set: { status: "known", value: claim.value, evidenceMemoryIds: evidenceIds, lastConfirmedAt: latest, updatedAt: at } });
  }

  async #commitSelfChangeTarget(input: ReflectionInput, output: z.infer<typeof SelfChangeReflectorOutputSchema>): Promise<void> {
    if (output.selfChange === undefined) return;
    const change = output.selfChange;
    const at = this.now();
    const evidenceIds = input.events.map(({ id }) => id).slice(0, 16);
    const embedding = this.memoryEmbedding === undefined ? undefined : await this.memoryEmbedding.prepareMemory(selfChangeText(change));
    await this.database.transaction(async (client) => {
      const inserted = await client.insert(selfChanges).values({ id: this.ids.next(), agentId: input.agentId, reflectionId: input.reflectionId, changed: change.changed, preserved: change.preserved, reason: change.reason, uncertainty: change.uncertainty, occurredAt: at, embedding: embedding?.vector === undefined ? null : [...embedding.vector], embeddingModel: embedding?.model ?? null, embeddingDimension: embedding?.dimension ?? null, evidenceMemoryIds: input.memories.map(({ id }) => id).slice(0, 16) }).onConflictDoNothing({ target: selfChanges.reflectionId }).returning({ id: selfChanges.id });
      const selfChange = inserted[0];
      if (selfChange === undefined) return;
      const sourceIds = new Map((input.stateChanges ?? []).flatMap(({ id, target }) => id === undefined ? [] : [[target, id] as const]));
      const records: { id: string; selfChangeId: string; target: string; operation: string; evidenceIds: string[]; createdAt: Date; field?: "character" | "values" | "communicationStyle" | "boundaries"; subjectId?: string; concernId?: string; before?: unknown; after?: unknown; sourceStateChangeId?: string }[] = [];
      const originalRow = await client.select({ input: reflectionRuns.input }).from(reflectionRuns).where(eq(reflectionRuns.id, input.reflectionId)).limit(1);
      const original = originalRow[0] === undefined ? undefined : ReflectionInputSchema.safeParse(originalRow[0].input).data;
      const current = await client.select({ version: agentStates.version }).from(agentStates).where(eq(agentStates.agentId, input.agentId)).limit(1);
      const currentRow = current[0];
      const selfModel = (await client.select({ id: personModels.id }).from(personModels).where(and(eq(personModels.observerAgentId, input.agentId), eq(personModels.subjectId, input.agentId))).limit(1))[0];
      const selfAspects = selfModel === undefined ? [] : await client.select({ aspect: personModelAspects.aspect, summary: personModelAspects.summary }).from(personModelAspects).where(eq(personModelAspects.personModelId, selfModel.id));
      const currentSelf = currentRow === undefined ? undefined : PersistedSelfSchema.parse(Object.fromEntries(selfAspects.map(({ aspect, summary }) => [aspect, summary])));
      if (original !== undefined && currentSelf !== undefined && currentRow !== undefined) {
        for (const field of ["character", "values", "communicationStyle", "boundaries"] as const) {
          if (JSON.stringify(original.self[field]) === JSON.stringify(currentSelf[field])) continue;
          records.push({ id: this.ids.next(), selfChangeId: selfChange.id, target: "self", field, operation: "set", before: original.self[field], after: currentSelf[field], evidenceIds, createdAt: at });
        }
        const originalConcerns = new Map(original.state.concerns.map((concern) => [concern.id, concern]));
        const currentConcerns = new Map((await new ConcernRepository(client).list(input.agentId)).map((concern) => [concern.id, concern]));
        for (const concernId of new Set([...originalConcerns.keys(), ...currentConcerns.keys()])) {
          const before = originalConcerns.get(concernId); const after = currentConcerns.get(concernId);
          if (JSON.stringify(before) === JSON.stringify(after)) continue;
          const sourceStateChangeId = sourceIds.get("concerns");
          records.push({ id: this.ids.next(), selfChangeId: selfChange.id, target: "concerns", concernId, operation: before === undefined ? "create" : after === undefined ? "deactivate" : "upsert", ...(before === undefined ? {} : { before }), ...(after === undefined ? {} : { after }), evidenceIds, ...(sourceStateChangeId === undefined ? {} : { sourceStateChangeId }), createdAt: at });
        }
        const relationshipTargets = original.relationshipTargets ?? input.relationshipTargets ?? [];
        for (const target of relationshipTargets) {
          const relationshipModel = (await client.select({ id: personModels.id }).from(personModels).where(and(eq(personModels.observerAgentId, input.agentId), eq(personModels.subjectId, target.subjectId))).limit(1))[0];
          const currentAspects = relationshipModel === undefined ? [] : await client.select({ aspect: personModelAspects.aspect, summary: personModelAspects.summary }).from(personModelAspects).where(eq(personModelAspects.personModelId, relationshipModel.id));
          const canonicalAspects = (entries: readonly (readonly [string, { readonly summary: string }])[]) => Object.fromEntries([...entries].sort(([left], [right]) => left.localeCompare(right)).map(([aspect, value]) => [aspect, { summary: value.summary }] as const));
          const before = canonicalAspects(Object.entries(target.aspects).flatMap(([aspect, value]) => value === undefined ? [] : [[aspect, { summary: value.summary }] as const]));
          const after = canonicalAspects(currentAspects.map(({ aspect, summary }) => [aspect, { summary }] as const));
          if (JSON.stringify(before) === JSON.stringify(after)) continue;
          const sourceStateChangeId = sourceIds.get("relationships");
          records.push({ id: this.ids.next(), selfChangeId: selfChange.id, target: "relationships", subjectId: target.subjectId, operation: "upsert", before, after, evidenceIds, ...(sourceStateChangeId === undefined ? {} : { sourceStateChangeId }), createdAt: at });
        }
      }
      if (records.length > 0) await client.insert(selfChangeRecords).values(records);
    });
  }

  async #commitSelfTarget(input: ReflectionInput, output: z.infer<typeof SelfReflectorOutputSchema>): Promise<void> {
    const self = output.self;
    const at = this.now();
    await this.database.transaction(async (client) => {
      const state = await client.select({ version: agentStates.version }).from(agentStates).where(eq(agentStates.agentId, input.agentId)).limit(1);
      const row = state[0]; if (row === undefined) throw new DomainError("NOT_FOUND", "Agent State was not found");
      const updated = await client.update(agentStates).set({ version: sql`${agentStates.version}+1`, updatedAt: at }).where(and(eq(agentStates.agentId, input.agentId), eq(agentStates.version, row.version))).returning({ version: agentStates.version });
      if (updated.length !== 1) throw new DomainError("CONFLICT", "Reflection Self state version conflict");
      if (self === undefined) return;
      const existing = (await client.select({ id: personModels.id }).from(personModels).where(and(eq(personModels.observerAgentId, input.agentId), eq(personModels.subjectId, input.agentId))).limit(1))[0];
      const modelId = existing?.id ?? `self:${input.agentId}`;
      if (existing === undefined) await client.insert(personModels).values({ id: modelId, observerAgentId: input.agentId, subjectId: input.agentId, version: 0 });
      for (const aspect of ["character", "values", "communicationStyle", "boundaries"] as const) {
        const summary = self[aspect];
        if (summary === undefined) continue;
        const before = (await client.select({ summary: personModelAspects.summary }).from(personModelAspects).where(and(eq(personModelAspects.personModelId, modelId), eq(personModelAspects.aspect, aspect))).limit(1))[0];
        await client.insert(personModelAspects).values({ personModelId: modelId, aspect, summary, evidenceMemoryIds: input.memories.map(({ id }) => id).slice(0, 16), evidenceEventIds: input.events.map(({ id }) => id).slice(0, 16), sourceReflectionId: input.reflectionId, sourceKind: "reflection", createdAt: at, updatedAt: at })
          .onConflictDoUpdate({ target: [personModelAspects.personModelId, personModelAspects.aspect], set: { summary, evidenceMemoryIds: input.memories.map(({ id }) => id).slice(0, 16), evidenceEventIds: input.events.map(({ id }) => id).slice(0, 16), sourceReflectionId: input.reflectionId, sourceKind: "reflection", updatedAt: at } });
        await recordPersonModelAspectHistory(client, { agentId: input.agentId, personModelId: modelId, subjectId: input.agentId, aspect, operation: "upsert", ...(before === undefined ? {} : { beforeSummary: before.summary }), afterSummary: summary, evidenceMemoryIds: input.memories.map(({ id }) => id).slice(0, 16), evidenceEventIds: input.events.map(({ id }) => id).slice(0, 16), sourceReflectionId: input.reflectionId, sourceKind: "reflection", changedAt: at });
      }
      await client.update(personModels).set({ version: sql`${personModels.version}+1`, updatedAt: at }).where(eq(personModels.id, modelId));
    });
  }

  async #deactivateConcern(input: ReflectionInput, concernId: string, reason: ConcernCloseReason, at: Date): Promise<boolean> {
    const lifecycle = this.concernLifecycleRuntime ?? new ConcernLifecycle(
      new PostgresConcernDeactivationRepository(this.database),
      { review: () => Promise.reject(new Error("Reflection deactivate review is not configured")) }
    );
    const result = await lifecycle.deactivate({
      agentId: input.agentId,
      concernId,
      trigger: "reflection",
      explicitReason: reason,
      reflectionId: input.reflectionId,
      now: at.toISOString()
    }, AbortSignal.timeout(30_000));
    return result.closed;
  }

  async #createAfterDeactivate(input: ReflectionInput, concernId: string, reason: ConcernCloseReason, at: Date): Promise<void> {
    if (this.concernLifecycleRuntime === undefined) return;
    const lastEventId = input.events.at(-1)?.id;
    await this.concernLifecycleRuntime.create({
      agentId: input.agentId,
      parentConcernId: concernId,
      previousCloseReason: reason,
      trigger: "reflection",
      experience: { summary: input.events.slice(-4).map(({ summary }) => summary).join(" / ").slice(0, 800), facts: [] },
      ...(lastEventId === undefined ? {} : { eventId: lastEventId }),
      ...(input.emotionEpisodes === undefined ? {} : { emotionEpisodeViews: input.emotionEpisodes }),
      reflectionId: input.reflectionId,
      now: at.toISOString()
    }, AbortSignal.timeout(30_000));
  }

  async #closeStaleAfter(input: ReflectionInput, changedConcernIds: ReadonlySet<string>, at: Date): Promise<void> {
    const active = (await new ConcernRepository(this.database.db).list(input.agentId)).find(({ status }) => status === "active");
    if (active === undefined || changedConcernIds.has(active.id)) return;
    if (!await this.#isStale(active, input.agentId, at, input.reflectionId)) return;
    await this.#deactivateConcern(input, active.id, "stale", at);
  }

  async #isStale(concern: Concern, agentId: string, now: Date, reflectionId: string): Promise<boolean> {
    const client = this.database.db;
    const lastMeaningful = (await client.select({ occurredAt: concernActivities.occurredAt }).from(concernActivities).innerJoin(concernRecords, eq(concernRecords.id, concernActivities.concernId)).where(and(eq(concernRecords.agentId, agentId), eq(concernActivities.concernId, concern.id), inArray(concernActivities.kind, ["baseline", "created", "derived", "reviewed", "focused", "deactivated"]))).orderBy(desc(concernActivities.occurredAt)).limit(1))[0]?.occurredAt;
    if (lastMeaningful === undefined) return false;
    if (now.getTime() - lastMeaningful.getTime() < this.concernLifecycle.staleAfterMs) return false;
    const presentations = await client.select({ reflectionId: concernActivities.reflectionId }).from(concernActivities).innerJoin(concernRecords, eq(concernRecords.id, concernActivities.concernId)).where(and(eq(concernRecords.agentId, agentId), eq(concernActivities.concernId, concern.id), eq(concernActivities.kind, "presented"), isNotNull(concernActivities.reflectionId), gte(concernActivities.occurredAt, lastMeaningful)));
    const reflectionIds = [...new Set(presentations.flatMap(({ reflectionId }) => reflectionId === null ? [] : [reflectionId]))];
    if (reflectionIds.length === 0) return false;
    const sessions = await client.select({ id: reflectionRuns.id }).from(reflectionRuns).where(and(eq(reflectionRuns.agentId, agentId), inArray(reflectionRuns.id, reflectionIds), sql`(${reflectionRuns.status} = 'completed' OR ${reflectionRuns.id} = ${reflectionId})`));
    return sessions.length >= this.concernLifecycle.minReflectionSessions;
  }


}
