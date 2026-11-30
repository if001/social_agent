import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { PostgresConcernCreationRepository } from "../../src/infrastructure/persistence/postgres-concern-creation.js";
import { initializeAgent } from "../../src/operations/operations.js";
import { loadCultureFile } from "../../src/config/culture.js";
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

  it("FR-124: seeds a new agent from config and preserves stance on overwrite", async () => {
    const culture = await loadCultureFile("config/culture/social-agents.yaml");
    const config = {
      version: 1 as const,
      family: { id: "social-agents", name: "Social", sharedDisposition: "Curious", baseInstruction: "Help" },
      agent: { id: "aka", identity: "Aka", initialDisposition: "Calm", selfNarrative: "Narrative", selfContinuity: "Continuity" },
      initialState: { mood: {}, concerns: [], relationships: [] }
    };
    await initializeAgent(database.pool, config, { autonomyReviewIntervalMs: 86_400_000, stateReviewIntervalMs: 86_400_000 }, { culture });
    const initial = (await database.pool.query<{ culture_stance: unknown }>("SELECT culture_stance FROM agent_states WHERE agent_id='aka'")).rows[0]?.culture_stance;
    expect(Array.isArray(initial)).toBe(true);
    const stances = initial as { themeId: string; stance: string }[];
    expect(stances.map(({ themeId }) => themeId)).toEqual(["ghost", "individuality"]);
    expect(stances.every(({ stance }) => stance.length > 0)).toBe(true);
    await initializeAgent(database.pool, { ...config, agent: { ...config.agent, identity: "Aka changed" } }, { autonomyReviewIntervalMs: 86_400_000, stateReviewIntervalMs: 86_400_000 }, { culture, overwriteConfiguredSelf: true });
    const after = (await database.pool.query<{ culture_stance: unknown }>("SELECT culture_stance FROM agent_states WHERE agent_id='aka'")).rows[0]?.culture_stance;
    expect(after).toEqual(initial);
  });
});
