import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { MemoryUpdateHandler } from "../../src/application/memory-update.js";
import { PostgresMemoryUpdateRepository } from "../../src/infrastructure/persistence/postgres-memory-update-repository.js";
import { PostgresMemoryTopicAssignmentService } from "../../src/infrastructure/persistence/postgres-memory-topic-assignment.js";
import { createRuntimeDatabase } from "../../src/infrastructure/persistence/runtime-database.js";
import type { DomainEvent } from "../../src/domain/contracts.js";
import { createIntegrationDatabase, integrationDatabaseConfigured } from "../support/integration-database.js";

const describeDatabase = integrationDatabaseConfigured() ? describe : describe.skip;

const event = (ids: string[]): DomainEvent => ({
  id: "memory-update-event",
  agentId: "a",
  kind: "internal",
  occurredAt: "2026-10-31T00:00:00.000Z",
  payload: {
    targetKind: "memory-update",
    sourceEventId: "event-1",
    sourceKind: "memory-update",
    sourceId: "memory-update-event",
    intents: [
      { content: "ユーザーAは技術の話を好む", evidenceEventIds: [ids[0] ?? "event-1"], confidence: "medium", target: "semantic" },
      { content: "低確度の推測", evidenceEventIds: [ids[0] ?? "event-1"], confidence: "low", target: "episodic" }
    ]
  }
});

describeDatabase("memory-update Event", () => {
  let database: ReturnType<typeof createIntegrationDatabase>;
  let pool: Pool;
  let sequence = 0;
  beforeAll(async () => {
    database = createIntegrationDatabase(); pool = database.pool;
    await database.prepare();
    await pool.query("INSERT INTO agent_families(id,name) VALUES ('family','Family')");
    await pool.query("INSERT INTO agents(id,family_id) VALUES ('a','family')");
    await pool.query("INSERT INTO agent_states(agent_id,commitments,mood) VALUES ('a','[]','Calm')");
    await pool.query("INSERT INTO events(id,agent_id,kind,observation,source,status,occurred_at) VALUES ('event-1','a','user-message','{}','test','completed','2026-10-31T00:00:00Z')");
  });
  afterAll(async () => {
    await database.close();
  });

  it("FR-58, FR-61, AC-13: applies intents without an LLM and is idempotent", async () => {
    const embedded: string[] = [];
    const handler = new MemoryUpdateHandler(new PostgresMemoryUpdateRepository(createRuntimeDatabase(pool), { next: () => `id-${String(++sequence)}` }, () => new Date("2026-10-31T00:00:00Z"), undefined, {
      prepareMemory: (content) => {
        embedded.push(content);
        return Promise.resolve({ status: "ready" as const, vector: Array.from({ length: 768 }, () => 0), model: "fake", dimension: 768 });
      }
    }));
    const first = await handler.handle(event(["event-1"]));
    expect(first.map(({ result }) => result.operation)).toEqual(["create", "no-op"]);
    const second = await handler.handle(event(["event-1"]));
    expect(second.map(({ result }) => result.operation)).toEqual(["create", "no-op"]);
    expect((await pool.query<{ count: number }>("SELECT count(*)::int AS count FROM memories WHERE content='ユーザーAは技術の話を好む'")).rows[0]).toEqual({ count: 1 });
    expect((await pool.query<{ embedding_model: string; has_embedding: boolean }>("SELECT embedding_model,embedding IS NOT NULL AS has_embedding FROM memories WHERE content='ユーザーAは技術の話を好む'")).rows[0]).toEqual({ embedding_model: "fake", has_embedding: true });
    expect((await pool.query<{ count: number }>("SELECT count(*)::int AS count FROM memory_mutations WHERE source_event_id='event-1' AND source_id='memory-update-event'")).rows[0]?.count).toBe(2);
    expect((await pool.query("SELECT 1 FROM concern_reevaluation_batches WHERE agent_id='a'")).rowCount).toBe(0);
    expect((await pool.query("SELECT id FROM autonomous_schedules WHERE kind='concern-due'")).rowCount).toBe(0);
    expect(embedded).toEqual(["ユーザーAは技術の話を好む", "低確度の推測", "ユーザーAは技術の話を好む", "低確度の推測"]);
  });

  it("FR-90, NFR-11: updates a Memory embedding and reassigns its topic cluster", async () => {
    const oldVector = Array.from({ length: 768 }, (_, index) => index === 1 ? 1 : 0);
    const newVector = Array.from({ length: 768 }, (_, index) => index === 0 ? 1 : 0);
    await pool.query("INSERT INTO memories(id,agent_id,kind,content,occurred_at,created_at,embedding,embedding_model,embedding_dimension) VALUES ('cluster-update-memory','a','semantic','クラスタ更新するMemory',now(),now(),$1::vector,'fake',768)", [`[${oldVector.join(",")}]`]);
    await pool.query("INSERT INTO memory_subjects(memory_id,subject_id) VALUES ('cluster-update-memory','user-main')");
    const assignment = new PostgresMemoryTopicAssignmentService(createRuntimeDatabase(pool));
    expect(await assignment.assignNewMemory("cluster-update-memory")).toBe(1);
    const handler = new MemoryUpdateHandler(new PostgresMemoryUpdateRepository(createRuntimeDatabase(pool), { next: () => "cluster-update-id" }, () => new Date("2026-10-31T00:00:00Z"), undefined, { prepareMemory: () => Promise.resolve({ status: "ready" as const, vector: newVector, model: "fake", dimension: 768 }) }));
    const updateEvent: DomainEvent = { ...event(["event-1"]), id: "memory-update-cluster-event", payload: { targetKind: "memory-update", sourceEventId: "event-1", sourceKind: "memory-update", sourceId: "memory-update-cluster-event", intents: [{ content: "クラスタ更新するMemory", evidenceEventIds: ["event-1"], confidence: "medium", target: "semantic" }], subjectsByIntent: [["user-main"]] } };
    await handler.handle(updateEvent);
    const cluster = (await pool.query<{ centroid: string; size: number }>("SELECT centroid::text AS centroid,size FROM person_topic_clusters WHERE observer_agent_id='a' AND subject_id='user-main' AND cluster_id='topic:cluster-update-memory'")).rows[0];
    expect(cluster?.size).toBe(1);
    expect((await pool.query("SELECT 1 FROM person_topic_assignments WHERE memory_id='cluster-update-memory' AND subject_id='user-main'")).rowCount).toBe(1);
  });
});
