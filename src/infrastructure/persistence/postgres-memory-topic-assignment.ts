import { and, asc, eq, isNotNull, isNull, ne, sql } from "drizzle-orm";

import { assignTopicCluster, mergeTopicClusters } from "../../application/topic-cluster-assignment.js";
import { DomainError } from "../../domain/contracts.js";
import type { RuntimeDatabase } from "./runtime-database.js";
import { agents, memories, memorySubjects, personTopicAssignments, personTopicClusters } from "./schema.js";

const normalize = (values: readonly number[]): number[] => { const norm = Math.hypot(...values); return norm === 0 ? [...values] : values.map((value) => value / norm); };

export class PostgresMemoryTopicAssignmentService {
  constructor(
    private readonly database: RuntimeDatabase,
    private readonly assignThreshold = 0.8,
    private readonly mergeThreshold = 0.75
  ) {
    if (mergeThreshold > assignThreshold) throw new Error("mergeThreshold must be less than or equal to assignThreshold");
  }

  async assignPending(agentId?: string, limit = 100): Promise<number> {
    const rows = await this.database.db.selectDistinct({ id: memories.id }).from(memories)
      .innerJoin(memorySubjects, eq(memorySubjects.memoryId, memories.id))
      .leftJoin(personTopicAssignments, and(eq(personTopicAssignments.observerAgentId, memories.agentId), eq(personTopicAssignments.subjectId, memorySubjects.subjectId), eq(personTopicAssignments.memoryId, memories.id)))
      .where(and(isNotNull(memories.embedding), isNotNull(memories.embeddingModel), isNotNull(memories.embeddingDimension), ne(memorySubjects.subjectId, memories.agentId), isNull(personTopicAssignments.memoryId), agentId === undefined ? undefined : eq(memories.agentId, agentId)))
      .orderBy(asc(memories.id))
      .limit(Math.max(1, Math.min(limit, 500)));
    let assigned = 0;
    for (const { id } of rows) {
      try { assigned += await this.assignNewMemory(id); } catch { /* Leave the failing memory unassigned for a later retry. */ }
    }
    return assigned;
  }

