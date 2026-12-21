import { and, asc, eq } from "drizzle-orm";

import type { RuntimeDatabase } from "./runtime-database.js";
import { memoryRevisions } from "./schema.js";

export type MemoryRevisionRecord = {
  readonly id: string;
  readonly agentId: string;
  readonly memoryId: string;
  readonly version: number;
  readonly kind: string;
  readonly content: string;
  readonly perspective: string;
  readonly occurredAt: string;
  readonly evidenceEventIds: readonly string[];
  readonly evidenceMemoryIds: readonly string[];
  readonly operation: string;
  readonly sourceEventId: string | null;
  readonly sourceRunId: string | null;
  readonly sourceKind: string | null;
  readonly sourceId: string | null;
  readonly changedAt: string;
};

/** Read-only access to the append-only Memory history. */
export class PostgresMemoryHistoryRepository {
  constructor(private readonly database: RuntimeDatabase) {}

  async list(agentId: string, memoryId?: string): Promise<readonly MemoryRevisionRecord[]> {
    const rows = await this.database.db.select().from(memoryRevisions).where(and(
      eq(memoryRevisions.agentId, agentId),
      ...(memoryId === undefined ? [] : [eq(memoryRevisions.memoryId, memoryId)])
    )).orderBy(asc(memoryRevisions.memoryId), asc(memoryRevisions.version), asc(memoryRevisions.changedAt));
    return rows.map((row) => ({
      id: row.id,
      agentId: row.agentId,
      memoryId: row.memoryId,
      version: row.version,
      kind: row.kind,
      content: row.content,
      perspective: row.perspective,
      occurredAt: row.occurredAt.toISOString(),
      evidenceEventIds: (row.evidenceEventIds as string[] | null) ?? [],
      evidenceMemoryIds: (row.evidenceMemoryIds as string[] | null) ?? [],
      operation: row.operation,
      sourceEventId: row.sourceEventId,
      sourceRunId: row.sourceRunId,
      sourceKind: row.sourceKind,
      sourceId: row.sourceId,
      changedAt: row.changedAt.toISOString()
    }));
  }
}
