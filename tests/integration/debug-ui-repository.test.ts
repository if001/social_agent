import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { DebugUiRepository } from "../../src/debug-ui/repository.js";
import { createIntegrationDatabase, integrationDatabaseConfigured } from "../support/integration-database.js";

const describeDatabase = integrationDatabaseConfigured() ? describe : describe.skip;

describeDatabase("Debug UI repository", () => {
  const database = createIntegrationDatabase();
  const repository = new DebugUiRepository(async (sql, values = []) => (await database.pool.query(sql, [...values])).rows);

  beforeAll(async () => {
    await database.prepare();
    const occurredAt = new Date("2026-11-28T00:00:00.000Z");
    await database.pool.query("INSERT INTO agent_families(id,name,shared_disposition,base_instruction) VALUES ('family','Family','Curious','Observe')");
    await database.pool.query("INSERT INTO agents(id,family_id,identity,initial_disposition) VALUES ('debug-agent','family','Debug','Curious')");
    await database.pool.query("INSERT INTO agent_states(agent_id,disposition,self_story,commitments,relationships,mood,version) VALUES ('debug-agent','Curious','Story','[]','[]','calm',1)");
    await database.pool.query("INSERT INTO events(id,agent_id,kind,observation,source,status,occurred_at) VALUES ('debug-event','debug-agent','user-message','{}','test','completed',$1)", [occurredAt]);
    await database.pool.query("INSERT INTO agent_runs(id,agent_id,event_id,input_state_version,started_at,finished_at) VALUES ('debug-run','debug-agent','debug-event',1,$1,$1)", [occurredAt]);
  });

  afterAll(async () => { await database.close(); });

  it("FR-116, NFR-11: reads overview and Event trace against the current database schema", async () => {
    await expect(repository.getOverview("debug-agent")).resolves.toEqual(expect.objectContaining({ agent: expect.objectContaining({ id: "debug-agent" }) }));
    await expect(repository.getEventTrace("debug-agent", "debug-event")).resolves.toEqual(expect.objectContaining({ event: expect.objectContaining({ id: "debug-event" }), run: expect.objectContaining({ id: "debug-run" }) }));
  });
});
