import { and, eq, inArray, isNull, notInArray, sql } from "drizzle-orm";

import { ConcernSchema, DomainError, type Concern } from "../../domain/contracts.js";
import type { RuntimeDatabase } from "./runtime-database.js";
import { concerns } from "./schema.js";

type ConcernClient = RuntimeDatabase["db"] | Parameters<Parameters<RuntimeDatabase["transaction"]>[0]>[0];

export class ConcernRepository {
  constructor(private readonly client: ConcernClient) {}

  async list(agentId: string, includeDeleted = false): Promise<readonly Concern[]> {
    const rows = await this.client.select().from(concerns).where(and(
      eq(concerns.agentId, agentId),
      includeDeleted ? undefined : isNull(concerns.deletedAt)
    )).orderBy(concerns.createdAt, concerns.id);
    return rows.map((row) => ConcernSchema.parse({
      id: row.id,
      focus: row.focus,
      motiveKinds: row.motiveKinds,
      status: row.status
    }));
  }

  /** Replaces the visible Concern set while retaining removed rows as audit history. */
  async replace(agentId: string, values: unknown, at = new Date()): Promise<readonly Concern[]> {
    const parsed = ConcernSchema.array().parse(values);
    const ids = parsed.map(({ id }) => id);
    const nextActiveIds = parsed.filter(({ status }) => status === "active").map(({ id }) => id);
    // PostgreSQL checks the partial one-active index on every row write.  Make
    // an outgoing active Concern inactive before inserting its successor, even
    // though the complete replacement below is one enclosing transaction.
    await this.client.update(concerns).set({ status: "inactive", updatedAt: at, version: sql`${concerns.version}+1` }).where(and(
      eq(concerns.agentId, agentId),
      eq(concerns.status, "active"),
      isNull(concerns.deletedAt),
      nextActiveIds.length === 0 ? undefined : notInArray(concerns.id, nextActiveIds)
    ));
    if (ids.length > 0) {
      const owners = await this.client.select({ id: concerns.id, agentId: concerns.agentId, focus: concerns.focus, status: concerns.status }).from(concerns).where(inArray(concerns.id, ids));
      const foreign = owners.find((row) => row.agentId !== agentId);
      if (foreign !== undefined) throw new DomainError("CONFLICT", `Concern belongs to another Agent: ${foreign.id}`);
      const existing = new Map(owners.map((row) => [row.id, row]));
      for (const concern of parsed) {
        const previous = existing.get(concern.id);
        const invalidateEmbedding = previous !== undefined && (previous.focus !== concern.focus || previous.status !== concern.status);
        await this.client.insert(concerns).values({
          id: concern.id,
          agentId,
          focus: concern.focus,
          motiveKinds: concern.motiveKinds,
          status: concern.status,
          deletedAt: null,
          updatedAt: at
        }).onConflictDoUpdate({ target: concerns.id, set: {
          focus: concern.focus,
          motiveKinds: concern.motiveKinds,
          status: concern.status,
          version: sql`${concerns.version}+1`,
          deletedAt: null,
          updatedAt: at,
          ...(invalidateEmbedding ? {
            embedding: null,
            embeddingModel: null,
            embeddingDimension: null,
            embeddingStatus: "pending",
            embeddingError: null,
            embeddingLastAttemptAt: null
          } : {})
        } });
      }
    }
    await this.client.update(concerns).set({ deletedAt: at, updatedAt: at, version: sql`${concerns.version}+1` }).where(and(
      eq(concerns.agentId, agentId),
      isNull(concerns.deletedAt),
      ids.length === 0 ? undefined : notInArray(concerns.id, ids)
    ));
    return parsed;
  }

  /** Upserts only the supplied Concerns. It never deactivates or deletes other Concerns. */
  async upsert(agentId: string, values: unknown, at = new Date()): Promise<readonly Concern[]> {
    const parsed = ConcernSchema.array().parse(values);
    if (parsed.length === 0) return parsed;
    const ids = parsed.map(({ id }) => id);
    const owners = await this.client.select({ id: concerns.id, agentId: concerns.agentId, focus: concerns.focus, status: concerns.status }).from(concerns).where(inArray(concerns.id, ids));
    const foreign = owners.find((row) => row.agentId !== agentId);
    if (foreign !== undefined) throw new DomainError("CONFLICT", `Concern belongs to another Agent: ${foreign.id}`);
    const existing = new Map(owners.map((row) => [row.id, row]));
    for (const concern of parsed) {
      const previous = existing.get(concern.id);
      if (previous?.status === "active" && concern.status === "inactive") throw new DomainError("CONFLICT", "Concern deactivation must use ConcernLifecycle.deactivate");
      const invalidateEmbedding = previous !== undefined && (previous.focus !== concern.focus || previous.status !== concern.status);
      await this.client.insert(concerns).values({
        id: concern.id,
        agentId,
        focus: concern.focus,
        motiveKinds: concern.motiveKinds,
        status: concern.status,
        deletedAt: null,
        updatedAt: at
      }).onConflictDoUpdate({ target: concerns.id, set: {
        focus: concern.focus,
        motiveKinds: concern.motiveKinds,
        status: concern.status,
        version: sql`${concerns.version}+1`,
        deletedAt: null,
        updatedAt: at,
        ...(invalidateEmbedding ? {
          embedding: null,
          embeddingModel: null,
          embeddingDimension: null,
          embeddingStatus: "pending",
          embeddingError: null,
          embeddingLastAttemptAt: null
        } : {})
      } });
    }
    return parsed;
  }

  async markDeleted(agentId: string, ids: readonly string[], at = new Date()): Promise<void> {
    if (ids.length === 0) return;
    await this.client.update(concerns).set({ deletedAt: at, updatedAt: at, version: sql`${concerns.version}+1` }).where(and(
      eq(concerns.agentId, agentId), inArray(concerns.id, [...ids]), isNull(concerns.deletedAt)
    ));
  }
}
