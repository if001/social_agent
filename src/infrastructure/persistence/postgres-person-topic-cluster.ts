import { and, asc, eq } from "drizzle-orm";

import type { PersonTopicClusterRepository } from "../../application/person-model.js";
import { DomainError, PersonTopicAssignmentSchema, PersonTopicClusterSchema, type PersonTopicAssignment, type PersonTopicCluster } from "../../domain/contracts.js";
import type { RuntimeDatabase } from "./runtime-database.js";
import { agents, personTopicAssignments, personTopicClusters } from "./schema.js";

export class PostgresPersonTopicClusterRepository implements PersonTopicClusterRepository {
  constructor(private readonly database: RuntimeDatabase) {}

  async listClusters(observerAgentId: string, subjectId: string): Promise<readonly PersonTopicCluster[]> {
    const rows = await this.database.db.select().from(personTopicClusters).where(and(eq(personTopicClusters.observerAgentId, observerAgentId), eq(personTopicClusters.subjectId, subjectId))).orderBy(asc(personTopicClusters.clusterId));
    return rows.map((row) => PersonTopicClusterSchema.parse({ observerAgentId: row.observerAgentId, subjectId: row.subjectId, clusterId: row.clusterId, ...(row.centroid === null ? {} : { centroid: row.centroid }), ...(row.embeddingModel === null ? {} : { embeddingModel: row.embeddingModel }), ...(row.embeddingDimension === null ? {} : { embeddingDimension: row.embeddingDimension }), size: row.size }));
  }

  async listAssignments(observerAgentId: string, subjectId: string): Promise<readonly PersonTopicAssignment[]> {
    const rows = await this.database.db.select().from(personTopicAssignments).where(and(eq(personTopicAssignments.observerAgentId, observerAgentId), eq(personTopicAssignments.subjectId, subjectId)));
    return rows.map((row) => PersonTopicAssignmentSchema.parse({ observerAgentId: row.observerAgentId, subjectId: row.subjectId, memoryId: row.memoryId, clusterId: row.clusterId }));
  }

  async upsertCluster(cluster: PersonTopicCluster): Promise<void> {
    await this.#validateSubject(cluster.subjectId);
    const value = PersonTopicClusterSchema.parse(cluster);
    const at = new Date();
    await this.database.db.insert(personTopicClusters).values({ observerAgentId: value.observerAgentId, subjectId: value.subjectId, clusterId: value.clusterId, centroid: value.centroid === undefined ? null : [...value.centroid], embeddingModel: value.embeddingModel ?? null, embeddingDimension: value.embeddingDimension ?? null, size: value.size, updatedAt: at })
      .onConflictDoUpdate({ target: [personTopicClusters.observerAgentId, personTopicClusters.subjectId, personTopicClusters.clusterId], set: { size: value.size, updatedAt: at, ...(value.centroid === undefined ? {} : { centroid: [...value.centroid] }), ...(value.embeddingModel === undefined ? {} : { embeddingModel: value.embeddingModel }), ...(value.embeddingDimension === undefined ? {} : { embeddingDimension: value.embeddingDimension }) } });
  }

  async removeCluster(observerAgentId: string, subjectId: string, clusterId: string): Promise<void> {
    await this.database.db.delete(personTopicClusters).where(and(eq(personTopicClusters.observerAgentId, observerAgentId), eq(personTopicClusters.subjectId, subjectId), eq(personTopicClusters.clusterId, clusterId)));
  }

  async upsertAssignment(assignment: PersonTopicAssignment): Promise<void> {
    await this.#validateSubject(assignment.subjectId);
    const value = PersonTopicAssignmentSchema.parse(assignment);
    await this.database.db.insert(personTopicAssignments).values({ observerAgentId: value.observerAgentId, subjectId: value.subjectId, memoryId: value.memoryId, clusterId: value.clusterId, assignedAt: new Date() })
      .onConflictDoUpdate({ target: [personTopicAssignments.observerAgentId, personTopicAssignments.subjectId, personTopicAssignments.memoryId], set: { clusterId: value.clusterId, assignedAt: new Date() } });
  }

  async removeAssignment(observerAgentId: string, subjectId: string, memoryId: string): Promise<void> {
    await this.database.db.delete(personTopicAssignments).where(and(eq(personTopicAssignments.observerAgentId, observerAgentId), eq(personTopicAssignments.subjectId, subjectId), eq(personTopicAssignments.memoryId, memoryId)));
  }

  async #validateSubject(subjectId: string): Promise<void> {
    if (subjectId === "user-main") return;
    const row = (await this.database.db.select({ id: agents.id }).from(agents).where(eq(agents.id, subjectId)).limit(1))[0];
    if (row === undefined) throw new DomainError("VALIDATION", `Unknown subject_id: ${subjectId}`);
  }
}
