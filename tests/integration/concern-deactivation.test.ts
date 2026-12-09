import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { PostgresConcernDeactivationRepository } from "../../src/infrastructure/persistence/postgres-concern-deactivation.js";
import { createRuntimeDatabase } from "../../src/infrastructure/persistence/runtime-database.js";
import { createIntegrationDatabase, integrationDatabaseConfigured } from "../support/integration-database.js";

const describeDatabase = integrationDatabaseConfigured() ? describe : describe.skip;

describeDatabase("Concern deactivation persistence", () => {
  let database: ReturnType<typeof createIntegrationDatabase>;
  let repository: PostgresConcernDeactivationRepository;

  beforeAll(async () => {
    database = createIntegrationDatabase();
    await database.prepare();
    await database.pool.query("INSERT INTO agent_families(id,name,shared_disposition,base_instruction) VALUES ('family','Family','Curious','Help')");
    await database.pool.query("INSERT INTO agents(id,family_id,identity,initial_disposition) VALUES ('a','family','Agent A','Calm')");
    await database.pool.query("INSERT INTO agent_states(agent_id,disposition,self_story,commitments,relationships,mood) VALUES ('a','Careful learner','Growing continuously','[\"Care\"]','[]','Calm')");
    repository = new PostgresConcernDeactivationRepository(createRuntimeDatabase(database.pool));
  });

  afterAll(async () => {
    await database.close();
  });

  it("FR-123: closes the active Concern and writes a deactivated Activity with its reason in one transaction", async () => {
    await database.admin.query("INSERT INTO concerns(id,agent_id,focus,motive_kinds,status) VALUES ('c1','a','菌糸ネットワーク','[\"curiosity\"]','active')");
    await expect(repository.loadActive("a")).resolves.toMatchObject({ id: "c1", focus: "菌糸ネットワーク" });
    await repository.close({ agentId: "a", concernId: "c1", reason: "stagnant", evidenceMemoryIds: ["m1"], now: "2026-02-10T00:00:00.000Z" });
    const concern = (await database.pool.query<{ status: string }>("SELECT status FROM concerns WHERE id='c1'")).rows[0];
    const activity = (await database.pool.query<{ kind: string; reason: string; evidence_memory_ids: string[] }>("SELECT kind,reason,evidence_memory_ids FROM concern_activities WHERE concern_id='c1'")).rows[0];
    expect(concern?.status).toBe("inactive");
    expect(activity).toMatchObject({ kind: "deactivated", reason: "stagnant", evidence_memory_ids: ["m1"] });
  });


  it("FR-123: updates focus and motiveKinds through the lifecycle repository", async () => {
    await database.admin.query("INSERT INTO concerns(id,agent_id,focus,motive_kinds,status) VALUES ('c3','a','古い関心',$1,'active')", [JSON.stringify(["curiosity"])]);
    await repository.update({ agentId: "a", concernId: "c3", focus: "新しい具体的な関心", motiveKinds: ["verification"], evidenceMemoryIds: ["m3"], now: "2026-02-10T00:00:00.000Z" });
    const concern = (await database.pool.query<{ focus: string; motive_kinds: string[] }>("SELECT focus,motive_kinds FROM concerns WHERE id='c3'")).rows[0];
    expect(concern).toMatchObject({ focus: "新しい具体的な関心", motive_kinds: ["verification"] });
    const activity = (await database.pool.query<{ kind: string; evidence_memory_ids: string[] }>("SELECT kind,evidence_memory_ids FROM concern_activities WHERE concern_id='c3'")).rows[0];
    expect(activity).toMatchObject({ kind: "reviewed", evidence_memory_ids: ["m3"] });
    await database.admin.query("UPDATE concerns SET status='inactive' WHERE id='c3'");
  });

  it("FR-123: collects Concern-scoped review, memory and Mood boredom signals", async () => {
    await database.admin.query("INSERT INTO concerns(id,agent_id,focus,motive_kinds,status,created_at,updated_at) VALUES ('c2','a','菌糸ネットワークの比較','[\"curiosity\"]','active','2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z')");
    await database.admin.query("INSERT INTO concern_activities(id,concern_id,kind,occurred_at) VALUES ('ca2','c2','focused','2026-01-11T00:00:00.000Z'),('ca3','c2','presented','2026-01-12T00:00:00.000Z')");
    await database.admin.query("INSERT INTO memories(id,agent_id,kind,content,perspective,occurred_at) VALUES ('m2','a','episodic','菌糸ネットワークの比較を続けた','self','2026-01-20T00:00:00.000Z')");
    await database.admin.query("UPDATE agent_states SET mood_vector='{\"updatedAt\":\"2026-01-01T00:00:00.000Z\",\"levels\":{\"boredom\":75}}'::jsonb WHERE agent_id='a'");
    const signals = await repository.loadSignals("a", { id: "c2", focus: "菌糸ネットワークの比較", motiveKinds: ["curiosity"], status: "active" }, "2026-02-01T00:00:00.000Z");
    expect(signals).toMatchObject({ reviewCount: 1, newMemoryCount: 1, sameThemeRepeats: 1, recentFeelings: { boredom: 3 } });
  });
  it("FR-123: close is idempotent for an already inactive Concern", async () => {
    await expect(repository.close({ agentId: "a", concernId: "c1", reason: "stagnant", now: "2026-02-10T00:00:01.000Z" })).resolves.toBeUndefined();
    const count = (await database.pool.query<{ count: string }>("SELECT count(*) FROM concern_activities WHERE concern_id='c1'")).rows[0]?.count;
    expect(count).toBe("1");
  });
});
