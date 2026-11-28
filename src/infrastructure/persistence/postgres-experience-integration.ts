import { createHash } from "node:crypto";
import { z } from "zod";

import { EventExperienceSchema, memorySubjectsForIntegration, type ExperienceIntegrationInput, type ExperienceIntegrationOutput, type ExperienceIntegrationRepository } from "../../application/experience-integration.js";
import type { CanonicalSubjectResolver } from "../../application/canonical-subject.js";
import type { IdGenerator, MemoryEmbeddingPreparer } from "../../application/ports.js";
import { MemoryWriteService, recordMemoryMutationFailure, type MemoryWriteOptions } from "./memory-write-repository.js";
import { errorLogContext } from "../../observability/logger.js";
import { AgentStateRepository } from "./postgres.js";
import { ConcernRepository } from "./concern-repository.js";
import { ConcernLifecycleService } from "../../application/concern-lifecycle.js";
import type { ConcernReevaluationSource } from "../../application/concern-reevaluation.js";
import type { ConcernFormationCandidate } from "../../application/concern-formation.js";
import { AgentCoreInputSchema, AgentRunResultSchema, ConversationModeSchema, type DomainEvent, type MemoryIntent } from "../../domain/contracts.js";
import { and, asc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import type { RuntimeDatabase } from "./runtime-database.js";
import { agentRuns, concernActivities, eventExperiences, eventProjections, eventSubjects, events, experienceIntegrations, stateChanges } from "./schema.js";

type PendingIntegrationRow = { id: string; agent_id: string; source_event_id: string; source_run_id: string; kind: DomainEvent["kind"]; occurred_at: Date; observation: Record<string, unknown>; input_snapshot: unknown; result: Record<string, unknown>; integration_input: unknown };
const FocusConcernInputSchema = z.object({ concernId: z.string().min(1), focus: z.string().min(1), motiveKinds: z.array(z.string()).max(3) }).strict();
const concernLifecycle = new ConcernLifecycleService();
const LegacyPeerActionSchema = z.object({
  type: z.literal("respond"),
  content: z.string().trim().min(1).max(6_000).optional(),
  peer: z.object({ name: z.string().trim().min(1).max(120), content: z.string().trim().min(1).max(6_000) }).strict()
}).strict();
const LegacyNamedRecipientActionSchema = z.object({
  type: z.literal("respond"),
  content: z.string().trim().min(1).max(6_000),
  recipient: z.string().trim().min(1).max(120)
}).strict();
const experienceContent = (experience: { readonly summary: string; readonly facts: readonly string[] }) => `${experience.summary}\n${experience.facts.join("\n")}`;
const experienceHash = (experience: { readonly summary: string; readonly facts: readonly string[] }) => createHash("sha256").update(experienceContent(experience)).digest("hex");
const sourceActor = (event: DomainEvent): { readonly id: string; readonly type: "human" | "agent" | "tool" | "system" | "unknown" } | undefined => {
  const actorId = typeof event.payload.actorId === "string" ? event.payload.actorId : typeof event.payload.senderAgentId === "string" ? event.payload.senderAgentId : undefined;
  const type = event.payload.actorType;
  const actorType: "human" | "agent" | "tool" | "system" | "unknown" = type === "human" || type === "agent" || type === "tool" || type === "system" ? type : "unknown";
  return actorId === undefined ? undefined : { id: actorId, type: actorType };
};
function normalizeLegacyResponseAction(action: unknown): unknown {
  if (typeof action !== "object" || action === null) return action;
  const record = action as Record<string, unknown>;
  if (record.type !== "respond") return action;
  if ("peer" in record) {
    const legacy = LegacyPeerActionSchema.safeParse(record);
    return legacy.success ? { type: "respond", content: legacy.data.content ?? legacy.data.peer.content } : action;
  }
  if (record.recipient === "user" || record.recipient === "channel" || !("recipient" in record)) return action;
  const legacy = LegacyNamedRecipientActionSchema.safeParse(record);
  return legacy.success ? { type: "respond", content: legacy.data.content } : action;
}
function normalizeLegacyRecentActions(value: Record<string, unknown>): Record<string, unknown> {
  if (!Array.isArray(value.recentExperiences)) return value;
  return { ...value, recentExperiences: (value.recentExperiences as unknown[]).map((experience: unknown): unknown => {
    if (typeof experience !== "object" || experience === null) return experience;
    const record = experience as Record<string, unknown>;
    if (!Array.isArray(record.steps)) return experience;
    return { ...record, steps: (record.steps as unknown[]).map((step: unknown): unknown => {
      if (typeof step !== "object" || step === null) return step;
      const stepRecord = step as Record<string, unknown>;
      const action = stepRecord.action;
      if (stepRecord.type !== "action" || typeof action !== "object" || action === null) return step;
      const normalized = normalizeLegacyResponseAction(action);
      return normalized === action ? step : { ...stepRecord, action: normalized };
    }) };
  }) };
}

/**
 * Conversation is auxiliary context for Experience Integration. Archived Runs
 * can predate the fixed ConversationMode contract, so an obsolete mode must
 * not prevent restoring the Event's durable experience.
 */
function discardInvalidLegacyConversation(value: Record<string, unknown>): Record<string, unknown> {
  const conversation = value.conversation;
  if (typeof conversation !== "object" || conversation === null) return value;
  const mode = (conversation as Record<string, unknown>).mode;
  if (ConversationModeSchema.safeParse(mode).success) return value;
  const normalized = { ...value };
  delete normalized.conversation;
  return normalized;
}

function normalizeLegacyRunResult(value: unknown): unknown {
  if (typeof value !== "object" || value === null) return value;
  const result = value as Record<string, unknown>;
  if (typeof result.output !== "object" || result.output === null) return value;
  const output = result.output as Record<string, unknown>;
  const action = normalizeLegacyResponseAction(output.action);
  if (action === output.action) return value;
  return { ...result, output: { ...output, action } };
}

/** Removes known legacy fields before strictly restoring the canonical Core input. */
export function parseDecisionInput(value: unknown) {
  if (typeof value !== "object" || value === null) return AgentCoreInputSchema.parse(value);
  const coreInput = { ...(value as Record<string, unknown>) };
  delete coreInput.persistentState;
  return AgentCoreInputSchema.parse(discardInvalidLegacyConversation(normalizeLegacyRecentActions(coreInput)));
}

export class PostgresExperienceIntegrationRepository implements ExperienceIntegrationRepository {
  constructor(private readonly database: RuntimeDatabase, private readonly ids: IdGenerator, private readonly now: () => Date, private readonly embedding?: MemoryEmbeddingPreparer, private readonly subjects?: CanonicalSubjectResolver) {}
  async begin(input: ExperienceIntegrationInput): Promise<"created" | "duplicate"> {
    const result = await this.database.db.insert(experienceIntegrations).values({ id: input.integrationId, agentId: input.agentId, sourceEventId: input.sourceEvent.id, sourceRunId: input.sourceRunId, status: "pending", input: input.focusConcern === undefined ? {} : { focusConcern: input.focusConcern } }).onConflictDoNothing({ target: experienceIntegrations.sourceRunId }).returning({ id: experienceIntegrations.id });
    return result.length === 1 ? "created" : "duplicate";
  }
  async apply(input: ExperienceIntegrationInput, output: ExperienceIntegrationOutput, nextConcern?: ConcernFormationCandidate): Promise<void> {
    const embedding = this.embedding;
    const embeddings = embedding === undefined ? [] : await Promise.all(output.memories.map(({ content }) => embedding.prepareMemory(content)));
    const experienceEmbedding = embedding === undefined ? undefined : await embedding.prepareMemory(experienceContent(output.experience));
    let failedIntent: MemoryIntent | undefined; let failedOptions: MemoryWriteOptions | undefined;
    try { await this.database.transaction(async (client) => {
      const stateRepository = new AgentStateRepository(client);
      const row = await stateRepository.find<{ version: number; relationships: unknown }>(input.agentId);
      if (row === undefined) throw new Error("Agent state is unavailable for Experience Integration");
      const relationships = Array.isArray(row.relationships) ? row.relationships as { subjectId: string; description: string }[] : [];
      let nextRelationships = relationships;
      const concernRepository = new ConcernRepository(client);
      const currentConcerns = await concernRepository.list(input.agentId);
      let nextConcerns = currentConcerns;
      const concernActivitiesToWrite: { readonly concernId: string; readonly kind: "progressed" | "deactivated" | "created" }[] = [];
      const changes: { target: string; operation: string; before: unknown; after: unknown }[] = [];
      const actor = sourceActor(input.sourceEvent);
      const subjectId = this.subjects?.resolve(actor);
      if (output.relationship !== undefined && subjectId !== undefined) {
        const before = relationships;
        const relationship = output.relationship;
        const current = relationships.find((value) => value.subjectId === subjectId);
        if (relationship.operation === "remove") {
          if (current !== undefined && relationship.currentDescription === current.description) {
            nextRelationships = relationships.filter((value) => value.subjectId !== subjectId);
            changes.push({ target: "relationships", operation: relationship.operation, before, after: nextRelationships });
          }
        } else if (relationship.description !== undefined && (relationship.currentDescription === undefined || relationship.currentDescription === current?.description)) {
          nextRelationships = [...relationships.filter((value) => value.subjectId !== subjectId), { subjectId, description: relationship.description }];
          changes.push({ target: "relationships", operation: relationship.operation, before, after: nextRelationships });
        }
      }
      if (input.focusConcern !== undefined && output.focusConcern !== undefined && output.focusConcern.outcome !== "unchanged") {
        const applied = concernLifecycle.applyOutcome(currentConcerns, input.focusConcern.concernId, output.focusConcern.outcome);
        if (applied !== undefined) {
          const before = currentConcerns.find((concern) => concern.id === applied.activity.concernId);
          if (before === undefined) throw new Error("Applied Concern activity must reference an existing Concern");
          nextConcerns = applied.concerns;
          concernActivitiesToWrite.push({ concernId: applied.activity.concernId, kind: applied.activity.kind as "progressed" | "deactivated" });
          changes.push({ target: "concerns", operation: output.focusConcern.outcome, before, after: applied.concerns.find((concern) => concern.id === before.id) });
        }
      }
      if (nextConcern !== undefined) {
        const formed = concernLifecycle.applyProposals(nextConcerns, [{ operation: "create", focus: nextConcern.focus, motiveKinds: nextConcern.motiveKinds }], () => this.ids.next());
        nextConcerns = formed.concerns;
        for (const activity of formed.activities) concernActivitiesToWrite.push({ concernId: activity.concernId, kind: activity.kind as "created" });
        const created = nextConcerns.find((concern) => concern.status === "active");
        if (created !== undefined) changes.push({ target: "concerns", operation: "create", before: null, after: created });
      }
      if (changes.length > 0) await stateRepository.update(input.agentId, row.version, { relationships: nextRelationships, ...(concernActivitiesToWrite.length === 0 ? {} : { concerns: nextConcerns }) });
      if (changes.length > 0) await client.insert(stateChanges).values(changes.map((change) => ({ id: this.ids.next(), runId: input.sourceRunId, target: change.target, operation: change.operation, before: change.before, after: change.after, evidenceIds: [input.sourceEvent.id] })));
      const memory = new MemoryWriteService(client, this.ids, this.now); const subjects = memorySubjectsForIntegration(input, output.memories, this.subjects, actor);
      const writtenMemoryIds: string[] = [];
      for (const [index, candidate] of output.memories.entries()) {
        const intent: MemoryIntent = {
          content: candidate.content,
          target: candidate.target,
          perspective: candidate.perspective,
          evidenceEventIds: [input.sourceEvent.id],
          confidence: "medium"
        };
        const options: MemoryWriteOptions = { sourceEventId: input.sourceEvent.id, sourceRunId: input.sourceRunId, sourceKind: "experience-integration", sourceId: input.integrationId, intentIndex: 10_000 + index, subjectIds: subjects[index] ?? [], ...(embeddings[index] === undefined ? {} : { embedding: embeddings[index] }) };
        failedIntent = intent; failedOptions = options;
        const applied = await memory.apply(input.agentId, intent, options);
        if (applied.operation !== "no-op" && applied.memoryId !== undefined) writtenMemoryIds.push(applied.memoryId);
        failedIntent = undefined; failedOptions = undefined;
      }
      if (concernActivitiesToWrite.length > 0) await client.insert(concernActivities).values(concernActivitiesToWrite.map((activity, index) => ({
        id: `experience-integration:${input.integrationId}:${String(index)}:${activity.kind}:${activity.concernId}`,
        concernId: activity.concernId,
        kind: activity.kind,
        eventId: input.sourceEvent.id,
        runId: input.sourceRunId,
        evidenceMemoryIds: writtenMemoryIds,
        occurredAt: this.now()
      }))).onConflictDoNothing();
      const subjectsForExperience = subjectId === undefined ? [] : [subjectId];
      const vector = experienceEmbedding?.vector === undefined ? null : [...experienceEmbedding.vector];
      const status = experienceEmbedding?.status ?? "pending";
      await client.insert(eventExperiences).values({ eventId: input.sourceEvent.id, agentId: input.agentId, integrationId: input.integrationId, summary: output.experience.summary, facts: output.experience.facts, subjects: subjectsForExperience, occurredAt: new Date(input.sourceEvent.occurredAt) }).onConflictDoNothing();
      if (subjectsForExperience.length > 0) await client.insert(eventSubjects).values(subjectsForExperience.map((subjectId) => ({ eventId: input.sourceEvent.id, subjectId }))).onConflictDoNothing();
      await client.insert(eventProjections).values({ eventId: input.sourceEvent.id, agentId: input.agentId, kind: input.sourceEvent.kind, content: experienceContent(output.experience), subjects: subjectsForExperience, occurredAt: new Date(input.sourceEvent.occurredAt), contentHash: experienceHash(output.experience), embedding: vector, embeddingModel: experienceEmbedding?.model ?? null, embeddingDimension: experienceEmbedding?.dimension ?? null, embeddingStatus: status, embeddingError: experienceEmbedding?.error ?? null, embeddingLastAttemptAt: new Date() }).onConflictDoUpdate({ target: eventProjections.eventId, set: { agentId: input.agentId, kind: input.sourceEvent.kind, content: experienceContent(output.experience), subjects: subjectsForExperience, occurredAt: new Date(input.sourceEvent.occurredAt), contentHash: experienceHash(output.experience), embedding: vector, embeddingModel: experienceEmbedding?.model ?? null, embeddingDimension: experienceEmbedding?.dimension ?? null, embeddingStatus: status, embeddingError: experienceEmbedding?.error ?? null, embeddingLastAttemptAt: new Date(), updatedAt: new Date() } });
      await client.update(experienceIntegrations).set({ status: "completed", output, applied: { memoryCount: output.memories.length, memoryIds: writtenMemoryIds, stateChanges: changes.map(({ target, operation }) => ({ target, operation })), ...(concernActivitiesToWrite.length === 0 ? {} : { concernActivities: concernActivitiesToWrite }) }, failureReason: null, completedAt: new Date(), updatedAt: new Date() }).where(eq(experienceIntegrations.id, input.integrationId));
    }); } catch (error) { if (failedIntent !== undefined && failedOptions !== undefined) await recordMemoryMutationFailure(this.database.native, input.agentId, failedOptions, error, this.now()); throw error; }
  }
  async reevaluationSource(input: ExperienceIntegrationInput): Promise<ConcernReevaluationSource | undefined> {
    const row = (await this.database.db.select({ applied: experienceIntegrations.applied }).from(experienceIntegrations).where(and(eq(experienceIntegrations.id, input.integrationId), eq(experienceIntegrations.status, "completed"))).limit(1))[0];
    const applied = row?.applied;
    const rawMemoryIds = typeof applied === "object" && applied !== null ? (applied as Record<string, unknown>).memoryIds : undefined;
    const memoryIds = Array.isArray(rawMemoryIds) ? rawMemoryIds.filter((value): value is string => typeof value === "string") : [];
    return memoryIds.length === 0 ? undefined : { agentId: input.agentId, sourceKind: "experience-integration", sourceId: input.integrationId, sourceEventId: input.sourceEvent.id, sourceRunId: input.sourceRunId, memoryIds };
  }
  async fail(input: ExperienceIntegrationInput, error: unknown): Promise<void> { await this.database.db.update(experienceIntegrations).set({ status: "failed", failureReason: JSON.stringify(errorLogContext(error)), completedAt: new Date(), updatedAt: new Date() }).where(eq(experienceIntegrations.id, input.integrationId)); }
  async missingEventExperienceCandidates(agentId?: string): Promise<readonly { id: string; agentId: string }[]> {
    const owner = agentId === undefined ? undefined : eq(events.agentId, agentId);
    const candidates = await this.database.db.select({ id: experienceIntegrations.id, agentId: events.agentId }).from(experienceIntegrations)
      .innerJoin(agentRuns, eq(agentRuns.id, experienceIntegrations.sourceRunId))
      .innerJoin(events, eq(events.id, agentRuns.eventId))
      .leftJoin(eventExperiences, eq(eventExperiences.eventId, events.id))
      .where(and(eq(experienceIntegrations.status, "completed"), ne(events.kind, "tool-result"), isNull(eventExperiences.eventId), owner,
        sql`${events.occurredAt}>coalesce((select coalesce(nullif(r.input->>'eventWindowEnd','')::timestamptz,r.completed_at) from app.reflection_runs r where r.agent_id=${events.agentId} and r.status='completed' order by r.completed_at desc,r.id desc limit 1),'-infinity'::timestamptz)`))
      .orderBy(asc(events.occurredAt), asc(experienceIntegrations.id));
    return candidates;
  }
  async completedByIds(ids: readonly string[]): Promise<readonly ExperienceIntegrationInput[]> {
    if (ids.length === 0) return [];
    return this.#restorePending(await this.#inputs(["completed"], [...new Set(ids)]));
  }
  async repairEventExperience(input: ExperienceIntegrationInput, value: unknown): Promise<void> {
    const experience = EventExperienceSchema.parse(value);
    const embedded = this.embedding === undefined ? undefined : await this.embedding.prepareMemory(experienceContent(experience));
    const subjectId = this.subjects?.resolve(sourceActor(input.sourceEvent));
    const subjects = subjectId === undefined ? [] : [subjectId];
    const status = embedded?.status ?? "pending";
    await this.database.transaction(async (client) => {
      await client.insert(eventExperiences).values({ eventId: input.sourceEvent.id, agentId: input.agentId, integrationId: input.integrationId, summary: experience.summary, facts: experience.facts, subjects, occurredAt: new Date(input.sourceEvent.occurredAt) }).onConflictDoNothing();
      if (subjects.length > 0) await client.insert(eventSubjects).values(subjects.map((subjectId) => ({ eventId: input.sourceEvent.id, subjectId }))).onConflictDoNothing();
      await client.insert(eventProjections).values({ eventId: input.sourceEvent.id, agentId: input.agentId, kind: input.sourceEvent.kind, content: experienceContent(experience), subjects, occurredAt: new Date(input.sourceEvent.occurredAt), contentHash: experienceHash(experience), embedding: embedded?.vector === undefined ? null : [...embedded.vector], embeddingModel: embedded?.model ?? null, embeddingDimension: embedded?.dimension ?? null, embeddingStatus: status, embeddingError: embedded?.error ?? null, embeddingLastAttemptAt: new Date() }).onConflictDoUpdate({ target: eventProjections.eventId, set: { agentId: input.agentId, kind: input.sourceEvent.kind, content: experienceContent(experience), subjects, occurredAt: new Date(input.sourceEvent.occurredAt), contentHash: experienceHash(experience), embedding: embedded?.vector === undefined ? null : [...embedded.vector], embeddingModel: embedded?.model ?? null, embeddingDimension: embedded?.dimension ?? null, embeddingStatus: status, embeddingError: embedded?.error ?? null, embeddingLastAttemptAt: new Date(), updatedAt: new Date() } });
      await client.update(experienceIntegrations).set({ output: sql`jsonb_set(coalesce(${experienceIntegrations.output},'{}'::jsonb),'{experience}',${JSON.stringify(experience)}::jsonb,true)`, applied: sql`coalesce(${experienceIntegrations.applied},'{}'::jsonb)||${JSON.stringify({ eventExperienceRepaired: true })}::jsonb`, updatedAt: new Date() }).where(eq(experienceIntegrations.id, input.integrationId));
    });
  }
  async pending(agentId?: string): Promise<readonly ExperienceIntegrationInput[]> {
    return this.#restorePending(await this.#inputs(["pending", "failed"], undefined, agentId));
  }
  async pendingByIds(ids: readonly string[]): Promise<readonly ExperienceIntegrationInput[]> {
    if (ids.length === 0) return [];
    return this.#restorePending(await this.#inputs(["pending", "failed"], [...new Set(ids)]));
  }
  #restorePending(rows: readonly PendingIntegrationRow[]): readonly ExperienceIntegrationInput[] {
    return rows.map((row) => {
      const input = typeof row.integration_input === "object" && row.integration_input !== null ? row.integration_input as Record<string, unknown> : {};
      const focus = FocusConcernInputSchema.safeParse(input.focusConcern);
      return { integrationId: row.id, agentId: row.agent_id, sourceEvent: { id: row.source_event_id, agentId: row.agent_id, kind: row.kind, occurredAt: row.occurred_at.toISOString(), payload: row.observation }, sourceRunId: row.source_run_id, input: parseDecisionInput(row.input_snapshot), result: AgentRunResultSchema.parse(normalizeLegacyRunResult(row.result)), ...(focus.success ? { focusConcern: focus.data } : {}) };
    });
  }
  async #inputs(statuses: readonly string[], ids?: readonly string[], agentId?: string): Promise<PendingIntegrationRow[]> {
    return this.database.db.select({ id: experienceIntegrations.id, agent_id: events.agentId, source_event_id: events.id, source_run_id: experienceIntegrations.sourceRunId, kind: events.kind, occurred_at: events.occurredAt, observation: events.observation, input_snapshot: agentRuns.inputSnapshot, result: agentRuns.result, integration_input: experienceIntegrations.input }).from(experienceIntegrations)
      .innerJoin(agentRuns, eq(agentRuns.id, experienceIntegrations.sourceRunId))
      .innerJoin(events, eq(events.id, agentRuns.eventId))
      .where(and(inArray(experienceIntegrations.status, [...statuses]), ids === undefined ? undefined : inArray(experienceIntegrations.id, [...ids]), agentId === undefined ? undefined : eq(events.agentId, agentId)))
      .orderBy(asc(experienceIntegrations.createdAt), asc(experienceIntegrations.id)) as Promise<PendingIntegrationRow[]>;
  }
  async claim(integrationId: string): Promise<boolean> { return (await this.database.db.update(experienceIntegrations).set({ status: "processing", updatedAt: new Date() }).where(and(eq(experienceIntegrations.id, integrationId), inArray(experienceIntegrations.status, ["pending", "failed"]))).returning({ id: experienceIntegrations.id })).length === 1; }
}
