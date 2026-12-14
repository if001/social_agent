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
    const columns = await database.pool.query<{ table_name: string; column_name: string }>("SELECT table_name,column_name FROM information_schema.columns WHERE table_schema='app' AND table_name IN ('person_models','person_model_aspects','person_topic_clusters','person_topic_assignments') ORDER BY table_name,ordinal_position");
    expect(columns.rows.filter(({ table_name }) => table_name === "person_models").map(({ column_name }) => column_name)).toEqual(["id", "observer_agent_id", "subject_id", "version", "created_at", "updated_at"]);
    expect(columns.rows.filter(({ table_name }) => table_name === "person_model_aspects").map(({ column_name }) => column_name)).toEqual(["person_model_id", "aspect", "summary", "confidence", "created_at", "updated_at"]);
    expect(columns.rows.filter(({ table_name }) => table_name === "person_topic_clusters").map(({ column_name }) => column_name)).toEqual(["observer_agent_id", "subject_id", "cluster_id", "centroid", "embedding_model", "embedding_dimension", "size", "created_at", "updated_at"]);
    expect(columns.rows.filter(({ table_name }) => table_name === "person_topic_assignments").map(({ column_name }) => column_name)).toEqual(["observer_agent_id", "subject_id", "memory_id", "cluster_id", "assigned_at"]);
  });

  it("NFR-11: enforces person model uniqueness and aspect constraints", async () => {
    await database.pool.query("INSERT INTO agent_families(id,name,shared_disposition,base_instruction) VALUES ('pm-family','Family','Curious','Observe')");
    await database.pool.query("INSERT INTO agents(id,family_id,identity,initial_disposition) VALUES ('pm-observer','pm-family','Observer','Curious')");
    await database.pool.query("INSERT INTO person_models(id,observer_agent_id,subject_id) VALUES ('pm-self','pm-observer','pm-observer')");
    await expect(database.pool.query("INSERT INTO person_models(id,observer_agent_id,subject_id) VALUES ('pm-self-duplicate','pm-observer','pm-observer')")).rejects.toThrow();
    await expect(database.pool.query("INSERT INTO person_model_aspects(person_model_id,aspect,summary) VALUES ('pm-self','unknown','x')")).rejects.toThrow();
    await database.pool.query("INSERT INTO person_model_aspects(person_model_id,aspect,summary,confidence) VALUES ('pm-self','character','落ち着いて判断する','confirmed')");
    await expect(database.pool.query("INSERT INTO person_model_aspects(person_model_id,aspect,summary,confidence) VALUES ('pm-self','values','x','bad')")).rejects.toThrow();
    await expect(database.pool.query("INSERT INTO person_model_aspects(person_model_id,aspect,summary,confidence) VALUES ('pm-missing','values','x','inferred')")).rejects.toThrow();
    await database.pool.query("INSERT INTO memories(id,agent_id,kind,content,occurred_at) VALUES ('pm-memory','pm-observer','semantic','ユーザーは京都に住んでいる',now())");
    await expect(database.pool.query("INSERT INTO person_topic_clusters(observer_agent_id,subject_id,cluster_id,size) VALUES ('pm-observer','user-main','empty',0)")).rejects.toThrow();
    await database.pool.query("INSERT INTO person_topic_clusters(observer_agent_id,subject_id,cluster_id,size,embedding_model,embedding_dimension) VALUES ('pm-observer','user-main','c1',1,'embed',768)");
    await expect(database.pool.query("INSERT INTO person_topic_assignments(observer_agent_id,subject_id,memory_id,cluster_id) VALUES ('pm-observer','user-main','pm-memory','missing')")).rejects.toThrow();
    await database.pool.query("INSERT INTO person_topic_assignments(observer_agent_id,subject_id,memory_id,cluster_id) VALUES ('pm-observer','user-main','pm-memory','c1')");
    await database.pool.query("DELETE FROM person_topic_clusters WHERE observer_agent_id='pm-observer' AND subject_id='user-main' AND cluster_id='c1'");
    expect((await database.pool.query<{ count: string }>("SELECT count(*)::text AS count FROM person_topic_assignments WHERE observer_agent_id='pm-observer'" )).rows[0]?.count).toBe("0");
  });
});
