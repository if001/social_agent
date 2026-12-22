import { mkdtemp, mkdir, writeFile, access, rm } from "node:fs/promises";
import { resolve } from "node:path";
import type { PoolClient } from "pg";
import { describe, expect, it } from "vitest";
import { loadInitialSelfFile } from "../../src/config/initial-self.js";
import { initializeAgent } from "../../src/operations/operations.js";
import { resetRuntime } from "../../src/operations/reset-runtime.js";
import { createIntegrationDatabase, integrationDatabaseConfigured } from "../support/integration-database.js";

const describeDatabase = integrationDatabaseConfigured() ? describe : describe.skip;

describeDatabase("reset runtime", () => {
  it("NFR-11: resets isolated data, preserves web data and bot config, and refuses a running bot", async () => {
  const database = createIntegrationDatabase();
  const { pool } = database;
  await mkdir("var", { recursive: true });
  const root = await mkdtemp(resolve("var/reset-test-"));
  let archived: string[] = [];
  const config = await loadInitialSelfFile("config/initial-self/ao.yaml");
  let lock: PoolClient | undefined;
  try {
    await database.prepare();
    lock = await pool.connect();
    await initializeAgent(pool, config);
    await pool.query("INSERT INTO reflection_runs(id,agent_id,input_state_version,status,input,output,completed_at) VALUES ('old-reflection',$1,0,'completed','{}','{}',now())", [config.agent.id]);
    await pool.query("INSERT INTO person_basic_knowledge(agent_id,subject_id,field,status,value) VALUES ($1,'user-main','callName','known','reset-value')", [config.agent.id]);
    await pool.query("INSERT INTO background_experiences(id,agent_id,occurred_at,phase,place,relationship,action,feeling,outcome,lesson,importance) VALUES ('reset-background',$1,now(),'phase','place','relationship','action','feeling','outcome','lesson','normal')", [config.agent.id]);
    await pool.query("INSERT INTO emotion_episodes(id,agent_id,emotion,target_kind,target_label,source_kinds,intensity,status,origin) VALUES ('reset-emotion',$1,'curiosity','event','reset',$2,40,'active','agent')", [config.agent.id, JSON.stringify(["external"])]);
    await pool.query("INSERT INTO person_topic_clusters(observer_agent_id,subject_id,cluster_id,size) VALUES ($1,'user-main','reset-cluster',1)", [config.agent.id]);
    await pool.query("INSERT INTO conversations(id,agent_id,status,thread_key,counterpart_subject_id,last_activity_at,updated_at) VALUES ('reset-conversation',$1,'active','reset','user-main',now(),now())", [config.agent.id]);
    await pool.query("INSERT INTO messages(message_id,sender_id,created_at) VALUES ('reset-parent','user-main',now()),('reset-message',$1,now())", [config.agent.id]);
    await pool.query("INSERT INTO message_relations(child_message_id,parent_message_id) VALUES ('reset-message','reset-parent')");
    await pool.query("INSERT INTO conversation_messages(conversation_id,message_id) VALUES ('reset-conversation','reset-message')");
    await pool.query("INSERT INTO message_processing(agent_id,message_id,event_id,run_id,correlation_id) VALUES ($1,'reset-message',NULL,'reset-run','reset')", [config.agent.id]);
    await pool.query("INSERT INTO web_resources(id,canonical_url,first_seen_at,last_seen_at) VALUES ('reset-web-resource','https://example.com/reset',now(),now())");
    await pool.query("INSERT INTO web_snapshots(id,resource_id,agent_id,fetched_url,title,raw_file_path,content_hash,fetched_at,source_run_id,source_tool_call_id) VALUES ('reset-web-snapshot','reset-web-resource',$1,'https://example.com/reset','reset title','var/web-archive/reset.html','reset-hash',now(),'reset-run','reset-tool')", [config.agent.id]);
    await pool.query("UPDATE agents SET config='{\"persona\":\"keep\"}'");
    await pool.query("UPDATE agent_states SET version=99");
    await pool.query("INSERT INTO agent_lock_keys(agent_id,lock_key) VALUES ($1,765432109)", [config.agent.id]);
    await writeFile(`${root}/message.json`, "test");
    await lock.query("SELECT pg_advisory_lock(765432109::bigint)");
    await expect(resetRuntime(pool, [config], [root])).rejects.toThrow("Stop the bot");
    expect((await pool.query<{ version: number }>("SELECT version FROM agent_states")).rows[0]?.version).toBe(99);
    await access(`${root}/message.json`);
    await lock.query("SELECT pg_advisory_unlock_all()");
    await pool.query("INSERT INTO person_model_aspects(person_model_id,aspect,summary) SELECT id,'communicationStyle','learned' FROM person_models WHERE observer_agent_id=$1 AND subject_id=$1", [config.agent.id]);
    await pool.query("UPDATE person_model_aspects SET summary='changed' WHERE person_model_id IN (SELECT id FROM person_models WHERE observer_agent_id=$1 AND subject_id=$1)", [config.agent.id]);
    const result = await resetRuntime(pool, [config], [root]);
    archived = result.archivedDirectories;
    const resetSelf = await pool.query<{ aspect: string; summary: string }>("SELECT pa.aspect,pa.summary FROM person_models pm JOIN person_model_aspects pa ON pa.person_model_id=pm.id WHERE pm.observer_agent_id=$1 AND pm.subject_id=$1 ORDER BY pa.aspect", [config.agent.id]);
    expect(resetSelf.rows).toMatchObject([{ aspect: "character" }, { aspect: "values" }]);
    expect(resetSelf.rows).toHaveLength(2);
    expect(resetSelf.rows[0]?.summary).not.toBe("changed");
    const resetState = (await pool.query<{ version: number }>("SELECT version FROM agent_states")).rows[0];
    expect(resetState?.version).toBe(0);
    expect((await pool.query<{ config: unknown }>("SELECT config FROM agents")).rows[0]?.config).toEqual({ persona: "keep" });
    expect((await pool.query<{ count: string }>("SELECT count(*) FROM autonomous_schedules")).rows[0]?.count).toBe("4");
    expect((await pool.query<{ count: string }>("SELECT count(*) FROM reflection_runs")).rows[0]?.count).toBe("0");
    expect((await pool.query<{ count: string }>("SELECT count(*) FROM person_basic_knowledge")).rows[0]?.count).toBe("0");
    expect((await pool.query<{ count: string }>("SELECT count(*) FROM background_experiences")).rows[0]?.count).toBe("0");
    expect((await pool.query<{ count: string }>("SELECT count(*) FROM emotion_episodes")).rows[0]?.count).toBe("0");
    expect((await pool.query<{ count: string }>("SELECT count(*) FROM person_topic_clusters")).rows[0]?.count).toBe("0");
    expect((await pool.query<{ count: string }>("SELECT count(*) FROM conversations")).rows[0]?.count).toBe("0");
    expect((await pool.query<{ count: string }>("SELECT count(*) FROM conversation_messages")).rows[0]?.count).toBe("0");
    expect((await pool.query<{ count: string }>("SELECT count(*) FROM message_processing")).rows[0]?.count).toBe("0");
    expect((await pool.query<{ count: string }>("SELECT count(*) FROM message_relations")).rows[0]?.count).toBe("0");
    expect((await pool.query<{ count: string }>("SELECT count(*) FROM messages")).rows[0]?.count).toBe("0");
    expect((await pool.query<{ count: string }>("SELECT count(*) FROM web_resources")).rows[0]?.count).toBe("1");
    expect((await pool.query<{ count: string }>("SELECT count(*) FROM web_snapshots")).rows[0]?.count).toBe("1");
    await expect(access(root)).rejects.toThrow();
  } finally {
    if (lock !== undefined) { await lock.query("SELECT pg_advisory_unlock_all()"); lock.release(); }
    await database.close();
    await Promise.all([root, ...archived].map(path => rm(path, { recursive: true, force: true })));
  }
  });
});
