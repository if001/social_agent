import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { DomainError } from "../../src/domain/contracts.js";
import { PostgresPersonTopicClusterRepository } from "../../src/infrastructure/persistence/postgres-person-topic-cluster.js";
import { createRuntimeDatabase } from "../../src/infrastructure/persistence/runtime-database.js";
import { createIntegrationDatabase, integrationDatabaseConfigured } from "../support/integration-database.js";

const describeDatabase = integrationDatabaseConfigured() ? describe : describe.skip;

describeDatabase("person topic cluster repository", () => {
  const database = createIntegrationDatabase();
  const repository = new PostgresPersonTopicClusterRepository(createRuntimeDatabase(database.pool));

  beforeAll(async () => {
    await database.prepare();
    await database.pool.query("INSERT INTO agent_families(id,name,shared_disposition,base_instruction) VALUES ('ptc-family','Family','Curious','Observe')");
    await database.pool.query("INSERT INTO agents(id,family_id,identity,initial_disposition) VALUES ('ptc-observer','ptc-family','Observer','Curious')");
    await database.pool.query("INSERT INTO memories(id,agent_id,kind,content,occurred_at) VALUES ('ptc-memory','ptc-observer','semantic','ユーザーは京都に住んでいる',now())");
  });
  afterAll(async () => { await database.close(); });

  it("FR-90, NFR-11: upserts clusters and assignments and cascades cluster deletion", async () => {
    const centroid = Array.from({ length: 768 }, (_, index) => index === 0 ? 1 : 0);
    await repository.upsertCluster({ observerAgentId: "ptc-observer", subjectId: "user-main", clusterId: "c1", centroid, embeddingModel: "embed", embeddingDimension: 768, size: 1 });
    await repository.upsertAssignment({ observerAgentId: "ptc-observer", subjectId: "user-main", memoryId: "ptc-memory", clusterId: "c1" });
    const clusters = await repository.listClusters("ptc-observer", "user-main");
    expect(clusters).toMatchObject([{ clusterId: "c1", size: 1 }]);
    expect(clusters[0]?.centroid).toHaveLength(768);
    await repository.upsertCluster({ observerAgentId: "ptc-observer", subjectId: "user-main", clusterId: "c1", size: 2 });
    expect((await repository.listClusters("ptc-observer", "user-main"))[0]?.centroid).toHaveLength(768);
    expect(await repository.listAssignments("ptc-observer", "user-main")).toMatchObject([{ memoryId: "ptc-memory", clusterId: "c1" }]);
    await repository.removeCluster("ptc-observer", "user-main", "c1");
    expect(await repository.listAssignments("ptc-observer", "user-main")).toEqual([]);
  });

  it("FR-90, NFR-11: validates subject and updates assignments", async () => {
    await expect(repository.upsertCluster({ observerAgentId: "ptc-observer", subjectId: "unknown", clusterId: "c1", size: 1 })).rejects.toThrow(DomainError);
    await repository.upsertCluster({ observerAgentId: "ptc-observer", subjectId: "ptc-observer", clusterId: "c1", size: 1 });
    await repository.upsertAssignment({ observerAgentId: "ptc-observer", subjectId: "ptc-observer", memoryId: "ptc-memory", clusterId: "c1" });
    await repository.removeCluster("ptc-observer", "ptc-observer", "c1");
    await repository.upsertCluster({ observerAgentId: "ptc-observer", subjectId: "ptc-observer", clusterId: "c2", size: 1 });
    await repository.upsertAssignment({ observerAgentId: "ptc-observer", subjectId: "ptc-observer", memoryId: "ptc-memory", clusterId: "c2" });
    expect(await repository.listAssignments("ptc-observer", "ptc-observer")).toMatchObject([{ clusterId: "c2" }]);
  });
});
