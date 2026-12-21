import { randomUUID } from "node:crypto";
import { and, asc, eq } from "drizzle-orm";

import type { RuntimeDatabase } from "./runtime-database.js";
import { personModelAspectHistories } from "./schema.js";

export type PersonModelAspectHistoryInput = {
  readonly agentId: string;
  readonly personModelId: string;
  readonly subjectId: string;
  readonly aspect: string;
  readonly operation: string;
  readonly beforeSummary?: string | undefined;
  readonly afterSummary?: string | undefined;
  readonly evidenceMemoryIds?: readonly string[] | undefined;
  readonly evidenceEventIds?: readonly string[] | undefined;
  readonly sourceReflectionId?: string | undefined;
  readonly sourceKind: string;
  readonly changedAt: Date;
};

type PersonModelAspectHistoryWriter = Pick<RuntimeDatabase["db"], "insert">;

/** Append one provenance record for a person_model aspect change. */
export async function recordPersonModelAspectHistory(client: PersonModelAspectHistoryWriter, input: PersonModelAspectHistoryInput): Promise<void> {
  await client.insert(personModelAspectHistories).values({
    id: randomUUID(),
    agentId: input.agentId,
    personModelId: input.personModelId,
    subjectId: input.subjectId,
    aspect: input.aspect,
    operation: input.operation,
    beforeSummary: input.beforeSummary ?? null,
    afterSummary: input.afterSummary ?? null,
    evidenceMemoryIds: [...(input.evidenceMemoryIds ?? [])],
    evidenceEventIds: [...(input.evidenceEventIds ?? [])],
    sourceReflectionId: input.sourceReflectionId ?? null,
    sourceKind: input.sourceKind,
    changedAt: input.changedAt
  });
}

export type PersonModelAspectHistoryRecord = {
  readonly id: string;
  readonly agentId: string;
  readonly personModelId: string;
  readonly subjectId: string;
  readonly aspect: string;
  readonly operation: string;
  readonly beforeSummary: string | null;
  readonly afterSummary: string | null;
  readonly evidenceMemoryIds: readonly string[];
  readonly evidenceEventIds: readonly string[];
  readonly sourceReflectionId: string | null;
  readonly sourceKind: string;
  readonly changedAt: string;
};

/** Read-only access to the append-only person_model aspect history. */
export class PostgresPersonModelHistoryRepository {
  constructor(private readonly database: RuntimeDatabase) {}

  async list(agentId: string, subjectId?: string): Promise<readonly PersonModelAspectHistoryRecord[]> {
    const rows = await this.database.db.select().from(personModelAspectHistories).where(and(
      eq(personModelAspectHistories.agentId, agentId),
      ...(subjectId === undefined ? [] : [eq(personModelAspectHistories.subjectId, subjectId)])
    )).orderBy(asc(personModelAspectHistories.subjectId), asc(personModelAspectHistories.aspect), asc(personModelAspectHistories.changedAt));
    return rows.map((row) => ({
      id: row.id,
      agentId: row.agentId,
      personModelId: row.personModelId,
      subjectId: row.subjectId,
      aspect: row.aspect,
      operation: row.operation,
      beforeSummary: row.beforeSummary,
      afterSummary: row.afterSummary,
      evidenceMemoryIds: (row.evidenceMemoryIds as string[] | null) ?? [],
      evidenceEventIds: (row.evidenceEventIds as string[] | null) ?? [],
      sourceReflectionId: row.sourceReflectionId,
      sourceKind: row.sourceKind,
      changedAt: row.changedAt.toISOString()
    }));
  }
}
