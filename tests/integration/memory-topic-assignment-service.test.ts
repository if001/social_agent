import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { DomainError } from "../../src/domain/contracts.js";
import { PostgresMemoryTopicAssignmentService } from "../../src/infrastructure/persistence/postgres-memory-topic-assignment.js";
import { PostgresPersonTopicClusterRepository } from "../../src/infrastructure/persistence/postgres-person-topic-cluster.js";
import { createRuntimeDatabase } from "../../src/infrastructure/persistence/runtime-database.js";
import { createIntegrationDatabase, integrationDatabaseConfigured } from "../support/integration-database.js";

const describeDatabase = integrationDatabaseConfigured() ? describe : describe.skip;

describeDatabase("memory topic assignment service", () => {
  const database = createIntegrationDatabase();
  const runtime = createRuntimeDatabase(database.pool);
  const clusters = new PostgresPersonTopicClusterRepository(runtime);
  const service = new PostgresMemoryTopicAssignmentService(runtime);
  const vector = (axis: number, weight = 1) => `[${Array.from({ length: 768 }, (_, index) => index === axis ? weight : 0).join(",")}]`;

  beforeAll(async () => {
    await database.prepare();
    await database.pool.query("INSERT INTO agent_families(id,name,shared_disposition,base_instruction) VALUES ('mtas-family','Family','Curious','Observe')");
    await database.pool.query("INSERT INTO agents(id,family_id,identity,initial_disposition) VALUES ('mtas-observer','mtas-family','Observer','Curious')");
    await database.pool.query("INSERT INTO memories(id,agent_id,kind,content,occurred_at,embedding,embedding_model,embedding_dimension,embedding_status) VALUES ('mtas-m1','mtas-observer','semantic','仕事の話',now(),$1::vector,'embed',768,'ready'),('mtas-m2','mtas-observer','semantic','仕事の続き',now(),$2::vector,'embed',768,'ready'),('mtas-m3','mtas-observer','semantic','旅行の話',now(),$3::vector,'embed',768,'ready')", [vector(0), vector(0, 0.9), vector(1)]);
    await database.pool.query("INSERT INTO memory_subjects(memory_id,subject_id) VALUES ('mtas-m1','user-main'),('mtas-m2','user-main'),('mtas-m3','user-main'),('mtas-m1','mtas-observer')");
  });
  afterAll(async () => { await database.close(); });

  it("FR-90, NFR-11: assigns a ready memory and reuses the cluster for a similar memory", async () => {
    expect(await service.assignNewMemory("mtas-m1")).toBe(1);
    expect(await service.assignNewMemory("mtas-m1")).toBe(0);
    expect(await service.assignNewMemory("mtas-m2")).toBe(1);
    const clusterList = await clusters.listClusters("mtas-observer", "user-main");
    expect(clusterList).toHaveLength(1);
    expect(clusterList[0]?.clusterId).toBe("topic:mtas-m1");
    expect(clusterList[0]?.size).toBe(2);
    expect((await clusters.listAssignments("mtas-observer", "user-main")).map(({ memoryId }) => memoryId).sort()).toEqual(["mtas-m1", "mtas-m2"]);
  });

  it("FR-90, NFR-11: rejects an unknown subject and leaves no assignment", async () => {
    await database.pool.query("INSERT INTO memories(id,agent_id,kind,content,occurred_at,embedding,embedding_model,embedding_dimension,embedding_status) VALUES ('mtas-invalid','mtas-observer','semantic','不明な相手',now(),$1::vector,'embed',768,'ready')", [vector(2)]);
    await database.pool.query("INSERT INTO memory_subjects(memory_id,subject_id) VALUES ('mtas-invalid','unknown-subject')");
    await expect(service.assignNewMemory("mtas-invalid")).rejects.toThrow(DomainError);
    expect(await clusters.listAssignments("mtas-observer", "unknown-subject")).toEqual([]);
  });

  it("FR-90, NFR-11: skips memories without ready embeddings", async () => {
    await database.pool.query("INSERT INTO memories(id,agent_id,kind,content,occurred_at) VALUES ('mtas-pending','mtas-observer','semantic','準備中',now())");
    await database.pool.query("INSERT INTO memory_subjects(memory_id,subject_id) VALUES ('mtas-pending','user-main')");
    expect(await service.assignNewMemory("mtas-pending")).toBe(0);
    expect(await clusters.listAssignments("mtas-observer", "user-main")).toHaveLength(2);
  });

  it("FR-90, NFR-11: creates a new cluster for a dissimilar memory and excludes self subject", async () => {
    expect(await service.assignNewMemory("mtas-m3")).toBe(1);
    expect(await clusters.listClusters("mtas-observer", "user-main")).toHaveLength(2);
    expect((await clusters.listAssignments("mtas-observer", "mtas-observer"))).toEqual([]);
  });

  it("FR-90, NFR-11: assignPending processes ready memories without assignments", async () => {
    await database.pool.query("INSERT INTO agents(id,family_id,identity,initial_disposition) VALUES ('mtas-pending-agent','mtas-family','Pending Agent','Curious')");
    await database.pool.query("INSERT INTO memories(id,agent_id,kind,content,occurred_at,embedding,embedding_model,embedding_dimension,embedding_status) VALUES ('mtas-pending-ready','mtas-pending-agent','semantic','未処理の話題',now(),$1::vector,'embed',768,'ready')", [vector(2)]);
    await database.pool.query("INSERT INTO memory_subjects(memory_id,subject_id) VALUES ('mtas-pending-ready','user-main')");
    expect(await service.assignPending("mtas-pending-agent")).toBe(1);
    expect(await service.assignPending("mtas-pending-agent")).toBe(0);
  });

  it("FR-90, NFR-11: skips a failing memory and continues the batch", async () => {
    await database.pool.query("INSERT INTO memories(id,agent_id,kind,content,occurred_at,embedding,embedding_model,embedding_dimension,embedding_status) VALUES ('mtas-aa-poison','mtas-observer','semantic','壊れたsubject',now(),$1::vector,'embed',768,'ready'),('mtas-zz-valid','mtas-observer','semantic','有効なsubject',now(),$2::vector,'embed',768,'ready')", [vector(3), vector(4)]);
    await database.pool.query("INSERT INTO memory_subjects(memory_id,subject_id) VALUES ('mtas-aa-poison','unknown-subject'),('mtas-zz-valid','user-main')");
    expect(await service.assignPending("mtas-observer")).toBe(1);
    expect((await clusters.listAssignments("mtas-observer", "user-main")).some(({ memoryId }) => memoryId === "mtas-zz-valid")).toBe(true);
  });
});
