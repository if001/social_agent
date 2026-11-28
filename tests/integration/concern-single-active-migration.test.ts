import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { migrateConcernsToSingleActive } from "../../src/application/concern-single-active-migration.js";
import { createRuntimeDatabase } from "../../src/infrastructure/persistence/runtime-database.js";
import { createIntegrationDatabase, integrationDatabaseConfigured } from "../support/integration-database.js";

const describeDatabase = integrationDatabaseConfigured() ? describe : describe.skip;

describeDatabase("single-active Concern data migration", () => {
  const database = createIntegrationDatabase();

  beforeAll(async () => {
    await database.prepare();
    await database.pool.query("INSERT INTO agent_families(id,name,shared_disposition,base_instruction) VALUES ('migration-family','Migration family','Curious','Observe')");
    await database.pool.query("INSERT INTO agents(id,family_id,identity,initial_disposition) VALUES ('migration-agent','migration-family','Migration agent','Curious')");
    await database.pool.query("INSERT INTO concerns(id,agent_id,focus,motive_kinds,status) VALUES ('legacy-active','migration-agent','旧active','[]','active'),('legacy-satisfied','migration-agent','旧satisfied','[]','satisfied'),('legacy-abandoned','migration-agent','旧abandoned','[]','abandoned'),('already-inactive','migration-agent','旧inactive','[]','inactive')");
  });

  afterAll(async () => { await database.close(); });

  it("normalizes every legacy lifecycle status and is idempotent", async () => {
    const runtime = createRuntimeDatabase(database.pool);
    await expect(migrateConcernsToSingleActive(runtime, { agentId: "migration-agent", apply: false })).resolves.toMatchObject({
      statusCounts: { active: 1, satisfied: 1, abandoned: 1, inactive: 1 },
      concernsToDeactivate: 3,
      apply: false
    });
    await expect(migrateConcernsToSingleActive(runtime, { agentId: "migration-agent", apply: true })).resolves.toMatchObject({ concernsToDeactivate: 3, apply: true });
    expect((await database.pool.query("SELECT status FROM concerns WHERE agent_id='migration-agent' ORDER BY id")).rows).toEqual([
      { status: "inactive" }, { status: "inactive" }, { status: "inactive" }, { status: "inactive" }
    ]);
    await expect(migrateConcernsToSingleActive(runtime, { agentId: "migration-agent", apply: false })).resolves.toMatchObject({ concernsToDeactivate: 0 });
  });
});
