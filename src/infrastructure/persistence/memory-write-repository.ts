import { randomUUID } from "node:crypto";
import type { IdGenerator, MemoryEmbedding } from "../../application/ports.js";
import { MemoryIntentSchema, type MemoryIntent } from "../../domain/contracts.js";
import type { Pool, PoolClient } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import type { RuntimeDatabase } from "./runtime-database.js";
import { createRuntimeDatabase } from "./runtime-database.js";
import * as schema from "./schema.js";
import { memories, memoryMutations, memoryRevisions, memorySubjects } from "./schema.js";

type CandidateRow = { id: string; kind: string; content: string; version: number; evidence_event_ids: string[]; perspective?: string };
export type MemoryWriteTransaction = Pick<RuntimeDatabase["db"], "select" | "insert" | "update" | "execute">;
export type MemoryCandidate = { readonly id: string; readonly kind: string; readonly content: string };
export type MemoryWriteOptions = { readonly subjectIds?: readonly string[]; readonly sourceEventId?: string; readonly sourceRunId?: string; readonly sourceKind?: "agent-run" | "experience-integration" | "memory-update" | "reflection-formation" | "reflection-reconciliation"; readonly sourceId?: string; readonly intentIndex?: number; readonly candidates?: readonly MemoryCandidate[]; readonly evidenceMemoryIds?: readonly string[]; readonly embedding?: MemoryEmbedding; };
export type MemoryWriteOperation = "create" | "update" | "no-op";
export type MemoryWriteResult = { readonly operation: MemoryWriteOperation; readonly memoryId?: string; readonly version?: number };
export type MemoryReconciliationWrite = { readonly memoryId: string; readonly operation: "keep" | "update" | "split"; readonly content?: string | undefined; readonly evidenceEventIds: readonly string[]; readonly split?: readonly { readonly content: string }[] | undefined; };

