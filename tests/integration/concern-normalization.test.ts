import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { DomainError } from "../../src/domain/contracts.js";
import { PostgresConcernNormalizationRepository } from "../../src/infrastructure/persistence/postgres-concern-normalization.js";
import { createRuntimeDatabase } from "../../src/infrastructure/persistence/runtime-database.js";
import { createIntegrationDatabase, integrationDatabaseConfigured } from "../support/integration-database.js";

const describeDatabase = integrationDatabaseConfigured() ? describe : describe.skip;

describeDatabase("Concern normalization persistence", () => {
  const database = createIntegrationDatabase();
  const repository = new PostgresConcernNormalizationRepository(createRuntimeDatabase(database.pool));

  beforeAll(async () => {
    await database.prepare();
    await database.pool.query("INSERT INTO agent_families(id,name,shared_disposition,base_instruction) VALUES ('family','Family','Curious','Observe')");
    await database.pool.query("INSERT INTO agents(id,family_id,identity,initial_disposition) VALUES ('aka','family','Aka','Curious')");
    await database.pool.query("INSERT INTO agent_states(agent_id,disposition,self_story,commitments,relationships,mood,version) VALUES ('aka','Curious','Story','[]','[]','Alert',3)");
    await database.pool.query("DELETE FROM concerns WHERE agent_id='aka'");
    await database.pool.query(`INSERT INTO concerns(id,agent_id,focus,motive_kinds,status) VALUES
      ('active-change','aka','長い経緯','["curiosity"]','active'),
      ('active-keep','aka','短い関心','["curiosity"]','active'),
      ('closed','aka','終了済み','["curiosity"]','satisfied')`);
  });

  afterAll(async () => { await database.close(); });

  it("FR-8, NFR-7, NFR-8: atomically normalizes active Concern text and audits only changed records", async () => {
    const snapshot = await repository.loadActive("aka");
    expect(snapshot.version).toBe(3);
    expect(snapshot.concerns.map(({ id }) => id)).toEqual(["active-change", "active-keep"]);
    await database.pool.query("UPDATE concerns SET embedding_status='ready' WHERE id IN ('active-change','active-keep')");
    const occurredAt = new Date("2026-11-22T01:02:03.000Z");

    await expect(repository.apply({ agentId: "aka", expectedVersion: 3, runId: "normalize-run", occurredAt, changes: [{ concernId: "active-change", focus: "記憶の変質条件", motiveKinds: ["curiosity"] }] })).resolves.toBe(4);

    const row = (await database.pool.query<{ version: number }>("SELECT version FROM agent_states WHERE agent_id='aka'")).rows[0];
    expect(row?.version).toBe(4);
    expect((await database.pool.query("SELECT id,focus,motive_kinds,status FROM concerns WHERE agent_id='aka' AND deleted_at IS NULL ORDER BY created_at,id")).rows).toEqual([
      { id: "active-change", focus: "記憶の変質条件", motive_kinds: ["curiosity"], status: "active" },
      { id: "active-keep", focus: "短い関心", motive_kinds: ["curiosity"], status: "active" },
      { id: "closed", focus: "終了済み", motive_kinds: ["curiosity"], status: "satisfied" }
    ]);
    expect((await database.pool.query("SELECT id,embedding_status FROM concerns WHERE id IN ('active-change','active-keep') ORDER BY id")).rows).toEqual([
      { id: "active-change", embedding_status: "pending" },
      { id: "active-keep", embedding_status: "ready" }
    ]);
    expect((await database.pool.query("SELECT ca.id,ca.concern_id,ca.kind,ca.occurred_at FROM concern_activities ca JOIN concerns c ON c.id=ca.concern_id WHERE c.agent_id='aka'")).rows).toEqual([{ id: "concern-normalization:normalize-run:0:active-change", concern_id: "active-change", kind: "reviewed", occurred_at: occurredAt }]);
  });

  it("NFR-8: rejects a stale version without updating state or audit records", async () => {
    await expect(repository.apply({ agentId: "aka", expectedVersion: 3, runId: "stale-run", occurredAt: new Date(), changes: [{ concernId: "active-keep", focus: "変更不可", motiveKinds: ["curiosity"] }] })).rejects.toEqual(expect.objectContaining<Partial<DomainError>>({ code: "CONFLICT" }));
    expect((await database.pool.query<{ version: number }>("SELECT version FROM agent_states WHERE agent_id='aka'")).rows[0]?.version).toBe(4);
    expect((await database.pool.query<{ count: string }>("SELECT count(*)::text AS count FROM concern_activities WHERE id LIKE 'concern-normalization:stale-run:%'")).rows[0]?.count).toBe("0");
  });
});
