import { eq } from "drizzle-orm";

import { assignTopicCluster } from "../../application/topic-cluster-assignment.js";
import type { PersonTopicClusterRepository } from "../../application/person-model.js";
import type { RuntimeDatabase } from "./runtime-database.js";
import { memories, memorySubjects } from "./schema.js";

export class PostgresMemoryTopicAssignmentService {
  constructor(
    private readonly database: RuntimeDatabase,
    private readonly clusters: PersonTopicClusterRepository,
    private readonly assignThreshold = 0.8
  ) {}

  async assignNewMemory(memoryId: string): Promise<number> {
    const memory = (await this.database.db.select({ id: memories.id, agentId: memories.agentId, embedding: memories.embedding, embeddingModel: memories.embeddingModel, embeddingDimension: memories.embeddingDimension, embeddingStatus: memories.embeddingStatus }).from(memories).where(eq(memories.id, memoryId)).limit(1))[0];
    if (memory === undefined || memory.embeddingStatus !== "ready" || memory.embedding === null || memory.embeddingModel === null || memory.embeddingDimension === null) return 0;
    const subjects = (await this.database.db.select({ subjectId: memorySubjects.subjectId }).from(memorySubjects).where(eq(memorySubjects.memoryId, memoryId))).map(({ subjectId }) => subjectId).filter((subjectId) => subjectId !== memory.agentId);
    let assigned = 0;
    for (const subjectId of subjects) {
      const existingAssignments = await this.clusters.listAssignments(memory.agentId, subjectId);
      if (existingAssignments.some((assignment) => assignment.memoryId === memoryId)) continue;
      const decision = assignTopicCluster({
        observerAgentId: memory.agentId,
        subjectId,
        embedding: Array.from(memory.embedding),
        embeddingModel: memory.embeddingModel,
        embeddingDimension: memory.embeddingDimension,
        clusters: await this.clusters.listClusters(memory.agentId, subjectId),
        newClusterId: `topic:${memoryId}`,
        assignThreshold: this.assignThreshold
      });
      await this.clusters.upsertCluster(decision.cluster);
      await this.clusters.upsertAssignment({ observerAgentId: memory.agentId, subjectId, memoryId, clusterId: decision.cluster.clusterId });
      assigned += 1;
    }
    return assigned;
  }
}
