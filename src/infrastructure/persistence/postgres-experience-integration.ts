import { createHash } from "node:crypto";
import { z } from "zod";

import { EventExperienceSchema, memorySubjectsForIntegration, type ExperienceIntegrationInput, type ExperienceIntegrationOutput, type ExperienceIntegrationRepository } from "../../application/experience-integration.js";
import { EmotionEpisodeSchema } from "../../domain/emotion.js";
import type { CanonicalSubjectResolver } from "../../application/canonical-subject.js";
import type { IdGenerator, MemoryEmbeddingPreparer } from "../../application/ports.js";
import { MemoryWriteService, recordMemoryMutationFailure, type MemoryWriteOptions } from "./memory-write-repository.js";
import { PostgresMemoryTopicAssignmentService } from "./postgres-memory-topic-assignment.js";
import { errorLogContext } from "../../observability/logger.js";
import type { ConcernReevaluationSource } from "../../application/concern-reevaluation.js";
import { AgentCoreInputSchema, AgentRunResultSchema, type DomainEvent, type MemoryIntent } from "../../domain/contracts.js";
import { and, asc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import type { RuntimeDatabase } from "./runtime-database.js";
import { agentRuns, eventExperiences, eventProjections, eventSubjects, events, experienceIntegrations } from "./schema.js";

type PendingIntegrationRow = { id: string; agent_id: string; source_event_id: string; source_run_id: string; kind: DomainEvent["kind"]; occurred_at: Date; observation: Record<string, unknown>; input_snapshot: unknown; result: Record<string, unknown>; integration_input: unknown };
const experienceContent = (experience: { readonly summary: string; readonly facts: readonly string[] }) => `${experience.summary}\n${experience.facts.join("\n")}`;
const experienceHash = (experience: { readonly summary: string; readonly facts: readonly string[] }) => createHash("sha256").update(experienceContent(experience)).digest("hex");
function integrationExtraInput(value: unknown): Pick<ExperienceIntegrationInput, "emotionEpisodes"> {
  if (typeof value !== "object" || value === null || !("emotionEpisodes" in value)) return {};
  const parsed = z.array(EmotionEpisodeSchema).safeParse((value as Record<string, unknown>).emotionEpisodes);
  return parsed.success ? { emotionEpisodes: parsed.data } : {};
}

const sourceActor = (event: DomainEvent): { readonly id: string; readonly type: "human" | "agent" | "tool" | "system" | "unknown" } | undefined => {
  const actorId = typeof event.payload.actorId === "string" ? event.payload.actorId : typeof event.payload.senderAgentId === "string" ? event.payload.senderAgentId : undefined;
  const type = event.payload.actorType;
  const actorType: "human" | "agent" | "tool" | "system" | "unknown" = type === "human" || type === "agent" || type === "tool" || type === "system" ? type : "unknown";
  return actorId === undefined ? undefined : { id: actorId, type: actorType };
};
/** Restores the canonical Core input for an archived Integration. */
export function parseDecisionInput(value: unknown) {
  return AgentCoreInputSchema.parse(value);
}

export class PostgresExperienceIntegrationRepository implements ExperienceIntegrationRepository {
  constructor(private readonly database: RuntimeDatabase, private readonly ids: IdGenerator, private readonly now: () => Date, private readonly embedding?: MemoryEmbeddingPreparer, private readonly subjects?: CanonicalSubjectResolver) {}
  async begin(input: ExperienceIntegrationInput): Promise<"created" | "duplicate"> {
    const result = await this.database.db.insert(experienceIntegrations).values({ id: input.integrationId, agentId: input.agentId, sourceEventId: input.sourceEvent.id, sourceRunId: input.sourceRunId, status: "pending", input: input.emotionEpisodes === undefined ? {} : { emotionEpisodes: input.emotionEpisodes } }).onConflictDoNothing({ target: experienceIntegrations.sourceRunId }).returning({ id: experienceIntegrations.id });
    return result.length === 1 ? "created" : "duplicate";
  }
  async apply(input: ExperienceIntegrationInput, output: ExperienceIntegrationOutput): Promise<void> {
    const embedding = this.embedding;
    const embeddings = embedding === undefined ? [] : await Promise.all(output.memories.map(({ content }) => embedding.prepareMemory(content)));
    const experienceEmbedding = embedding === undefined ? undefined : await embedding.prepareMemory(experienceContent(output.experience));
    let failedIntent: MemoryIntent | undefined; let failedOptions: MemoryWriteOptions | undefined;
    const writtenMemoryIds: string[] = [];
    try { await this.database.transaction(async (client) => {
      const actor = sourceActor(input.sourceEvent);
      const subjectId = this.subjects?.resolve(actor);
      const memory = new MemoryWriteService(client, this.ids, this.now); const subjects = memorySubjectsForIntegration(input, output.memories, this.subjects, actor);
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
      const subjectsForExperience = subjectId === undefined ? [] : [subjectId];
      const vector = experienceEmbedding?.vector === undefined ? null : [...experienceEmbedding.vector];
      const status = experienceEmbedding?.status ?? "pending";
      await client.insert(eventExperiences).values({ eventId: input.sourceEvent.id, agentId: input.agentId, integrationId: input.integrationId, summary: output.experience.summary, facts: output.experience.facts, subjects: subjectsForExperience, occurredAt: new Date(input.sourceEvent.occurredAt) }).onConflictDoNothing();
      if (subjectsForExperience.length > 0) await client.insert(eventSubjects).values(subjectsForExperience.map((subjectId) => ({ eventId: input.sourceEvent.id, subjectId }))).onConflictDoNothing();
      await client.insert(eventProjections).values({ eventId: input.sourceEvent.id, agentId: input.agentId, kind: input.sourceEvent.kind, content: experienceContent(output.experience), subjects: subjectsForExperience, occurredAt: new Date(input.sourceEvent.occurredAt), contentHash: experienceHash(output.experience), embedding: vector, embeddingModel: experienceEmbedding?.model ?? null, embeddingDimension: experienceEmbedding?.dimension ?? null, embeddingStatus: status, embeddingError: experienceEmbedding?.error ?? null, embeddingLastAttemptAt: new Date() }).onConflictDoUpdate({ target: eventProjections.eventId, set: { agentId: input.agentId, kind: input.sourceEvent.kind, content: experienceContent(output.experience), subjects: subjectsForExperience, occurredAt: new Date(input.sourceEvent.occurredAt), contentHash: experienceHash(output.experience), embedding: vector, embeddingModel: experienceEmbedding?.model ?? null, embeddingDimension: experienceEmbedding?.dimension ?? null, embeddingStatus: status, embeddingError: experienceEmbedding?.error ?? null, embeddingLastAttemptAt: new Date(), updatedAt: new Date() } });
      await client.update(experienceIntegrations).set({ status: "completed", output, applied: { memoryCount: output.memories.length, memoryIds: writtenMemoryIds }, failureReason: null, completedAt: new Date(), updatedAt: new Date() }).where(eq(experienceIntegrations.id, input.integrationId));
    });
      const assignments = new PostgresMemoryTopicAssignmentService(this.database);
      for (const memoryId of writtenMemoryIds) await assignments.reassignMemory(memoryId).catch(() => 0);
    } catch (error) { if (failedIntent !== undefined && failedOptions !== undefined) await recordMemoryMutationFailure(this.database.native, input.agentId, failedOptions, error, this.now()); throw error; }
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
      return { integrationId: row.id, agentId: row.agent_id, sourceEvent: { id: row.source_event_id, agentId: row.agent_id, kind: row.kind, occurredAt: row.occurred_at.toISOString(), payload: row.observation }, sourceRunId: row.source_run_id, input: parseDecisionInput(row.input_snapshot), result: AgentRunResultSchema.parse(row.result), ...integrationExtraInput(row.integration_input) };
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
