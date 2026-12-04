import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { PostgresConcernCreationRepository } from "../../src/infrastructure/persistence/postgres-concern-creation.js";
import type { Concern } from "../../src/domain/contracts.js";
import { createRuntimeDatabase } from "../../src/infrastructure/persistence/runtime-database.js";
import { createIntegrationDatabase, integrationDatabaseConfigured } from "../support/integration-database.js";

const describeDatabase = integrationDatabaseConfigured() ? describe : describe.skip;

describeDatabase("Concern creation persistence", () => {
  let database: ReturnType<typeof createIntegrationDatabase>;
  let repository: PostgresConcernCreationRepository;

  beforeAll(async () => {
    database = createIntegrationDatabase();
    await database.prepare();
    await database.pool.query("INSERT INTO agent_families(id,name,shared_disposition,base_instruction) VALUES ('family','Family','Curious','Help')");
    await database.pool.query("INSERT INTO agents(id,family_id,identity,initial_disposition) VALUES ('a','family','Agent A','Calm'),('b','family','Agent B','Bold'),('c','family','Agent C','Quiet')");
    await database.pool.query("INSERT INTO agent_states(agent_id,disposition,self_story,commitments,relationships,mood) VALUES ('a','Careful learner','Growing continuously','[]','[]','Calm'),('b','Bold learner','Growing continuously','[]','[]','Bold'),('c','Quiet learner','Growing continuously','[]','[]','Quiet')");
    repository = new PostgresConcernCreationRepository(createRuntimeDatabase(database.pool));
  });

  afterAll(async () => {
    await database.close();
  });

  it("FR-121, FR-122: inserts one active Concern and a created Activity with direction", async () => {
    const concern = await repository.insertActive({ agentId: "a", candidate: { focus: "ゴーストの記憶", motiveKinds: ["curiosity"], reason: "文化と経験から" }, policy: "distant", now: "2026-02-10T00:00:00.000Z" });
    expect(concern).toMatchObject({ focus: "ゴーストの記憶", status: "active" });
    const activity = (await database.pool.query<{ kind: string; direction: string; reason: string }>("SELECT kind,direction,reason FROM concern_activities WHERE concern_id=$1", [concern.id])).rows[0];
    expect(activity).toMatchObject({ kind: "created", direction: "distant", reason: "文化と経験から" });
  });


  it("FR-26: records the saved article used as the Concern seed", async () => {
    const concern = await repository.insertActive({ agentId: "c", candidate: { focus: "保存記事の問い", motiveKinds: ["curiosity"], reason: "記事から" }, policy: "independent", seenArticleSnapshotId: "snapshot-seed", now: "2026-02-10T00:00:03.000Z" });
    const evidence = (await database.pool.query<{ snapshot_id: string; role: string }>("SELECT snapshot_id,role FROM concern_web_evidence WHERE concern_id=$1", [concern.id])).rows;
    expect(evidence).toEqual([{ snapshot_id: "snapshot-seed", role: "seed" }]);
  });

  it("FR-121, FR-122: records a derived Activity with the parent and previous close reason without closing the parent", async () => {
    await database.admin.query("INSERT INTO concerns(id,agent_id,focus,motive_kinds,status) VALUES ('p1','b','菌糸ネットワーク','[\"curiosity\"]','inactive')");
    const parent: Concern = { id: "p1", focus: "菌糸ネットワーク", motiveKinds: ["curiosity"], status: "inactive" };
    const concern = await repository.insertActive({ agentId: "b", candidate: { focus: "菌糸の信号", motiveKinds: ["curiosity"], reason: "親の下位問い" }, parent, policy: "deepen", previousCloseReason: "stagnant", now: "2026-02-10T00:00:02.000Z" });
    const activity = (await database.pool.query<{ kind: string; source_concern_id: string; previous_close_reason: string }>("SELECT kind,source_concern_id,previous_close_reason FROM concern_activities WHERE concern_id=$1", [concern.id])).rows[0];
    const parentRow = (await database.pool.query<{ status: string }>("SELECT status FROM concerns WHERE id='p1'")).rows[0];
    expect(activity).toMatchObject({ kind: "derived", source_concern_id: "p1", previous_close_reason: "stagnant" });
    expect(parentRow?.status).toBe("inactive");
  });
  it("FR-121: rejects a second active Concern through the one-active invariant", async () => {
    await expect(repository.insertActive({ agentId: "a", candidate: { focus: "二つ目", motiveKinds: ["curiosity"], reason: "重複" }, policy: "independent", now: "2026-02-10T00:00:01.000Z" })).rejects.toThrow();
  });
});