export async function recordMemoryMutationFailure(pool: Pool, agentId: string, options: Pick<MemoryWriteOptions, "sourceEventId" | "sourceRunId" | "sourceKind" | "sourceId" | "intentIndex">, error: unknown, now: Date): Promise<void> {
  const sourceKind = options.sourceKind ?? (options.sourceEventId === undefined ? undefined : "memory-update");
  const sourceId = options.sourceId ?? options.sourceEventId;
  if (sourceKind === undefined || sourceId === undefined || options.intentIndex === undefined) return;
  const intentIndex = options.intentIndex;
  const reason = error instanceof Error ? error.message : String(error);
  await createRuntimeDatabase(pool).transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended('memory-write:' || ${agentId},0))`);
    const attempt = (await tx.select({ value: sql<number>`coalesce(max(${memoryMutations.attempt}),0)+1` }).from(memoryMutations).where(and(eq(memoryMutations.agentId, agentId), eq(memoryMutations.sourceKind, sourceKind), eq(memoryMutations.sourceId, sourceId), eq(memoryMutations.intentIndex, intentIndex))))[0]?.value ?? 1;
    await tx.insert(memoryMutations).values({ id: randomUUID(), agentId, operation: "unknown", sourceEventId: options.sourceEventId ?? null, sourceRunId: options.sourceRunId ?? null, sourceKind, sourceId, intentIndex, attempt, status: "failed", failureReason: reason, idempotencyKey: `${agentId}:${sourceKind}:${sourceId}:${String(intentIndex)}`, createdAt: now });
  });
}

const normalize = (value: string): string => value.normalize("NFKC").replace(/\s+/gu, " ").trim().toLocaleLowerCase("ja");
export const mergeMemoryEvidence = (existing: readonly string[], incoming: readonly string[]) => [...new Set([...incoming, ...existing])].slice(0, 16);
const sameMemory = (left: string, right: string): boolean => { const a = normalize(left); const b = normalize(right); return a === b || (a.length >= 8 && b.length >= 8 && (a.includes(b) || b.includes(a))); };
const embeddingColumns = (embedding: MemoryEmbedding | undefined): { embedding: number[] | null; embeddingModel: string | null; embeddingDimension: number | null } => {
  if (embedding === undefined) return { embedding: null, embeddingModel: null, embeddingDimension: null };
  if (embedding.status !== "ready" || embedding.vector === undefined) throw new Error(embedding.error ?? "Memory embedding generation failed");
  return { embedding: [...embedding.vector], embeddingModel: embedding.model ?? null, embeddingDimension: embedding.dimension ?? null };
};

/** Infrastructure repository used inside an already-open PostgreSQL transaction. */
export type InitialMemorySeed = { readonly id: string; readonly kind: "common-ground" | "self-related"; readonly content: string; readonly occurredAt: Date };

async function recordMemoryRevision(client: MemoryWriteTransaction, agentId: string, memoryId: string, operation: string, options: MemoryWriteOptions = {}, changedAt: Date = new Date()): Promise<void> {
  const row = (await client.select().from(memories).where(and(eq(memories.agentId, agentId), eq(memories.id, memoryId))).limit(1))[0];
  if (row === undefined) return;
  const sourceKind = options.sourceKind;
  const sourceId = options.sourceId ?? options.sourceEventId;
  await client.insert(memoryRevisions).values({
    id: randomUUID(),
    agentId,
    memoryId,
    version: row.version,
    kind: row.kind,
    content: row.content,
    perspective: row.perspective,
    occurredAt: row.occurredAt,
    evidenceEventIds: (row.evidenceEventIds as string[] | null) ?? [],
    evidenceMemoryIds: (row.evidenceMemoryIds as string[] | null) ?? [],
    operation,
    sourceEventId: options.sourceEventId ?? null,
    sourceRunId: options.sourceRunId ?? null,
    sourceKind: sourceKind ?? null,
    sourceId: sourceId ?? null,
    changedAt
  }).onConflictDoNothing({ target: [memoryRevisions.memoryId, memoryRevisions.version] });
}

/** Initialization-only Memory seed. Stable IDs make re-initialization
 * idempotent; acquired Memories are never updated or deleted. */
export async function seedInitialMemories(client: MemoryWriteTransaction, agentId: string, seeds: readonly InitialMemorySeed[]): Promise<number> {
  if (seeds.length === 0) return 0;
  const inserted = await client.insert(memories).values(seeds.map((seed) => ({
    id: seed.id,
    agentId,
    kind: seed.kind,
    content: seed.content,
    occurredAt: seed.occurredAt,
    createdAt: seed.occurredAt,
    perspective: "self" as const,
    evidenceEventIds: [],
    version: 0
  }))).onConflictDoNothing({ target: memories.id }).returning({ id: memories.id });
  for (const row of inserted) await recordMemoryRevision(client, agentId, row.id, "seed");
  return seeds.length;
}

export class MemoryWriteService {
  private readonly client: MemoryWriteTransaction;
  constructor(client: MemoryWriteTransaction | PoolClient, private readonly ids: IdGenerator, private readonly now: () => Date) {
    this.client = "execute" in client ? client : drizzle(client, { schema });
  }

  async apply(agentId: string, rawIntent: MemoryIntent, options: MemoryWriteOptions = {}): Promise<MemoryWriteResult> {
    const intent = MemoryIntentSchema.parse(rawIntent);
    if (intent.evidenceEventIds.length === 0) throw new Error("MemoryIntent requires at least one evidence Event");
    // PostgreSQL-native: serialize Memory mutation attempts for one Agent.
    await this.client.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended('memory-write:' || ${agentId}, 0))`);
    const sourceKind = options.sourceKind ?? (options.sourceEventId === undefined ? undefined : "memory-update");
    const sourceId = options.sourceId ?? options.sourceEventId;
    if (sourceKind !== undefined && sourceId !== undefined && options.intentIndex !== undefined) {
      const existing = (await this.client.select({ operation: memoryMutations.operation, memoryId: memoryMutations.memoryId }).from(memoryMutations).where(and(eq(memoryMutations.agentId, agentId), eq(memoryMutations.sourceKind, sourceKind), eq(memoryMutations.sourceId, sourceId), eq(memoryMutations.intentIndex, options.intentIndex), inArray(memoryMutations.status, ["applied", "no-op"]))).orderBy(desc(memoryMutations.attempt)).limit(1))[0];
      if (existing !== undefined) return { operation: existing.operation as MemoryWriteOperation, ...(existing.memoryId === null ? {} : { memoryId: existing.memoryId }) };
    } else if (options.sourceEventId !== undefined && options.intentIndex !== undefined) {
      const existing = (await this.client.select({ operation: memoryMutations.operation, memoryId: memoryMutations.memoryId }).from(memoryMutations).where(and(eq(memoryMutations.agentId, agentId), eq(memoryMutations.sourceEventId, options.sourceEventId), eq(memoryMutations.intentIndex, options.intentIndex), inArray(memoryMutations.status, ["applied", "no-op"]))).orderBy(desc(memoryMutations.attempt)).limit(1))[0];
      if (existing !== undefined) return { operation: existing.operation as MemoryWriteOperation, ...(existing.memoryId === null ? {} : { memoryId: existing.memoryId }) };
    }
    const candidates: readonly CandidateRow[] = options.candidates === undefined ? (await this.client.select().from(memories).where(eq(memories.agentId, agentId)).orderBy(desc(memories.occurredAt), desc(memories.id)).limit(20)).map((row) => ({ id: row.id, kind: row.kind, content: row.content, version: row.version, evidence_event_ids: row.evidenceEventIds as string[], perspective: row.perspective })) : options.candidates.map((candidate) => ({ ...candidate, version: 0, evidence_event_ids: [] as string[] }));
    const candidate = candidates.find((row) => row.kind === intent.target && sameMemory(row.content, intent.content));
    const embedding = embeddingColumns(options.embedding);
    if (candidate !== undefined) {
      const evidence = mergeMemoryEvidence(candidate.evidence_event_ids, intent.evidenceEventIds);
      const updated = await this.client.update(memories).set({ content: intent.content, evidenceEventIds: evidence, version: sql`${memories.version}+1`, ...embedding, perspective: intent.perspective, updatedAt: new Date() }).where(and(eq(memories.id, candidate.id), eq(memories.agentId, agentId), eq(memories.version, candidate.version))).returning({ version: memories.version });
      if (updated.length === 1) {
        const version = updated[0]?.version;
        if ((options.subjectIds?.length ?? 0) > 0) await this.client.insert(memorySubjects).values((options.subjectIds ?? []).map((subjectId) => ({ memoryId: candidate.id, subjectId }))).onConflictDoNothing();
        await recordMemoryRevision(this.client, agentId, candidate.id, "update", options, this.now());
        await this.#record(agentId, candidate.id, "update", candidate.id, intent.evidenceEventIds, options);
        return { operation: "update", memoryId: candidate.id, ...(version === undefined ? {} : { version }) };
      }
      await this.#record(agentId, candidate.id, "no-op", candidate.id, intent.evidenceEventIds, options);
      return { operation: "no-op", memoryId: candidate.id };
    }
    const id = this.ids.next(); const occurredAt = this.now().toISOString();
    await this.client.insert(memories).values({ id, agentId, kind: intent.target, content: intent.content, occurredAt: new Date(occurredAt), createdAt: new Date(occurredAt), evidenceEventIds: intent.evidenceEventIds, evidenceMemoryIds: [...(options.evidenceMemoryIds ?? [])], version: 0, ...embedding, perspective: intent.perspective });
    if ((options.subjectIds?.length ?? 0) > 0) await this.client.insert(memorySubjects).values((options.subjectIds ?? []).map((subjectId) => ({ memoryId: id, subjectId }))).onConflictDoNothing();
    await recordMemoryRevision(this.client, agentId, id, "create", options, this.now());
    await this.#record(agentId, id, "create", undefined, intent.evidenceEventIds, options);
    return { operation: "create", memoryId: id, version: 0 };
  }

  async reconcile(agentId: string, change: MemoryReconciliationWrite, options: Pick<MemoryWriteOptions, "sourceEventId" | "sourceRunId" | "sourceKind" | "sourceId" | "intentIndex"> & { readonly embedding?: MemoryEmbedding; readonly splitEmbedding?: MemoryEmbedding }): Promise<void> {
    await this.client.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended('memory-write:' || ${agentId}, 0))`);
    const sourceKind = options.sourceKind ?? (options.sourceEventId === undefined ? undefined : "memory-update");
    const sourceId = options.sourceId ?? options.sourceEventId;
    if (sourceKind !== undefined && sourceId !== undefined && options.intentIndex !== undefined) {
      const existing = await this.client.select({ id: memoryMutations.id }).from(memoryMutations).where(and(eq(memoryMutations.agentId, agentId), eq(memoryMutations.sourceKind, sourceKind), eq(memoryMutations.sourceId, sourceId), eq(memoryMutations.intentIndex, options.intentIndex), inArray(memoryMutations.status, ["applied", "no-op"]))).limit(1);
      if (existing[0] !== undefined) return;
    }
    const base = (await this.client.select().from(memories).where(and(eq(memories.agentId, agentId), eq(memories.id, change.memoryId))).limit(1))[0];
    const subjects = base === undefined ? [] : (await this.client.select({ subjectId: memorySubjects.subjectId }).from(memorySubjects).where(eq(memorySubjects.memoryId, base.id))).map(({ subjectId }) => subjectId);
    const row = base === undefined ? undefined : { id: base.id, kind: base.kind, content: base.content, perspective: base.perspective, version: base.version, evidence_event_ids: base.evidenceEventIds as string[], subjects };
    if (row === undefined) throw new Error("Memory reconciliation target was not found");
    if (change.operation === "keep") { await this.#record(agentId, row.id, "no-op", row.id, change.evidenceEventIds, options); return; }
    if (row.kind === "episodic") throw new Error("Episodic Memory cannot be reconciled");
    if (change.evidenceEventIds.length === 0) throw new Error("Memory reconciliation requires Event evidence");
    if (change.operation === "update") {
      if (change.content === undefined) throw new Error("Memory reconciliation update requires content");
      await this.client.update(memories).set({ content: change.content, evidenceEventIds: mergeMemoryEvidence(row.evidence_event_ids, change.evidenceEventIds), ...embeddingColumns(options.embedding), version: sql`${memories.version}+1`, updatedAt: new Date() }).where(and(eq(memories.agentId, agentId), eq(memories.id, row.id)));
      await recordMemoryRevision(this.client, agentId, row.id, "update", options as MemoryWriteOptions, this.now());
      await this.#record(agentId, row.id, "update", row.id, change.evidenceEventIds, options); return;
    }
    if (change.split === undefined || change.split.length !== 2) throw new Error("Memory reconciliation split requires two parts");
    const [retained, derived] = change.split;
    if (retained === undefined || derived === undefined) throw new Error("Memory reconciliation split requires two parts");
    await this.client.update(memories).set({ content: retained.content, evidenceEventIds: mergeMemoryEvidence(row.evidence_event_ids, change.evidenceEventIds), ...embeddingColumns(options.embedding), version: sql`${memories.version}+1`, updatedAt: new Date() }).where(and(eq(memories.agentId, agentId), eq(memories.id, row.id)));
    await recordMemoryRevision(this.client, agentId, row.id, "split", options as MemoryWriteOptions, this.now());
    await this.#record(agentId, row.id, "update", row.id, change.evidenceEventIds, options);
    await this.apply(agentId, { content: derived.content, evidenceEventIds: [...change.evidenceEventIds], target: row.kind as MemoryIntent["target"], perspective: row.perspective as MemoryIntent["perspective"] }, { ...options, ...(options.splitEmbedding === undefined ? {} : { embedding: options.splitEmbedding }), intentIndex: -((options.intentIndex ?? 0) + 1), subjectIds: [...row.subjects], evidenceMemoryIds: [row.id], candidates: [] });
  }

  async #record(agentId: string, memoryId: string | undefined, operation: MemoryWriteOperation, candidateMemoryId: string | undefined, evidenceEventIds: readonly string[], options: MemoryWriteOptions): Promise<void> {
    const sourceKind = options.sourceKind ?? (options.sourceEventId === undefined ? undefined : "memory-update");
    const sourceId = options.sourceId ?? options.sourceEventId;
    const idempotencyKey = sourceKind === undefined || sourceId === undefined || options.intentIndex === undefined ? undefined : `${agentId}:${sourceKind}:${sourceId}:${String(options.intentIndex)}`;
    const candidateMemoryIds = [...new Set([...(options.candidates?.map(({ id }) => id) ?? []), ...(candidateMemoryId === undefined ? [] : [candidateMemoryId])])];
    const attemptRow = sourceKind === undefined || sourceId === undefined || options.intentIndex === undefined ? undefined : (await this.client.select({ attempt: sql<number>`coalesce(max(${memoryMutations.attempt}),0)+1` }).from(memoryMutations).where(and(eq(memoryMutations.agentId, agentId), eq(memoryMutations.sourceKind, sourceKind), eq(memoryMutations.sourceId, sourceId), eq(memoryMutations.intentIndex, options.intentIndex))))[0];
    const attempt = attemptRow?.attempt ?? 1;
    await this.client.insert(memoryMutations).values({ id: randomUUID(), agentId, memoryId: memoryId ?? null, operation, candidateMemoryId: candidateMemoryId ?? null, candidateMemoryIds, sourceEventId: options.sourceEventId ?? null, sourceRunId: options.sourceRunId ?? null, sourceKind: sourceKind ?? null, sourceId: sourceId ?? null, intentIndex: options.intentIndex ?? null, attempt, evidenceEventIds, evidenceMemoryIds: options.evidenceMemoryIds ?? [], status: operation === "no-op" ? "no-op" : "applied", idempotencyKey: idempotencyKey ?? null, appliedAt: this.now() });
  }
}
