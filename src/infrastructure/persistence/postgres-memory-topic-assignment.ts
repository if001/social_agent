import { and, eq, sql } from "drizzle-orm";

import { assignTopicCluster } from "../../application/topic-cluster-assignment.js";
import { DomainError } from "../../domain/contracts.js";
import type { RuntimeDatabase } from "./runtime-database.js";
import { agents, memories, memorySubjects, personTopicAssignments, personTopicClusters } from "./schema.js";

export class PostgresMemoryTopicAssignmentService {
  constructor(
    private readonly database: RuntimeDatabase,
    private readonly assignThreshold = 0.8
  ) {}

  async assignPending(agentId?: string, limit = 100): Promise<number> {
    const rows = await this.database.native.query<{ id: string }>(`SELECT DISTINCT m.id FROM app.memories m JOIN app.memory_subjects ms ON ms.memory_id=m.id LEFT JOIN app.person_topic_assignments a ON a.observer_agent_id=m.agent_id AND a.subject_id=ms.subject_id AND a.memory_id=m.id WHERE m.embedding_status='ready' AND m.embedding IS NOT NULL AND m.embedding_model IS NOT NULL AND m.embedding_dimension IS NOT NULL AND ms.subject_id<>m.agent_id AND a.memory_id IS NULL AND ($1::text IS NULL OR m.agent_id=$1) ORDER BY m.id LIMIT $2`, [agentId ?? null, Math.max(1, Math.min(limit, 500))]);
    let assigned = 0;
    for (const { id } of rows.rows) assigned += await this.assignNewMemory(id);
    return assigned;
  }

  async assignNewMemory(memoryId: string): Promise<number> {
    const memory = (await this.database.db.select({ id: memories.id, agentId: memories.agentId, embedding: memories.embedding, embeddingModel: memories.embeddingModel, embeddingDimension: memories.embeddingDimension, embeddingStatus: memories.embeddingStatus }).from(memories).where(eq(memories.id, memoryId)).limit(1))[0];
    if (memory === undefined || memory.embeddingStatus !== "ready" || memory.embedding === null || memory.embeddingModel === null || memory.embeddingDimension === null) return 0;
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
        await client.insert(personTopicAssignments).values({ observerAgentId: memory.agentId, subjectId, memoryId, clusterId: decision.cluster.clusterId, assignedAt: at });
        return true;
      });
      if (didAssign) assigned += 1;
    }
    return assigned;
  }
}
