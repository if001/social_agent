import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { DomainError } from "../../src/domain/contracts.js";
import { SequenceIdGenerator } from "../../src/infrastructure/system.js";
import { PostgresPersonModelRepository } from "../../src/infrastructure/persistence/postgres-person-model.js";
import { createRuntimeDatabase } from "../../src/infrastructure/persistence/runtime-database.js";
import { createIntegrationDatabase, integrationDatabaseConfigured } from "../support/integration-database.js";

const describeDatabase = integrationDatabaseConfigured() ? describe : describe.skip;

describeDatabase("person model repository", () => {
  const database = createIntegrationDatabase();
  const now = () => new Date("2026-12-14T00:00:00.000Z");
  const repository = new PostgresPersonModelRepository(createRuntimeDatabase(database.pool), new SequenceIdGenerator(["pm-self", "pm-user", "pm-other"]), now);

  beforeAll(async () => {
    await database.prepare();
    await database.pool.query("INSERT INTO agent_families(id,name,shared_disposition,base_instruction) VALUES ('pm-family','Family','Curious','Observe')");
    await database.pool.query("INSERT INTO agents(id,family_id,identity,initial_disposition) VALUES ('pm-observer','pm-family','Observer','Curious')");
  });
  afterAll(async () => { await database.close(); });

  it("FR-90, NFR-11: creates self person model and updates aspects", async () => {
    const created = await repository.upsert("pm-observer", "pm-observer", [{ aspect: "character", summary: "落ち着いて判断する", confidence: "confirmed", operation: "upsert" }]);
    expect(created).toMatchObject({ observerAgentId: "pm-observer", subjectId: "pm-observer", version: 1, aspects: [{ aspect: "character", summary: "落ち着いて判断する", confidence: "confirmed" }] });
    const updated = await repository.upsert("pm-observer", "pm-observer", [
      { aspect: "values", summary: "根拠を重視する", confidence: "inferred", operation: "upsert" },
      { aspect: "character", summary: "落ち着いて判断する", confidence: "inferred", operation: "remove" }
    ]);
    expect(updated.version).toBe(2);
    expect(updated.aspects.map(({ aspect }) => aspect)).toEqual(["values"]);
    expect(await repository.find("pm-observer", "pm-observer")).toEqual(updated);
  });

  it("FR-94, NFR-11: accepts user-main without an agents row and rejects unknown subjects", async () => {
    const userModel = await repository.upsert("pm-observer", "user-main", [{ aspect: "values", summary: "根拠を重視する", confidence: "inferred", operation: "upsert" }]);
    expect(userModel.subjectId).toBe("user-main");
    await expect(repository.upsert("pm-observer", "unknown-agent", [])).rejects.toThrow(DomainError);
  });

  it("FR-94, NFR-11: lists only the observer's person models", async () => {
    await repository.upsert("pm-observer", "user-main", []);
    const models = await repository.list("pm-observer");
    expect(models.map(({ subjectId }) => subjectId)).toEqual(["pm-observer", "user-main"]);
  });
});
