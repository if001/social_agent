import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { PostgresConcernCreationRepository } from "../../src/infrastructure/persistence/postgres-concern-creation.js";
import { initializeAgent } from "../../src/operations/operations.js";
import { loadCultureFile } from "../../src/config/culture.js";
import { cultureStanceFromConfig } from "../../src/operations/culture.js";
import { migrateCultureForAgent } from "../../src/operations/culture-migration.js";
import { createRuntimeDatabase } from "../../src/infrastructure/persistence/runtime-database.js";
import { createIntegrationDatabase, integrationDatabaseConfigured } from "../support/integration-database.js";

const describeDatabase = integrationDatabaseConfigured() ? describe : describe.skip;

describeDatabase("cultureStance persistence", () => {
  let database: ReturnType<typeof createIntegrationDatabase>;
  let repository: PostgresConcernCreationRepository;

  beforeAll(async () => {
    database = createIntegrationDatabase();
    await database.prepare();
    await database.pool.query("INSERT INTO agent_families(id,name,shared_disposition,base_instruction) VALUES ('family','Family','Curious','Help')");
    await database.pool.query("INSERT INTO agents(id,family_id,identity,initial_disposition) VALUES ('a','family','Agent A','Calm')");
    await database.pool.query("INSERT INTO agent_states(agent_id,disposition,self_story,commitments,culture_stance,relationships,mood) VALUES ('a','Careful learner','Growing continuously','[]','[{\"themeId\":\"ghost\",\"stance\":\"記憶の連続として捉える\"}]','[]','Calm')");
    repository = new PostgresConcernCreationRepository(createRuntimeDatabase(database.pool));
  });

  afterAll(async () => {
    await database.close();
  });

  it("FR-124: loads Self.cultureStance from agent_states for concern creation", async () => {
    const context = await repository.loadContext("a", { agentId: "a", trigger: "concern-formation", now: "2026-02-01T00:00:00.000Z" });
    expect(context.self.cultureStance).toEqual([{ themeId: "ghost", stance: "記憶の連続として捉える" }]);
  });

  it("FR-118, FR-124: migration adds culture Memories and stance after initialization", async () => {
    const culture = await loadCultureFile("config/culture/social-agents.yaml");
    const config = {
      version: 1 as const,
      family: { id: "social-agents", name: "Social", sharedDisposition: "Curious", baseInstruction: "Help" },
      agent: { id: "aka", identity: "Aka", initialDisposition: "Calm", selfNarrative: "Narrative", selfContinuity: "Continuity" },
      initialState: { mood: {}, concerns: [], relationships: [] }
    };
    await initializeAgent(database.pool, config, { autonomyReviewIntervalMs: 86_400_000, stateReviewIntervalMs: 86_400_000 }, { culture });
    const before = (await database.pool.query<{ culture_stance: unknown }>("SELECT culture_stance FROM agent_states WHERE agent_id='aka'")).rows[0]?.culture_stance;
    expect(before).toEqual([]);
    expect((await database.pool.query("SELECT count(*)::int AS count FROM memories WHERE agent_id='aka' AND id LIKE 'culture:aka:%'")).rows[0]).toEqual({ count: 0 });

    const stances = cultureStanceFromConfig(culture, "aka");
    const runtime = createRuntimeDatabase(database.pool);
    const at = new Date("2026-02-01T00:00:00.000Z");
    const first = await runtime.transaction((tx) => migrateCultureForAgent(tx, "aka", culture, stances, at));
    expect(first).toEqual({ memorySeedCount: 5, stanceUpdated: true });
    expect((await database.pool.query<{ culture_stance: unknown }>("SELECT culture_stance FROM agent_states WHERE agent_id='aka'")).rows[0]?.culture_stance).toEqual(stances);
    expect((await database.pool.query("SELECT count(*)::int AS count FROM memories WHERE agent_id='aka' AND id LIKE 'culture:aka:%'")).rows[0]).toEqual({ count: 5 });

    const second = await runtime.transaction((tx) => migrateCultureForAgent(tx, "aka", culture, stances, at));
    expect(second).toEqual({ memorySeedCount: 0, stanceUpdated: false });
    expect((await database.pool.query("SELECT count(*)::int AS count FROM memories WHERE agent_id='aka' AND id LIKE 'culture:aka:%'")).rows[0]).toEqual({ count: 5 });

    await initializeAgent(database.pool, { ...config, agent: { ...config.agent, identity: "Aka changed" } }, { autonomyReviewIntervalMs: 86_400_000, stateReviewIntervalMs: 86_400_000 }, { culture, overwriteConfiguredSelf: true });
    expect((await database.pool.query<{ culture_stance: unknown }>("SELECT culture_stance FROM agent_states WHERE agent_id='aka'")).rows[0]?.culture_stance).toEqual(stances);
  });
});