  async reassignMemory(memoryId: string): Promise<number> {
    const memory = (await this.database.db.select({ id: memories.id, agentId: memories.agentId }).from(memories).where(eq(memories.id, memoryId)).limit(1))[0];
    if (memory === undefined) return 0;
    const subjects = (await this.database.db.select({ subjectId: memorySubjects.subjectId }).from(memorySubjects).where(eq(memorySubjects.memoryId, memoryId))).map(({ subjectId }) => subjectId).filter((subjectId) => subjectId !== memory.agentId);
    for (const subjectId of subjects) {
      await this.database.transaction(async (client) => {
        await client.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended('person-topic:' || ${memory.agentId} || ':' || ${subjectId}, 0))`);
        const previous = (await client.select({ clusterId: personTopicAssignments.clusterId }).from(personTopicAssignments).where(and(eq(personTopicAssignments.observerAgentId, memory.agentId), eq(personTopicAssignments.subjectId, subjectId), eq(personTopicAssignments.memoryId, memoryId))).limit(1))[0];
        if (previous === undefined) return;
        await client.delete(personTopicAssignments).where(and(eq(personTopicAssignments.observerAgentId, memory.agentId), eq(personTopicAssignments.subjectId, subjectId), eq(personTopicAssignments.memoryId, memoryId)));
        const rows = await client.select({ embedding: memories.embedding }).from(personTopicAssignments).innerJoin(memories, eq(memories.id, personTopicAssignments.memoryId)).where(and(eq(personTopicAssignments.observerAgentId, memory.agentId), eq(personTopicAssignments.subjectId, subjectId), eq(personTopicAssignments.clusterId, previous.clusterId)));
        const vectors = rows.flatMap(({ embedding }) => embedding === null ? [] : [normalize(Array.from(embedding))]);
        if (vectors.length === 0) {
          await client.delete(personTopicClusters).where(and(eq(personTopicClusters.observerAgentId, memory.agentId), eq(personTopicClusters.subjectId, subjectId), eq(personTopicClusters.clusterId, previous.clusterId)));
          return;
        }
        const centroid = Array.from({ length: vectors[0]?.length ?? 0 }, (_, index) => vectors.reduce((sum, vector) => sum + (vector[index] ?? 0), 0) / vectors.length);
        await client.update(personTopicClusters).set({ centroid, size: vectors.length, updatedAt: new Date() }).where(and(eq(personTopicClusters.observerAgentId, memory.agentId), eq(personTopicClusters.subjectId, subjectId), eq(personTopicClusters.clusterId, previous.clusterId)));
      });
    }
    return this.assignNewMemory(memoryId);
  }

  async assignNewMemory(memoryId: string): Promise<number> {
    const memory = (await this.database.db.select({ id: memories.id, agentId: memories.agentId, embedding: memories.embedding, embeddingModel: memories.embeddingModel, embeddingDimension: memories.embeddingDimension }).from(memories).where(eq(memories.id, memoryId)).limit(1))[0];
    if (memory === undefined || memory.embedding === null || memory.embeddingModel === null || memory.embeddingDimension === null) return 0;
    const embedding = Array.from(memory.embedding);
    const embeddingModel = memory.embeddingModel;
    const embeddingDimension = memory.embeddingDimension;
    const subjects = (await this.database.db.select({ subjectId: memorySubjects.subjectId }).from(memorySubjects).where(eq(memorySubjects.memoryId, memoryId))).map(({ subjectId }) => subjectId).filter((subjectId) => subjectId !== memory.agentId);
    let assigned = 0;
    for (const subjectId of subjects) {
      const didAssign = await this.database.transaction(async (client) => {
        if (subjectId !== "user-main") {
          const subject = (await client.select({ id: agents.id }).from(agents).where(eq(agents.id, subjectId)).limit(1))[0];
          if (subject === undefined) throw new DomainError("VALIDATION", `Unknown subject_id: ${subjectId}`);
        }
        await client.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended('person-topic:' || ${memory.agentId} || ':' || ${subjectId}, 0))`);
        const existing = (await client.select({ memoryId: personTopicAssignments.memoryId }).from(personTopicAssignments).where(and(eq(personTopicAssignments.observerAgentId, memory.agentId), eq(personTopicAssignments.subjectId, subjectId), eq(personTopicAssignments.memoryId, memoryId))).limit(1))[0];
        if (existing !== undefined) return false;
        const clusterRows = await client.select().from(personTopicClusters).where(and(eq(personTopicClusters.observerAgentId, memory.agentId), eq(personTopicClusters.subjectId, subjectId)));
        const clusters = clusterRows.map((row) => ({ observerAgentId: row.observerAgentId, subjectId: row.subjectId, clusterId: row.clusterId, ...(row.centroid === null ? {} : { centroid: row.centroid }), ...(row.embeddingModel === null ? {} : { embeddingModel: row.embeddingModel }), ...(row.embeddingDimension === null ? {} : { embeddingDimension: row.embeddingDimension }), size: row.size }));
        const decision = assignTopicCluster({
          observerAgentId: memory.agentId,
          subjectId,
          embedding,
          embeddingModel,
          embeddingDimension,
          clusters,
          newClusterId: `topic:${memoryId}`,
          assignThreshold: this.assignThreshold
        });
        const at = new Date();
        await client.insert(personTopicClusters).values({ observerAgentId: decision.cluster.observerAgentId, subjectId: decision.cluster.subjectId, clusterId: decision.cluster.clusterId, centroid: decision.cluster.centroid === undefined ? null : [...decision.cluster.centroid], embeddingModel: decision.cluster.embeddingModel ?? null, embeddingDimension: decision.cluster.embeddingDimension ?? null, size: decision.cluster.size, updatedAt: at })
          .onConflictDoUpdate({ target: [personTopicClusters.observerAgentId, personTopicClusters.subjectId, personTopicClusters.clusterId], set: { centroid: decision.cluster.centroid === undefined ? null : [...decision.cluster.centroid], embeddingModel: decision.cluster.embeddingModel ?? null, embeddingDimension: decision.cluster.embeddingDimension ?? null, size: decision.cluster.size, updatedAt: at } });
        const allClusters = await client.select().from(personTopicClusters).where(and(eq(personTopicClusters.observerAgentId, memory.agentId), eq(personTopicClusters.subjectId, subjectId)));
        const parsedClusters = allClusters.map((row) => ({ observerAgentId: row.observerAgentId, subjectId: row.subjectId, clusterId: row.clusterId, ...(row.centroid === null ? {} : { centroid: row.centroid }), ...(row.embeddingModel === null ? {} : { embeddingModel: row.embeddingModel }), ...(row.embeddingDimension === null ? {} : { embeddingDimension: row.embeddingDimension }), size: row.size }));
        const merged = mergeTopicClusters({ clusters: parsedClusters, currentClusterId: decision.cluster.clusterId, mergeThreshold: this.mergeThreshold });
        for (const mergedClusterId of merged.mergedClusterIds) {
          await client.update(personTopicAssignments).set({ clusterId: merged.cluster.clusterId }).where(and(eq(personTopicAssignments.observerAgentId, memory.agentId), eq(personTopicAssignments.subjectId, subjectId), eq(personTopicAssignments.clusterId, mergedClusterId)));
          await client.delete(personTopicClusters).where(and(eq(personTopicClusters.observerAgentId, memory.agentId), eq(personTopicClusters.subjectId, subjectId), eq(personTopicClusters.clusterId, mergedClusterId)));
        }
        if (merged.mergedClusterIds.length > 0) await client.update(personTopicClusters).set({ centroid: merged.cluster.centroid === undefined ? null : [...merged.cluster.centroid], size: merged.cluster.size, updatedAt: at }).where(and(eq(personTopicClusters.observerAgentId, memory.agentId), eq(personTopicClusters.subjectId, subjectId), eq(personTopicClusters.clusterId, merged.cluster.clusterId)));
        await client.insert(personTopicAssignments).values({ observerAgentId: memory.agentId, subjectId, memoryId, clusterId: merged.cluster.clusterId, assignedAt: at });
        return true;
      });
      if (didAssign) assigned += 1;
    }
    return assigned;
  }
}
