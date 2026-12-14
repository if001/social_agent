import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createIntegrationDatabase, integrationDatabaseConfigured } from "../support/integration-database.js";

const describeDatabase = integrationDatabaseConfigured() ? describe : describe.skip;

describeDatabase("person model schema", () => {
  const database = createIntegrationDatabase();

  beforeAll(async () => { await database.prepare(); });
  afterAll(async () => { await database.close(); });

  it("NFR-11: creates person model and topic cluster tables", async () => {
    const tables = await database.pool.query<{ name: string }>("SELECT to_regclass('app.person_models') AS name UNION ALL SELECT to_regclass('app.person_model_aspects') UNION ALL SELECT to_regclass('app.person_topic_clusters') UNION ALL SELECT to_regclass('app.person_topic_assignments')");
    expect(tables.rows.map(({ name }) => name)).toEqual(["person_models", "person_model_aspects", "person_topic_clusters", "person_topic_assignments"]);
  });

  it("NFR-11: enforces person model uniqueness and aspect constraints", async () => {
    await database.pool.query("INSERT INTO agent_families(id,name,shared_disposition,base_instruction) VALUES ('pm-family','Family','Curious','Observe')");
    await database.pool.query("INSERT INTO agents(id,family_id,identity,initial_disposition) VALUES ('pm-observer','pm-family','Observer','Curious')");
    await database.pool.query("INSERT INTO person_models(id,observer_agent_id,subject_id) VALUES ('pm-self','pm-observer','pm-observer')");
    await expect(database.pool.query("INSERT INTO person_models(id,observer_agent_id,subject_id) VALUES ('pm-self-duplicate','pm-observer','pm-observer')")).rejects.toThrow();
    await expect(database.pool.query("INSERT INTO person_model_aspects(person_model_id,aspect,summary) VALUES ('pm-self','unknown','x')")).rejects.toThrow();
    await database.pool.query("INSERT INTO person_model_aspects(person_model_id,aspect,summary,confidence) VALUES ('pm-self','character','落ち着いて判断する','confirmed')");
  });
});
