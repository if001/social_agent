import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { SequenceIdGenerator } from "../../src/infrastructure/system.js";
import { PostgresPersonKnowingProfileService } from "../../src/infrastructure/persistence/postgres-person-knowing-profile.js";
import { PostgresPersonModelRepository } from "../../src/infrastructure/persistence/postgres-person-model.js";
import { PostgresPersonTopicClusterRepository } from "../../src/infrastructure/persistence/postgres-person-topic-cluster.js";
import { createRuntimeDatabase } from "../../src/infrastructure/persistence/runtime-database.js";
import { createIntegrationDatabase, integrationDatabaseConfigured } from "../support/integration-database.js";

const describeDatabase = integrationDatabaseConfigured() ? describe : describe.skip;

describeDatabase("person knowing profile service", () => {
  const database = createIntegrationDatabase();
  const runtime = createRuntimeDatabase(database.pool);
  const personModels = new PostgresPersonModelRepository(runtime, new SequenceIdGenerator(["model-1"]), () => new Date("2026-12-15T00:00:00.000Z"));
  const clusters = new PostgresPersonTopicClusterRepository(runtime);
  const service = new PostgresPersonKnowingProfileService(runtime, personModels, clusters);

  beforeAll(async () => {
    await database.prepare();
    await database.pool.query("INSERT INTO agent_families(id,name,shared_disposition,base_instruction) VALUES ('pkp-family','Family','Curious','Observe')");
    await database.pool.query("INSERT INTO agents(id,family_id,identity,initial_disposition) VALUES ('pkp-observer','pkp-family','Observer','Curious'),('pkp-other','pkp-family','Other','Curious')");
    await database.pool.query("INSERT INTO person_basic_knowledge(agent_id,subject_id,field,status,value) VALUES ('pkp-observer','user-main','callName','known','アオ')");
    await personModels.upsert("pkp-observer", "user-main", [{ aspect: "character", summary: "落ち着いて判断する", confidence: "confirmed", operation: "upsert" }]);
    await clusters.upsertCluster({ observerAgentId: "pkp-observer", subjectId: "user-main", clusterId: "c1", size: 2 });
  });
  afterAll(async () => { await database.close(); });

  it("FR-90, NFR-11: computes profile from stored basic fields, clusters, and person model", async () => {
    const result = await service.compute("pkp-observer", "user-main");
    expect(result?.profile).toMatchObject({ subjectId: "user-main" });
    expect(result?.profile.basicCoverage).toBeCloseTo(0.3, 6);
    expect(result?.topicCount).toBe(1);
    expect(result?.profile.personModelCoverage).toBeCloseTo(1 / 4.8, 6);
    expect(result?.nameDeficit).toBe(0);
  });

  it("FR-90, NFR-11: treats missing PersonBasic fields as unknown and excludes self", async () => {
    const result = await service.compute("pkp-observer", "pkp-other");
    expect(result?.profile.basicCoverage).toBe(0);
    expect(result?.profile.personModelCoverage).toBe(0);
    expect(result?.nameDeficit).toBe(1);
    expect(await service.compute("pkp-observer", "pkp-observer")).toBeUndefined();
  });
});
