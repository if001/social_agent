import type { Pool } from "pg";
import { and, eq, inArray } from "drizzle-orm";

import type { RelevantMemoryQuery } from "../../application/memory-query.js";
import type { MemoryRepository } from "../../application/ports.js";
import type { Memory, MemoryRetrievalTrace, RetrievalSignal } from "../../domain/contracts.js";
import { PostgresRetrievalService } from "./postgres-retrieval-service.js";
import { createRuntimeDatabase, type RuntimeDatabase } from "./runtime-database.js";
import { memories, memorySubjects } from "./schema.js";

export type RetrievalFilter = { readonly occurredAfter?: Date };
export type MemoryRetrievalResult = { readonly memories: readonly Memory[]; readonly trace: readonly MemoryRetrievalTrace[] };

export class PostgresMemoryRetriever implements MemoryRepository {
  private readonly service: PostgresRetrievalService;
  private readonly database: RuntimeDatabase;
  constructor(pool: Pool) { this.database = createRuntimeDatabase(pool); this.service = new PostgresRetrievalService(pool); }
  async list(agentId: string): Promise<readonly Memory[]> { return (await this.retrieve(agentId, { text: "", keywords: [], subjectIds: [], kinds: ["episodic", "semantic", "self-related", "common-ground"] }, [], 100)).memories; }
  async retrieve(agentId: string, query: RelevantMemoryQuery, embedding: readonly number[], limit: number, filter: RetrievalFilter = {}): Promise<MemoryRetrievalResult> {
    if (limit <= 0) return { memories: [], trace: [] };
    const candidates = await this.service.retrieve({
      agentId,
      query: query.text,
      keywords: query.keywords,
      embedding,
      scope: "conversation",
      kinds: query.kinds,
      subjectIds: query.subjectIds,
      ...(filter.occurredAfter === undefined ? {} : { occurredAfter: filter.occurredAfter.toISOString() }),
      limit: Math.max(limit * 4, 24),
      includeHistory: true,
      historyLimit: 2
    });
    if (candidates.length === 0) return { memories: [], trace: [] };
    const rows = await this.database.db.select({ id: memories.id, agentId: memories.agentId, kind: memories.kind, content: memories.content, occurredAt: memories.occurredAt, createdAt: memories.createdAt, evidenceEventIds: memories.evidenceEventIds }).from(memories).where(and(eq(memories.agentId, agentId), inArray(memories.id, candidates.map(({ id }) => id))));
    const byId = new Map(rows.map((row) => [row.id, row]));
    const subjectRows = rows.length === 0 ? [] : await this.database.db.select({ memoryId: memorySubjects.memoryId, subjectId: memorySubjects.subjectId }).from(memorySubjects).where(inArray(memorySubjects.memoryId, rows.map(({ id }) => id)));
    const subjectsByMemory = new Map<string, string[]>();
    for (const subject of subjectRows) subjectsByMemory.set(subject.memoryId, [...(subjectsByMemory.get(subject.memoryId) ?? []), subject.subjectId]);
    const ranked = candidates.flatMap((candidate) => {
      const row = byId.get(candidate.id);
      const matchedBy: RetrievalSignal[] = candidate.matchedBy;
      if (candidate.historical === true) {
        const memory: Memory = { id: candidate.id, agentId, kind: candidate.kind as Memory["kind"], content: candidate.content, occurredAt: candidate.occurredAt, createdAt: row?.createdAt.toISOString() ?? candidate.occurredAt, relatedSubjectIds: subjectsByMemory.get(candidate.id) ?? [], evidenceEventIds: [], ...(candidate.version === undefined ? {} : { version: candidate.version }), ...(candidate.changedAt === undefined ? {} : { changedAt: candidate.changedAt }), historical: true };
        return [{ memory, matchedBy, finalRank: candidate.finalRank }];
      }
      if (row === undefined) return [];
      const memory: Memory = { id: row.id, agentId: row.agentId, kind: row.kind as Memory["kind"], content: row.content, occurredAt: row.occurredAt.toISOString(), createdAt: row.createdAt.toISOString(), relatedSubjectIds: subjectsByMemory.get(row.id) ?? [], evidenceEventIds: row.evidenceEventIds as string[] };
      return [{ memory, matchedBy, finalRank: candidate.finalRank }];
    });
    const selectedKeys = new Set<string>();
    const selectedCurrentIds = new Set<string>();
    const keyOf = (memory: Memory): string => memory.historical === true ? `${memory.id}:${String(memory.version)}` : memory.id;
    for (const kind of query.kinds) {
      const candidate = ranked.find(({ memory, matchedBy }) => memory.historical !== true && memory.kind === kind && matchedBy.some((signal) => signal !== "recency"));
      if (candidate !== undefined && selectedCurrentIds.size < limit) { selectedKeys.add(keyOf(candidate.memory)); selectedCurrentIds.add(candidate.memory.id); }
    }
    for (const candidate of ranked) if (candidate.memory.historical !== true && selectedCurrentIds.size < limit) { selectedKeys.add(keyOf(candidate.memory)); selectedCurrentIds.add(candidate.memory.id); }
    for (const candidate of ranked) if (candidate.memory.historical === true) selectedKeys.add(keyOf(candidate.memory));
    const selectedMemories = ranked.filter(({ memory }) => selectedKeys.has(keyOf(memory))).map(({ memory }) => memory);
    const trace = ranked.map(({ memory, matchedBy, finalRank }): MemoryRetrievalTrace => ({ memoryId: memory.id, finalRank, matchedBy, kind: memory.kind, selected: selectedKeys.has(keyOf(memory)), ...(memory.historical === true ? { historical: true } : {}), ...(memory.version === undefined ? {} : { version: memory.version }), ...(selectedKeys.has(keyOf(memory)) ? {} : { exclusionReason: finalRank <= limit ? "category-diversity" : "rank-limit" }) }));
    return { memories: selectedMemories, trace };
  }
}
