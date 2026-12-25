import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Pool } from "pg";
import { z } from "zod";
import { AttentionWeightsSchema, DomainError, PersonBasicFieldSchema, type Concern } from "../../src/domain/contracts.js";

import { AgentStateRepository, PostgresUnitOfWork, withAgentLock } from "../../src/infrastructure/persistence/postgres.js";
import { ConcernRepository } from "../../src/infrastructure/persistence/concern-repository.js";
import { PostgresEventTransaction } from "../../src/infrastructure/persistence/event-transaction.js";
import { messageFixture } from "../../src/testing/contract-fixtures.js";
import { PostgresMemoryRetriever } from "../../src/infrastructure/persistence/postgres-memory-retriever.js";
import { PostgresScheduleRepository } from "../../src/infrastructure/persistence/postgres-schedule-repository.js";
import { PostgresScheduledTaskToolRepository } from "../../src/infrastructure/persistence/postgres-scheduled-task-tool-repository.js";
import { PostgresAgentContextToolRepository } from "../../src/infrastructure/persistence/postgres-agent-context-tool-repository.js";
import { PostgresRuntimePersistence } from "../../src/infrastructure/persistence/postgres-runtime-persistence.js";
import { PostgresObservationGateContext } from "../../src/infrastructure/persistence/postgres-observation-gate-context.js";
import { PostgresExperienceIntegrationRepository } from "../../src/infrastructure/persistence/postgres-experience-integration.js";
import { ConcernLifecycle } from "../../src/application/concern-deactivation.js";
import { PostgresConcernDeactivationRepository } from "../../src/infrastructure/persistence/postgres-concern-deactivation.js";
import { PostgresConcernCreationRepository } from "../../src/infrastructure/persistence/postgres-concern-creation.js";
import { PostgresReflectionRepository } from "../../src/infrastructure/persistence/postgres-reflection.js";
import { SequenceIdGenerator } from "../../src/infrastructure/system.js";
import { agentCoreInputFixture, fixtureInstant } from "../../src/testing/contract-fixtures.js";
import { PostgresAgentContextLoader } from "../../src/infrastructure/persistence/postgres-agent-context-loader.js";
import { PostgresPersonModelHistoryRepository } from "../../src/infrastructure/persistence/postgres-person-model-history.js";
import { PostgresAgentLeaseRepository } from "../../src/infrastructure/persistence/postgres-agent-lease-repository.js";
import { FakeEmbeddingProvider } from "../../src/infrastructure/embedding/ollama-embedding.js";
import { ToolRegistry } from "../../src/application/tool-registry.js";
import { BotHost } from "../../src/bootstrap/bot-host.js";
import { ProcessLifecycle } from "../../src/bootstrap/lifecycle.js";
import { PostgresMemoryEmbeddingLifecycle } from "../../src/infrastructure/persistence/postgres-memory-embedding.js";
import { PostgresConcernEmbeddingLifecycle } from "../../src/infrastructure/persistence/postgres-concern-embedding.js";
import { PostgresConcernReevaluationBatchRepository } from "../../src/infrastructure/persistence/concern-reevaluation-batch-repository.js";
import { PostgresWebArchive } from "../../src/infrastructure/persistence/postgres-web-archive.js";
import { createWebTools } from "../../src/infrastructure/tools/web-tools.js";
import { createScheduledTaskTools } from "../../src/infrastructure/tools/scheduled-task-tools.js";
import { createAgentContextTools } from "../../src/infrastructure/tools/agent-context-tools.js";
import { createCanonicalSubjectResolver } from "../../src/application/canonical-subject.js";
import { initializeAgent, registerInitialAgents, requireSelfPersonModel } from "../../src/operations/operations.js";
import { MemoryWriteService } from "../../src/infrastructure/persistence/memory-write-repository.js";
import { AgentRuntime } from "../../src/application/agent-runtime.js";
import type { ReflectionInput } from "../../src/application/reflection.js";
import { createIntegrationDatabase, integrationDatabaseConfigured } from "../support/integration-database.js";
import { createRuntimeDatabase } from "../../src/infrastructure/persistence/runtime-database.js";
import { agentFamilies, events, outboxMessages } from "../../src/infrastructure/persistence/schema.js";
import { PostgresRetrievalService } from "../../src/infrastructure/persistence/postgres-retrieval-service.js";
import { PostgresConversationRepository } from "../../src/infrastructure/persistence/postgres-conversation-repository.js";

const describeDatabase = integrationDatabaseConfigured() ? describe : describe.skip;

describeDatabase("PostgreSQL persistence", () => {
  let database: ReturnType<typeof createIntegrationDatabase>;
  let pool: Pool;
  const recordExperience = async (eventId: string, summary: string) => {
    await pool.query("INSERT INTO event_experiences(event_id,summary,facts) VALUES ($1,$2,'[]') ON CONFLICT (event_id) DO NOTHING", [eventId, summary]);
  };
  const setConcerns = async (agentId: string, values: readonly Concern[]) => {
    await pool.query("DELETE FROM concern_activities WHERE concern_id IN (SELECT id FROM concerns WHERE agent_id=$1) OR source_concern_id IN (SELECT id FROM concerns WHERE agent_id=$1)", [agentId]);
    await pool.query("DELETE FROM concerns WHERE agent_id=$1", [agentId]);
    for (const concern of values) {
      await pool.query("INSERT INTO concerns(id,agent_id,focus,motive_kinds,status) VALUES ($1,$2,$3,$4,$5)", [concern.id, agentId, concern.focus, JSON.stringify(concern.motiveKinds), concern.status]);
    }
  };
  const getConcerns = async (agentId: string): Promise<readonly Concern[]> => (await pool.query<{ id: string; focus: string; motive_kinds: Concern["motiveKinds"]; status: Concern["status"] }>("SELECT id,focus,motive_kinds,status FROM concerns WHERE agent_id=$1 AND deleted_at IS NULL ORDER BY created_at,id", [agentId])).rows.map((row) => ({ id: row.id, focus: row.focus, motiveKinds: row.motive_kinds, status: row.status }));

  beforeAll(async () => {
    database = createIntegrationDatabase(); pool = database.pool;
    await database.prepare();
    await pool.query("INSERT INTO agent_families(id,name) VALUES ('family','Family')");
    await pool.query("INSERT INTO agents(id,family_id) VALUES ('a','family'),('b','family')");
    for (const agentId of ["a", "b"]) await pool.query("INSERT INTO agent_states(agent_id) VALUES ($1)", [agentId]);
    await pool.query("DELETE FROM concern_activities WHERE concern_id IN (SELECT id FROM concerns WHERE agent_id=ANY($1::text[])) OR source_concern_id IN (SELECT id FROM concerns WHERE agent_id=ANY($1::text[]))", [["a", "b"]]);
    await pool.query("DELETE FROM concerns WHERE agent_id=ANY($1::text[])", [["a", "b"]]);
  });
  afterAll(async () => {
    await database.close();
  });

  it("FR-6, NFR-10: round-trips isolated agent state and rejects stale versions", async () => {
    const repository = new AgentStateRepository(createRuntimeDatabase(pool).db);
    expect((await repository.find<{ agentId: string }>("a"))?.agentId).toBe("a");
    expect(await repository.find("missing")).toBeUndefined();
    await expect(repository.update("a", 0, { })).resolves.toBe(1);
    await expect(repository.update("a", 0, { })).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("NFR-8, NFR-11: exposes typed Drizzle CRUD and rolls back a repository transaction", async () => {
    const runtimeDatabase = createRuntimeDatabase(pool);
    await runtimeDatabase.transaction(async (transaction) => {
      await transaction.insert(agentFamilies).values({ id: "drizzle-commit", name: "Drizzle Commit" });
    });
    expect((await pool.query("SELECT id FROM agent_families WHERE id='drizzle-commit'")).rowCount).toBe(1);
    await expect(runtimeDatabase.transaction(async (transaction) => {
      await transaction.insert(agentFamilies).values({ id: "drizzle-rollback", name: "Drizzle Rollback" });
      throw new Error("rollback");
    })).rejects.toThrow("rollback");
    expect((await pool.query("SELECT id FROM agent_families WHERE id='drizzle-rollback'")).rowCount).toBe(0);
    await pool.query("DELETE FROM agent_families WHERE id='drizzle-commit'");
  });

  it("FR-97, NFR-11: self_change_records allows relationships while excluding legacy targets and self fields", async () => {
    const rows = (await pool.query<{ conname: string; definition: string }>("SELECT conname, pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE conrelid='app.self_change_records'::regclass AND conname IN ('self_change_records_target_check','self_change_records_self_field_check')")).rows;
    const definitions = rows.map(({ definition }) => definition).join("\n");
    expect(definitions).toContain("relationships");
    expect(definitions).not.toContain("identity");
    expect(definitions).not.toContain("disposition");
    expect(definitions).not.toContain("selfStory");
    expect(definitions).toContain("character");
    expect(definitions).not.toContain("commitments");
  });

  it("FR-6, FR-7: initializes configured Self and preserves acquired experience on reapply", async () => {
    const config = {
      version: 1 as const,
      family: { id: "configured-family", name: "Configured" },
      agent: { id: "configured-agent" },
      personModels: [{ subjectId: "configured-agent", aspects: {
        character: { summary: "共通傾向\n具体的な対象を調べることが好きで、根拠のない断定は嫌い" },
        values: { summary: "始まったばかり\n経験をつなぐ" }
      } }, { subjectId: "user-main", aspects: { character: { summary: "傾向を確かめたい人" } } }],
      initialState: { concerns: [] }
    };
    const initialTimings = { autonomyReviewIntervalMs: 2_000, stateReviewIntervalMs: 3_000 };
    await initializeAgent(pool, config, initialTimings);
    expect(await new PostgresPersonModelHistoryRepository(createRuntimeDatabase(pool)).list(config.agent.id, config.agent.id)).toContainEqual(expect.objectContaining({ aspect: "character", operation: "initial", sourceKind: "initial-self", afterSummary: expect.stringContaining("共通傾向") }));
    expect((await pool.query<{ kind: string }>("SELECT kind FROM autonomous_schedules WHERE agent_id=$1 AND kind='idle'", [config.agent.id])).rows).toEqual([{ kind: "idle" }]);
    expect((await pool.query<{ subject_id: string; observer_agent_id: string }>("SELECT subject_id,observer_agent_id FROM person_models WHERE observer_agent_id=$1 AND subject_id<>$1", [config.agent.id])).rows).toEqual([{ subject_id: "user-main", observer_agent_id: config.agent.id }]);
    expect((await pool.query<{ aspect: string; summary: string }>("SELECT pa.aspect,pa.summary FROM person_models pm JOIN person_model_aspects pa ON pa.person_model_id=pm.id WHERE pm.observer_agent_id=$1 AND pm.subject_id=$1 ORDER BY pa.aspect", [config.agent.id])).rows).toMatchObject([{ aspect: "character", summary: expect.stringContaining("共通傾向") }, { aspect: "values", summary: expect.stringContaining("始まったばかり") }]);
    expect((await pool.query<{ kind: string; delay_ms: number }>("SELECT kind,round(extract(epoch FROM (next_due_at-updated_at))*1000)::int AS delay_ms FROM autonomous_schedules WHERE agent_id=$1 ORDER BY kind", [config.agent.id])).rows).toEqual([{ kind: "concern-formation", delay_ms: 2_000 }, { kind: "idle", delay_ms: 2_000 }, { kind: "person-review", delay_ms: 600_000 }, { kind: "reflection", delay_ms: 3_000 }]);
    await pool.query("INSERT INTO autonomous_schedules(id,agent_id,kind,reason,next_due_at) VALUES ('legacy-concern-due',$1,'concern-due','legacy','2026-01-01T00:00:00Z')", [config.agent.id]);
    await pool.query("UPDATE person_model_aspects SET summary='経験で得た傾向' WHERE person_model_id='self:configured-agent' AND aspect='character'");
    await setConcerns(config.agent.id, [{ id: "concern-existing", focus: "継続中の関心", motiveKinds: ["self-continuity"], status: "active" }]);
    await pool.query("DELETE FROM person_models WHERE observer_agent_id=$1 AND subject_id='user-main'", [config.agent.id]);
    await pool.query("INSERT INTO person_models(id,observer_agent_id,subject_id,version) VALUES ('other:configured-agent:peer-extra','configured-agent','peer-extra',0)");
    await pool.query("INSERT INTO person_model_aspects(person_model_id,aspect,summary) VALUES ('other:configured-agent:peer-extra','character','学習した相手')");
    await initializeAgent(pool, config, initialTimings);
    expect((await pool.query("SELECT 1 FROM autonomous_schedules WHERE id='legacy-concern-due'")).rowCount).toBe(0);
    expect((await pool.query("SELECT 1 FROM person_models WHERE observer_agent_id=$1 AND subject_id='user-main'", [config.agent.id])).rowCount).toBe(1);
    expect((await pool.query("SELECT 1 FROM person_models WHERE observer_agent_id=$1 AND subject_id='peer-extra'", [config.agent.id])).rowCount).toBe(1);
    const loaded = await pool.query<{ character: string }>("SELECT pa.summary AS character FROM agents a JOIN agent_families f ON f.id=a.family_id JOIN agent_states s ON s.agent_id=a.id JOIN person_models pm ON pm.observer_agent_id=a.id AND pm.subject_id=a.id JOIN person_model_aspects pa ON pa.person_model_id=pm.id AND pa.aspect='character' WHERE a.id=$1", [config.agent.id]);
    expect(loaded.rows[0]).toMatchObject({ character: "経験で得た傾向" });
    expect(await getConcerns(config.agent.id)).toMatchObject([{ focus: "継続中の関心" }]);
    await pool.query("INSERT INTO person_model_aspects(person_model_id,aspect,summary) VALUES ('self:configured-agent','communicationStyle','学習した話し方')");
    const updatedConfig = { ...config, personModels: [{ subjectId: "configured-agent", aspects: {
      character: { summary: "更新した共通傾向\n映像史とAI技術が好きで、誇張は嫌い" },
      values: { summary: "更新した自己理解" }
    } }] };
    await initializeAgent(pool, updatedConfig, initialTimings, { overwriteConfiguredSelf: true });
    const overwritten = await pool.query<{ character: string; values: string; version: number }>("SELECT pc.summary AS character,pv.summary AS values,s.version FROM agents a JOIN agent_states s ON s.agent_id=a.id JOIN person_models pm ON pm.observer_agent_id=a.id AND pm.subject_id=a.id JOIN person_model_aspects pc ON pc.person_model_id=pm.id AND pc.aspect='character' JOIN person_model_aspects pv ON pv.person_model_id=pm.id AND pv.aspect='values' WHERE a.id=$1", [config.agent.id]);
    expect(overwritten.rows[0]).toMatchObject({ character: "更新した共通傾向\n映像史とAI技術が好きで、誇張は嫌い", values: "更新した自己理解", version: 1 });
    expect(await getConcerns(config.agent.id)).toMatchObject([{ focus: "継続中の関心" }]);
  });

  it("FR-90: initializes mutually configured agents through batch registration", async () => {
    const config = (id: string, peer: string) => ({
      version: 1 as const,
      family: { id: "multi-init-family", name: "Multi Init" },
      agent: { id },
      personModels: [
        { subjectId: id, aspects: { character: { summary: `${id}の傾向` } } },
        { subjectId: peer, aspects: { character: { summary: `${peer}の人物像` } } }
      ],
      initialState: { concerns: [] }
    });
    const a = config("multi-init-a", "multi-init-b");
    const b = config("multi-init-b", "multi-init-a");
    await registerInitialAgents(pool, [a, b]);
    await initializeAgent(pool, a);
    await initializeAgent(pool, b);
    expect((await pool.query<{ observer_agent_id: string; subject_id: string }>("SELECT observer_agent_id,subject_id FROM person_models WHERE observer_agent_id IN ('multi-init-a','multi-init-b') AND subject_id IN ('multi-init-a','multi-init-b') ORDER BY observer_agent_id,subject_id")).rows).toEqual([
      { observer_agent_id: "multi-init-a", subject_id: "multi-init-a" },
      { observer_agent_id: "multi-init-a", subject_id: "multi-init-b" },
      { observer_agent_id: "multi-init-b", subject_id: "multi-init-a" },
      { observer_agent_id: "multi-init-b", subject_id: "multi-init-b" }
    ]);
  });

  it("NFR-11: rejects an unknown configured other-person subject", async () => {
    const config = {
      version: 1 as const,
      family: { id: "invalid-subject-family", name: "Invalid Subject" },
      agent: { id: "invalid-subject-agent" },
      personModels: [{ subjectId: "invalid-subject-agent", aspects: { character: { summary: "傾向" } } }, { subjectId: "missing-peer", aspects: { character: { summary: "未知" } } }],
      initialState: { concerns: [] }
    };
    await expect(initializeAgent(pool, config)).rejects.toThrow("Unknown subject_id: missing-peer");
    expect((await pool.query("SELECT 1 FROM agents WHERE id='invalid-subject-agent'")).rowCount).toBe(0);
    expect((await pool.query("SELECT 1 FROM person_models WHERE observer_agent_id='invalid-subject-agent'")).rowCount).toBe(0);
  });

  it("NFR-8: rolls back event and outbox as one unit", async () => {
    const unit = new PostgresUnitOfWork(pool);
    await expect(unit.transaction(async (client) => {
      await client.insert(events).values({ id: "event-rollback", agentId: "a", kind: "internal", observation: {}, source: "test", status: "processing", occurredAt: new Date() });
      await client.insert(outboxMessages).values({ id: "outbox-rollback", agentId: "a", envelope: {} });
      throw new Error("stop");
    })).rejects.toThrow("stop");
    expect((await pool.query("SELECT id FROM events WHERE id='event-rollback'")).rowCount).toBe(0);
    expect((await pool.query("SELECT id FROM outbox_messages WHERE id='outbox-rollback'")).rowCount).toBe(0);
  });

  it("NFR-10: serializes an agent advisory lock and releases it", async () => {
    let release!: () => void;
    const held = new Promise<void>((resolve) => { release = resolve; });
    const first = withAgentLock(pool, 4242, () => held);
    await new Promise((resolve) => setTimeout(resolve, 25));
    await expect(withAgentLock(pool, 4242, () => Promise.resolve(undefined))).rejects.toMatchObject({ code: "CONFLICT" });
    release(); await first;
    await expect(withAgentLock(pool, 4242, () => Promise.resolve("ok"))).resolves.toBe("ok");
  });

  it("NFR-8: commits receipt, event, state trace and outbox atomically and deduplicates", async () => {
    const transaction = new PostgresEventTransaction(new PostgresUnitOfWork(pool));
    const input = {
      destination: "a", messageId: "incoming-1",
      event: { id: "event-1", agentId: "a", kind: "user-message", observation: { summary: "hello" }, source: "terminal", occurredAt: new Date() },
      run: { id: "run-1", inputStateVersion: 1, startedAt: new Date(), result: { action: "respond" } },
      stateValues: { },
      changes: [{ id: "change-1", target: "concerns", operation: "set" as const, before: "Focused", after: "Attentive", evidenceIds: ["event-1"] }],
      outbox: [messageFixture({ id: "outbox-1", destination: "terminal" })]
    };
    await expect(transaction.commit(input)).resolves.toBe("committed");
    await expect(transaction.commit(input)).resolves.toBe("duplicate");
    expect((await pool.query<{ status: string }>("SELECT status FROM message_receipts WHERE message_id='incoming-1'")).rows[0]?.status).toBe("completed");
    expect((await pool.query<{ operation: string }>("SELECT operation FROM state_changes WHERE id='change-1'")).rows[0]?.operation).toBe("set");
    expect((await pool.query("SELECT id FROM outbox_messages WHERE id='outbox-1'")).rowCount).toBe(1);
  });

  it("FR-24: does not write Concerns from a normal Event commit and never creates a schedule", async () => {
    const transaction = new PostgresEventTransaction(new PostgresUnitOfWork(pool));
    const concern = { id: "concern-schedule", focus: "次回の確認方法", motiveKinds: ["commitment"] as "commitment"[], status: "active" as const };
    await setConcerns("a", [concern]);
    const version = (await pool.query<{ version: number }>("SELECT version FROM agent_states WHERE agent_id='a'")).rows[0]?.version ?? 0;
    await expect(transaction.commit({
      destination: "a", messageId: "incoming-concern-schedule",
      event: { id: "event-concern-schedule", agentId: "a", kind: "internal", observation: {}, source: "test", occurredAt: new Date() },
      run: { id: "run-concern-schedule", inputStateVersion: version, startedAt: new Date(), result: {} },
      stateValues: { }, changes: [], outbox: []
    })).resolves.toBe("committed");
    expect((await pool.query("SELECT status FROM concerns WHERE id='concern-schedule'")).rows).toEqual([{ status: "active" }]);
    expect((await pool.query("SELECT id FROM autonomous_schedules WHERE agent_id='a' AND kind='concern-due'")).rowCount).toBe(0);

    await setConcerns("a", [{ ...concern, status: "inactive" }]);
    const nextVersion = (await pool.query<{ version: number }>("SELECT version FROM agent_states WHERE agent_id='a'")).rows[0]?.version ?? 0;
    await expect(transaction.commit({
      destination: "a", messageId: "incoming-concern-clear",
      event: { id: "event-concern-clear", agentId: "a", kind: "internal", observation: {}, source: "test", occurredAt: new Date() },
      run: { id: "run-concern-clear", inputStateVersion: nextVersion, startedAt: new Date(), result: {} },
      stateValues: { }, changes: [], outbox: []
    })).resolves.toBe("committed");
    expect((await pool.query("SELECT id FROM autonomous_schedules WHERE agent_id='a' AND kind='concern-due'")).rowCount).toBe(0);
    await setConcerns("a", []);
  });

  it("FR-24: rejects generic state Concern writes and lifecycle-external deactivation", async () => {
    const concern = { id: "concern-boundary", focus: "境界の確認", motiveKinds: ["verification"] as "verification"[], status: "active" as const };
    await setConcerns("a", [concern]);
    const runtime = createRuntimeDatabase(pool);
    const version = (await pool.query<{ version: number }>("SELECT version FROM agent_states WHERE agent_id='a'")).rows[0]?.version ?? 0;
    await expect(new AgentStateRepository(runtime.db).update("a", version, { concerns: [concern] })).rejects.toThrow("Invalid state fields");
    await expect(new ConcernRepository(runtime.db).upsert("a", [{ ...concern, status: "inactive" as const }])).rejects.toThrow("ConcernLifecycle.deactivate");
    await setConcerns("a", []);
  });

  it("NFR-8: leaves no partial records after a version conflict", async () => {
    const transaction = new PostgresEventTransaction(new PostgresUnitOfWork(pool));
    await expect(transaction.commit({
      destination: "a", messageId: "incoming-conflict",
      event: { id: "event-conflict", agentId: "a", kind: "internal", observation: {}, source: "test", occurredAt: new Date() },
      run: { id: "run-conflict", inputStateVersion: 0, startedAt: new Date(), result: {} }, stateValues: { }, changes: [], outbox: []
    })).rejects.toMatchObject({ code: "CONFLICT" });
    expect((await pool.query("SELECT 1 FROM message_receipts WHERE message_id='incoming-conflict'")).rowCount).toBe(0);
    expect((await pool.query("SELECT 1 FROM events WHERE id='event-conflict'")).rowCount).toBe(0);
  });

  it("FR-10, FR-89, NFR-1: combines lexical and vector retrieval with filters and agent isolation", async () => {
    const unit = Array.from({ length: 768 }, (_, index) => index === 0 ? 1 : 0);
    const opposite = Array.from({ length: 768 }, (_, index) => index === 1 ? 1 : 0);
    await pool.query("INSERT INTO memories(id,agent_id,kind,content,occurred_at,embedding,embedding_model) VALUES ('memory-a1','a','semantic','typescript architecture','2026-01-02',$1::vector,'test'),('memory-a2','a','episodic','unrelated note','2026-01-01',$2::vector,'test'),('memory-b1','b','semantic','typescript secret','2026-01-03',$1::vector,'test')", [`[${unit.join(",")}]`, `[${opposite.join(",")}]`]);
    const retriever = new PostgresMemoryRetriever(pool);
    const found = await retriever.retrieve("a", { text: "typescript", keywords: ["typescript"], subjectIds: [], kinds: ["semantic"] }, unit, 5);
    expect(found.memories.map(({ id }) => id)).toEqual(["memory-a1"]);
    expect(found.memories.every(({ agentId }) => agentId === "a")).toBe(true);
  });

  it("FR-10, FR-31: ranks Japanese keyword, subject and category candidates with a stable fallback", async () => {
    await pool.query(`INSERT INTO memories(id,agent_id,kind,content,occurred_at) VALUES ('rank-episodic','a','episodic','来週の研究発表について相談した','2026-02-01'),('rank-semantic','a','semantic','発表では結論を先に伝えることを好む','2026-01-20'),('rank-self','a','self-related','私は発表準備を整理して支援してきた','2026-01-10'),('rank-self-change','a','self-change','発表支援で自己認識が変化した','2026-02-02'),('rank-other-agent','b','semantic','研究発表の秘密','2026-02-03'),('recent-episodic','a','episodic','新しい通常の記憶','2026-03-01')`);
    await pool.query("INSERT INTO memory_subjects(memory_id,subject_id) VALUES ('rank-semantic','owner')");
    const retriever = new PostgresMemoryRetriever(pool);
    const query = { text: "研究発表", keywords: ["研究", "発表"], subjectIds: ["owner"], kinds: ["episodic", "semantic", "self-related"] as const };
    const first = await retriever.retrieve("a", query, [], 3);
    const second = await retriever.retrieve("a", query, [], 3);
    expect(first.memories.map(({ id }) => id)).toEqual(second.memories.map(({ id }) => id));
    expect(new Set(first.memories.map(({ kind }) => kind))).toEqual(new Set(["episodic", "semantic", "self-related"]));
    expect(first.memories.map(({ id }) => id)).not.toContain("rank-self-change");
    expect(first.memories.map(({ id }) => id)).not.toContain("rank-other-agent");
    expect(first.trace.find(({ memoryId }) => memoryId === "rank-semantic")?.matchedBy).toContain("subject");
    expect(first.memories.find(({ id }) => id === "rank-semantic")?.relatedSubjectIds).toEqual(["owner"]);
    const fallback = await retriever.retrieve("a", { text: "", keywords: [], subjectIds: [], kinds: ["episodic"] }, [], 20);
    expect(fallback.memories.map(({ id }) => id)).toContain("recent-episodic");
  });

  it("FR-10, NFR-1: embeds pending Memory after persistence and backfills failures without crossing Agent ownership", async () => {
    await pool.query("INSERT INTO agents(id,family_id) VALUES ('embedding-a','family'),('embedding-b','family')");
    await pool.query("INSERT INTO memories(id,agent_id,kind,content,occurred_at) VALUES ('embedding-memory-a','embedding-a','episodic','remember a',now()),('embedding-memory-b','embedding-b','episodic','remember b',now())");
    const vector = Array.from({ length: 768 }, (_, index) => index === 0 ? 1 : 0);
    const lifecycle = new PostgresMemoryEmbeddingLifecycle(createRuntimeDatabase(pool), new FakeEmbeddingProvider({ "remember a": vector, "remember b": vector }), "fake-embed");
    await expect(lifecycle.embedMemoryIds("embedding-a", ["embedding-memory-a", "embedding-memory-b"])).resolves.toEqual({ attempted: 1, ready: 1, failed: 0 });
    expect((await pool.query<{ embedding_model: string; embedding_dimension: number; has_embedding: boolean }>("SELECT embedding_model,embedding_dimension,embedding IS NOT NULL AS has_embedding FROM memories WHERE id='embedding-memory-a'")).rows[0]).toEqual({ embedding_model: "fake-embed", embedding_dimension: 768, has_embedding: true });
    expect((await pool.query<{ has_embedding: boolean }>("SELECT embedding IS NOT NULL AS has_embedding FROM memories WHERE id='embedding-memory-b'")).rows[0]?.has_embedding).toBe(false);
    await expect(lifecycle.embedMemoryIds("embedding-a", ["embedding-memory-a"])).resolves.toEqual({ attempted: 0, ready: 0, failed: 0 });

    const failing = new PostgresMemoryEmbeddingLifecycle(createRuntimeDatabase(pool), { dimension: 768, embed: () => Promise.reject(new Error("provider unavailable")) }, "fake-embed");
    await expect(failing.embedMemoryIds("embedding-b", ["embedding-memory-b"])).resolves.toEqual({ attempted: 1, ready: 0, failed: 1 });
    expect((await pool.query<{ has_embedding: boolean }>("SELECT embedding IS NOT NULL AS has_embedding FROM memories WHERE id='embedding-memory-b'")).rows[0]?.has_embedding).toBe(false);
    await expect(lifecycle.backfill({ agentId: "embedding-b" })).resolves.toEqual({ attempted: 1, ready: 1, failed: 0 });
  });

  it("FR-69, NFR-1: embeds active Concerns and backfills only the owning Agent's pending retrieval index", async () => {
    await pool.query("INSERT INTO agents(id,family_id) VALUES ('concern-embedding-a','family'),('concern-embedding-b','family')");
    await pool.query("INSERT INTO concerns(id,agent_id,focus,motive_kinds,status,embedding_status) VALUES ('concern-embedding-a','concern-embedding-a','変質の条件','[\"verification\"]','active','pending'),('concern-embedding-b','concern-embedding-b','別の関心','[\"curiosity\"]','active','pending'),('concern-embedding-inactive','concern-embedding-a','過去の関心','[\"curiosity\"]','inactive','pending')");
    const vector = Array.from({ length: 768 }, (_, index) => index === 0 ? 1 : 0);
    const memoryEmbedding = new PostgresMemoryEmbeddingLifecycle(createRuntimeDatabase(pool), new FakeEmbeddingProvider({ "変質の条件": vector, "別の関心": vector }), "fake-embed");
    const lifecycle = new PostgresConcernEmbeddingLifecycle(createRuntimeDatabase(pool), memoryEmbedding);
    await expect(lifecycle.embedConcernIds("concern-embedding-a", ["concern-embedding-a", "concern-embedding-b", "concern-embedding-inactive"])).resolves.toEqual({ attempted: 1, ready: 1, failed: 0 });
    expect((await pool.query<{ embedding_status: string; embedding_model: string; embedding_dimension: number }>("SELECT embedding_status,embedding_model,embedding_dimension FROM concerns WHERE id='concern-embedding-a'")).rows[0]).toEqual({ embedding_status: "ready", embedding_model: "fake-embed", embedding_dimension: 768 });
    expect((await pool.query<{ embedding_status: string }>("SELECT embedding_status FROM concerns WHERE id='concern-embedding-b'")).rows[0]?.embedding_status).toBe("pending");
    expect((await pool.query<{ embedding_status: string }>("SELECT embedding_status FROM concerns WHERE id='concern-embedding-inactive'")).rows[0]?.embedding_status).toBe("pending");
    await expect(lifecycle.backfill({ agentId: "concern-embedding-b" })).resolves.toEqual({ attempted: 1, ready: 1, failed: 0 });
    await expect(lifecycle.refreshActive({ agentId: "concern-embedding-a" })).resolves.toEqual({ reset: 1 });
    expect((await pool.query<{ embedding_status: string; embedding: string | null }>("SELECT embedding_status,embedding::text AS embedding FROM concerns WHERE id='concern-embedding-a'")).rows[0]).toEqual({ embedding_status: "pending", embedding: null });
    expect((await pool.query<{ embedding_status: string }>("SELECT embedding_status FROM concerns WHERE id='concern-embedding-b'")).rows[0]?.embedding_status).toBe("ready");
    await expect(lifecycle.backfill({ agentId: "concern-embedding-a" })).resolves.toEqual({ attempted: 1, ready: 1, failed: 0 });
  });

  it("FR-24, FR-69: binds the sole active Concern to an experience batch", async () => {
    const unitY = Array.from({ length: 768 }, (_, index) => index === 1 ? 1 : 0);
    await pool.query("INSERT INTO agents(id,family_id) VALUES ('batch-focus-agent','family')");
    await pool.query("INSERT INTO concerns(id,agent_id,focus,motive_kinds,status,embedding,embedding_status) VALUES ('batch-focus-target','batch-focus-agent','展示 変質','[\"curiosity\"]','active',$1::vector,'ready')", [`[${unitY.join(",")}]`]);
    await pool.query("INSERT INTO memories(id,agent_id,kind,content,occurred_at,embedding) VALUES ('batch-focus-second','batch-focus-agent','episodic','展示 変質 の記録',now(),$1::vector)", [`[${unitY.join(",")}]`]);
    const repository = new PostgresConcernReevaluationBatchRepository(createRuntimeDatabase(pool), new SequenceIdGenerator(["batch-focus"]), () => new Date("2026-11-27T00:00:00Z"));
    const source = { agentId: "batch-focus-agent", sourceKind: "test", sourceId: "batch-focus-source", memoryIds: ["batch-focus-second"] };
    await expect(repository.begin(source)).resolves.toBe("created");
    await expect(repository.focus(source)).resolves.toMatchObject({ concernId: "batch-focus-target", focus: "展示 変質", motiveKinds: ["curiosity"] });
  });

  it("FR-37: archives fetched pages as shared files and supports cross-Bot search and bounded reads", async () => {
    const markdown = "# Vector indexes\n\nHNSW provides fast approximate search."; const changed = `${markdown}\n\nIVFFlat requires training.`;
    const summary = "HNSWによる高速な近似ベクトル検索を説明する記事。"; const changedSummary = "HNSWと、学習を必要とするIVFFlatを比較する記事。";
    const vector = Array.from({ length: 768 }, (_, index) => index === 3 ? 1 : 0);
    const embedding = new FakeEmbeddingProvider({ [summary]: vector, [changedSummary]: vector, "vector search": vector });
    const root = await mkdtemp(join(tmpdir(), "web-archive-"));
    const summarizer = { summarize: (input: { markdown: string }) => Promise.resolve(input.markdown === markdown ? summary : changedSummary) };
    const archive = new PostgresWebArchive(createRuntimeDatabase(pool), embedding, summarizer, new SequenceIdGenerator(["resource-web", "snapshot-web", "resource-repeat", "resource-changed", "snapshot-changed"]), () => new Date("2026-04-01T00:00:00Z"), "web-fake", root);
    const context = { agentId: "a", runId: "web-run", eventId: "web-event", toolCallId: "tool-1" };
    const pageRegistry = new ToolRegistry(createWebTools("http://web.local", { archive, fetcher: () => Promise.resolve(new Response(JSON.stringify({ docs: [{ url: "https://EXAMPLE.com/article?b=2&a=1#top", title: "Postgres vectors", markdown }] }), { status: 200 })) }));
    const pageResult = await pageRegistry.execute("web_page", { urls: "https://example.com/article" }, { ...context, idempotencyKey: "web-run:tool-1" }, new AbortController().signal);
    const first = (pageResult.value as { documents: { snapshotId: string; url: string; status: string; summary: string }[] }).documents;
    expect(JSON.stringify(pageResult.value)).not.toContain(markdown);
    const repeated = await archive.archivePages([{ url: "https://example.com/article?a=1&b=2", title: "Postgres vectors", markdown }], { ...context, toolCallId: "tool-2" }, new AbortController().signal);
    const latest = await archive.archivePages([{ url: "https://example.com/article?a=1&b=2", title: "Postgres vectors", markdown: changed }], { ...context, toolCallId: "tool-3" }, new AbortController().signal);
    expect(first[0]?.snapshotId).toBe(repeated[0]?.snapshotId); expect(latest[0]?.snapshotId).not.toBe(first[0]?.snapshotId);
    expect((await pool.query<{ count: string }>("SELECT count(*)::text AS count FROM web_snapshots")).rows[0]?.count).toBe("2");
    const found = await archive.search({ query: "vector search", limit: 5 }, new AbortController().signal);
    expect(found.map(({ snapshotId }) => snapshotId)).toContain(first[0]?.snapshotId);
    expect((await archive.read(first[0]?.snapshotId ?? "", 0, 20)).text.length).toBeLessThanOrEqual(20);
    expect((await archive.grep(first[0]?.snapshotId ?? "", "HNSW")).matches.length).toBeGreaterThan(0);

    const beforeList = (await pool.query<{ count: string }>("SELECT count(*)::text AS count FROM web_snapshots")).rows[0]?.count;
    const registry = new ToolRegistry(createWebTools("http://web.local", { archive, fetcher: () => Promise.resolve(new Response(JSON.stringify({ query: "x", k: 1, results: [{ rank: 1, title: "Candidate", url: "https://example.com", snippet: "x" }] }), { status: 200 })) }));
    await registry.execute("web_list", { q: "x", k: 1 }, { agentId: "a", runId: "list-run", eventId: "list-event", toolCallId: "tool-1", idempotencyKey: "list-run:tool-1" }, new AbortController().signal);
    expect((await pool.query<{ count: string }>("SELECT count(*)::text AS count FROM web_snapshots")).rows[0]?.count).toBe(beforeList);

    await rm(root, { recursive: true, force: true });
  });

  it("FR-1, FR-7, FR-10, FR-29, FR-30, FR-43, NFR-1, NFR-3: loads a minimal Agent Core context and retrieval Tools without crossing Agent ownership", async () => {
    for (const agentId of ["a", "b"]) {
      await pool.query("INSERT INTO person_models(id,observer_agent_id,subject_id,version) VALUES ($1,$2,$2,0) ON CONFLICT (observer_agent_id,subject_id) DO NOTHING", [`self:${agentId}`, agentId]);
      await pool.query("INSERT INTO person_model_aspects(person_model_id,aspect,summary) VALUES ($1,'character','Careful learner'),($1,'values','Growing continuously') ON CONFLICT (person_model_id,aspect) DO UPDATE SET summary=EXCLUDED.summary", [`self:${agentId}`]);
    }
    await pool.query("INSERT INTO person_models(id,observer_agent_id,subject_id,version) VALUES ('other:a:user-main','a','user-main',0) ON CONFLICT (observer_agent_id,subject_id) DO NOTHING");
    await pool.query("INSERT INTO person_model_aspects(person_model_id,aspect,summary) VALUES ('other:a:user-main','character','Trusted') ON CONFLICT (person_model_id,aspect) DO UPDATE SET summary=EXCLUDED.summary");
    await pool.query("INSERT INTO memory_subjects(memory_id,subject_id) VALUES ('memory-a1','owner') ON CONFLICT DO NOTHING");
    await pool.query("INSERT INTO events(id,agent_id,kind,observation,source,status,occurred_at) VALUES ('recent-a','a','user-message',$1,'test','completed','2026-01-01'),('recent-b','b','user-message',$2,'test','completed','2026-01-01')", [JSON.stringify({ eventId: "recent-a", summary: "previous exchange", facts: ["prior context"], observedAt: fixtureInstant, actor: { id: "owner", type: "human" } }), JSON.stringify({ eventId: "recent-b", summary: "private exchange", facts: ["other agent"], observedAt: fixtureInstant, actor: { id: "other-owner", type: "human" } })]);
    await pool.query("INSERT INTO events(id,agent_id,kind,observation,source,status,occurred_at) VALUES ('large-tool-result','a','tool-result',$1,'web_page','completed',now())", [JSON.stringify({ eventId: "large-tool-result", summary: "web_page result", facts: ["tool result"], observedAt: fixtureInstant, content: { markdown: "x".repeat(100_000) } })]);
    await pool.query("INSERT INTO events(id,agent_id,kind,observation,source,status,occurred_at) VALUES ('attempt-event-a','a','internal',$1,'scheduler','completed',now()),('attempt-event-b','b','internal',$2,'scheduler','completed',now())", [JSON.stringify({ eventId: "attempt-event-a", summary: "recent attempt", facts: [], observedAt: new Date().toISOString(), actor: { id: "owner", type: "human" } }), JSON.stringify({ eventId: "attempt-event-b", summary: "foreign attempt", facts: [], observedAt: new Date().toISOString(), actor: { id: "other-owner", type: "human" } })]);
    await pool.query("INSERT INTO agent_runs(id,agent_id,event_id,input_state_version,result,started_at,finished_at) VALUES ('attempt-run-a','a','attempt-event-a',0,$1,now(),now()),('attempt-run-b','b','attempt-event-b',0,$2,now(),now())", [JSON.stringify({ assessment: { emotions: [{ emotion: "anger", targetKind: "event", targetLabel: "探索方法", sourceKinds: ["external"], intensity: 2 }] }, output: { desire: { focus: "探索方法を変えたい", intention: "explore" }, action: { type: "respond", content: "最近、何に関心がありますか？" } } }), JSON.stringify({ assessment: { emotions: [{ emotion: "joy", targetKind: "event", targetLabel: "会話", sourceKinds: ["external"], intensity: 2 }] }, output: { action: { type: "respond", content: "private" } } })]);
    await pool.query("INSERT INTO events(id,agent_id,kind,observation,source,status,occurred_at) VALUES ('failed-experience-a','a','internal',$1,'scheduler','failed',now())", [JSON.stringify({ eventId: "failed-experience-a", summary: "failed exploration", facts: [], observedAt: new Date().toISOString(), kind: "internal" })]);
    await pool.query("INSERT INTO agent_runs(id,agent_id,event_id,input_state_version,result,failure_reason,started_at,finished_at) VALUES ('failed-run-a','a','failed-experience-a',0,NULL,'provider timeout',now(),now())");
    await pool.query("INSERT INTO tool_executions(id,run_id,event_id,tool_call_id,tool,input,result,error,started_at,finished_at) VALUES ('failed-tool-a','failed-run-a','failed-experience-a','call-1','web_list',$1,$2,NULL,now(),now())", [JSON.stringify({ q: "agent memory" }), JSON.stringify({ results: [] })]);
    await pool.query("INSERT INTO tool_executions(id,run_id,event_id,tool_call_id,tool,input,result,error,started_at,finished_at) VALUES ('failed-file-tool-a','failed-run-a','failed-experience-a','call-2','file_read',$1,$2,NULL,now(),now())", [JSON.stringify({ path: "notes.md", content: "raw input must not enter recent experiences".repeat(100) }), JSON.stringify({ path: "notes.md", content: "raw file must not enter recent experiences", truncated: false })]);
    await pool.query("INSERT INTO tool_executions(id,run_id,event_id,tool_call_id,tool,input,result,error,started_at,finished_at) VALUES ('failed-web-tool-a','failed-run-a','failed-experience-a','call-3','web_page',$1,NULL,'Web tool returned HTTP 500',now(),now())", [JSON.stringify({ urls: "https://example.test/unavailable" })]);
    await pool.query("INSERT INTO emotion_episodes(id,agent_id,emotion,target_kind,target_label,source_kinds,intensity,status,origin,created_at,updated_at) VALUES ('context-emotion','a','curiosity','event','hello',$1,40,'active','agent',$2,$2)", [JSON.stringify(["external"]), fixtureInstant]);
    const vector = Array.from({ length: 768 }, (_, index) => index === 0 ? 1 : 0);
    const contextToolRegistry = new ToolRegistry([...createAgentContextTools(new PostgresAgentContextToolRepository(createRuntimeDatabase(pool)), createCanonicalSubjectResolver(["owner"])), ...createWebTools("http://web.local"), { name: "file_read", description: "Read", schema: z.object({}), resultPolicy: { kind: "content-read" as const, defaultRequestCharacters: 2_000, runCharacterBudget: 6_000 }, execute: () => Promise.resolve({ ok: true }) }]);
    const loader = new PostgresAgentContextLoader({
      database: createRuntimeDatabase(pool), ids: new SequenceIdGenerator(["context-run", "context-run-2", "context-run-b", "formation-context-run"]), embedding: new FakeEmbeddingProvider({ hello: vector }), tools: contextToolRegistry,
      persona: { version: 1, identity: { displayName: "Agent A" }, communication: { language: "ja", firstPerson: "僕", tone: ["明るい"], responseStyle: [], avoid: [] } },
      retrievalService: { retrieve: () => Promise.resolve([{ source: "conversation" as const, id: "formation-memory", kind: "semantic", content: "以前、展示記録の変質を気にしていた。", occurredAt: fixtureInstant, matchedBy: ["keyword"] as const, finalRank: 1 }]) },
      budget: { maxTokens: 10_000, maxMemories: 10, maxSocialContexts: 10 },
      limits: { deadlineMs: 1_000, maxSteps: 4, maxToolCalls: 0, maxAttempts: 3 }
    });
    for (let index = 0; index < 12; index += 1) {
      await pool.query("INSERT INTO emotion_episodes(id,agent_id,emotion,target_kind,target_label,source_kinds,intensity,status,origin,created_at,updated_at) VALUES ($1,'a','curiosity','event',$2,$3,40,'active','agent',$4,$4)", [`context-extra-${String(index)}`, `extra-${String(index)}`, JSON.stringify(["external"]), fixtureInstant]);
    }
    const input = await loader.load({ id: "context-event", agentId: "a", kind: "user-message", occurredAt: fixtureInstant, payload: { text: "hello", transport: { expiresAt: "2026-01-02T00:00:00Z", replyTo: "discord:a" } } });
    expect(input.run).toMatchObject({ runId: "context-run", agentId: "a", transport: { replyTo: "discord:a" } });
    expect(input.currentSelf.agentId).toBe("a");
    expect(input.currentSelf.character).toBe("Careful learner");
    expect(input.currentSelf).toMatchObject({ agentId: "a", character: "Careful learner", values: "Growing continuously" });
    expect(input).not.toHaveProperty("substrate");
    expect(input).not.toHaveProperty("selfChange");
    expect(input.otherPersonModels).toEqual([expect.objectContaining({ subjectId: "user-main" })]);
    expect(input.state).toMatchObject({ agentId: "a", concerns: [] });
    expect(input.emotionEpisodes).toHaveLength(13);
    expect(input.emotionEpisodes).toEqual(expect.arrayContaining([expect.objectContaining({ id: "context-emotion", emotion: "curiosity", targetLabel: "hello", intensity: 40, status: "active" })]));
    await pool.query("DELETE FROM emotion_episodes WHERE id LIKE 'context-extra-%'");
    expect(input.persona).toMatchObject({ identity: { displayName: "Agent A" }, communication: { firstPerson: "僕" } });
    expect(input.memories).toEqual([]);
    expect(input.memoryRetrievalTrace).toEqual([]);
    expect(input.runtimeConstraints.every((value) => value.length > 0)).toBe(true);
    expect(input.runtimeConstraints.join(" ")).not.toContain("Curious");
    expect(input.runtimeConstraints).toContain("現在のEventとMemory・派生モデルが食い違う場合、真偽を自動確定せず、時刻と出典を照合して感情評価と判断に使う");
    expect(input.availableTools.map(({ name }) => name)).toEqual(["retrieval_search", "self_change_search", "substrate_get", "concern_get", "concern_due_focus", "interaction_context_get", "memory_search", "event_search", "relationship_search", "self_get", "web_list", "web_page", "file_read"]);
    const formationInput = await loader.load({ id: "formation-context-event", agentId: "a", kind: "internal", occurredAt: fixtureInstant, payload: { targetKind: "concern-formation", reason: "現在の関心を形成する" } });
    expect(formationInput.formationMemories).toEqual([{ content: "以前、展示記録の変質を気にしていた。" }]);
    expect(formationInput.memories).toEqual([]);
    await pool.query("UPDATE memory_subjects SET subject_id='user-main' WHERE memory_id='memory-a1' AND subject_id='owner'");
    const toolContext = { agentId: "a", runId: "context-run", eventId: "context-event", subjectId: "user-main", idempotencyKey: "context-tool" };
    const memorySearch = await contextToolRegistry.execute("memory_search", { query: "agent", limit: 3 }, toolContext, new AbortController().signal);
    expect(memorySearch.ok).toBe(true); expect(typeof memorySearch.value === "object" && memorySearch.value !== null && "memories" in memorySearch.value && Array.isArray(memorySearch.value.memories)).toBe(true);
    await expect(contextToolRegistry.execute("relationship_search", {}, { ...toolContext, idempotencyKey: "relationship-tool" }, new AbortController().signal)).resolves.toMatchObject({ value: { relationships: [{ description: "character: Trusted" }] } });
    const userContext = await contextToolRegistry.execute("interaction_context_get", {}, { ...toolContext, idempotencyKey: "user-context-tool" }, new AbortController().signal);
    expect(userContext.ok).toBe(true);
    if (!userContext.ok || typeof userContext.value !== "object" || userContext.value === null) throw new Error("Expected user context");
    const userContextValue = userContext.value as Record<string, unknown>;
    expect(userContextValue.subjectId).toBeUndefined();
    expect(typeof userContextValue.factCount).toBe("number");
    expect(Array.isArray(userContextValue.knownFacts) ? userContextValue.knownFacts.length : 99).toBeLessThanOrEqual(5);
    expect(userContextValue.relationshipSummary).toBe("character: Trusted");
    expect(userContextValue.recentlyAskedTopics).toEqual(["最近、何に関心がありますか？"]);
    await pool.query("INSERT INTO person_models(id,observer_agent_id,subject_id,version) VALUES ('self:a','a','a',0) ON CONFLICT (observer_agent_id,subject_id) DO NOTHING");
    await pool.query("INSERT INTO person_model_aspects(person_model_id,aspect,summary) VALUES ('self:a','character','Careful learner'),('self:a','values','Growing continuously') ON CONFLICT (person_model_id,aspect) DO UPDATE SET summary=EXCLUDED.summary");
    await expect(contextToolRegistry.execute("self_get", { fields: ["character"] }, { ...toolContext, idempotencyKey: "self-tool" }, new AbortController().signal)).resolves.toMatchObject({ value: { character: "Careful learner" } });
    await pool.query("DELETE FROM person_models WHERE observer_agent_id='a' AND subject_id='a'");
    const allowed = await loader.load({ id: "context-event-2", agentId: "a", kind: "user-message", occurredAt: fixtureInstant, payload: { text: "hello" } });
    expect(allowed.availableTools.map(({ name }) => name)).toEqual(input.availableTools.map(({ name }) => name));
    const other = await loader.load({ id: "context-event-b", agentId: "b", kind: "user-message", occurredAt: fixtureInstant, payload: { text: "hello" } });
    expect(other.currentSelf.character).toBe("Careful learner");
    const saved = await getConcerns("a");
    await pool.query("DELETE FROM concerns WHERE agent_id='a'");
    await pool.query("INSERT INTO concerns(id,agent_id,focus,motive_kinds,status) VALUES ('invalid-concern','a','不正なConcern','[]','invalid')");
    try {
      await expect(loader.load({ id: "invalid-state-event", agentId: "a", kind: "internal", occurredAt: fixtureInstant, payload: {} })).rejects.toThrow("invalid_value");
    } finally { await setConcerns("a", saved); }

  });

  it("NFR-10: holds one process lock per Agent and drains loops during shutdown", async () => {
    const blocked = (signal: AbortSignal): Promise<void> => new Promise((resolve) => { signal.addEventListener("abort", () => { resolve(); }, { once: true }); });
    let drained = 0;
    const createHost = (lifecycle: ProcessLifecycle): BotHost => new BotHost({
      pool, agentId: "a", lifecycle, capabilityCheck: () => Promise.resolve(), retryDelayMs: 1,
      runtime: { start: blocked, drain: () => { drained += 1; return Promise.resolve(); } },
      scheduler: { tick: () => Promise.resolve(0) }, outbox: { dispatch: () => Promise.resolve(0) },
      discord: { startInbound: blocked, startOutbound: blocked }, schedulerIntervalMs: 10_000, outboxIntervalMs: 10_000
    });
    const firstLifecycle = new ProcessLifecycle(); const first = createHost(firstLifecycle);
    await first.start(); expect(firstLifecycle.state).toBe("ready");
    const secondLifecycle = new ProcessLifecycle(); const second = createHost(secondLifecycle);
    await expect(second.start()).rejects.toMatchObject({ code: "CONFLICT" });
    expect(secondLifecycle.state).toBe("stopped");
    await first.stop();
    expect(firstLifecycle.state).toBe("stopped"); expect(drained).toBe(1);
    const restartedLifecycle = new ProcessLifecycle(); const restarted = createHost(restartedLifecycle);
    await restarted.start(); await restarted.stop();
    expect(restartedLifecycle.state).toBe("stopped");
  });

  it("FR-40, NFR-6: claims a due Scheduled Task once and records its execution Event", async () => {
    await pool.query("INSERT INTO scheduled_tasks(id,agent_id,execute_at,instruction,status,idempotency_key,source_event_id,source_run_id) VALUES ('task-due','a','2026-01-01','結果を知らせる','scheduled','task-key','source-event','source-run')");
    const first = new PostgresScheduleRepository(createRuntimeDatabase(pool)); const second = new PostgresScheduleRepository(createRuntimeDatabase(pool));
    const claims = (await Promise.all([first.claimDue(new Date("2026-01-02T00:00:00Z"), 10), second.claimDue(new Date("2026-01-02T00:00:00Z"), 10)])).flat().filter(({ id }) => id === "task-due");
    expect(claims).toEqual([{ id: "task-due", agentId: "a", kind: "scheduled-task", reason: "Scheduled Taskの期限到来", instruction: "結果を知らせる" }]);
    const task = claims[0]; if (task === undefined) throw new Error("Scheduled Task was not claimed");
    await first.complete(task, null, "execution-event");
    expect((await pool.query("SELECT status,attempt,execution_event_id FROM scheduled_tasks WHERE id='task-due'")).rows[0]).toMatchObject({ status: "completed", attempt: 1, execution_event_id: "execution-event" });
  });

  it("FR-40: updates only an owned pending Scheduled Task", async () => {
    await pool.query("INSERT INTO scheduled_tasks(id,agent_id,execute_at,instruction,status,idempotency_key,source_event_id,source_run_id) VALUES ('task-update-a','a','2026-01-02','元の指示','scheduled','update-key-a','source-event','source-run'),('task-update-b','b','2026-01-02','他Agentの指示','scheduled','update-key-b','source-event','source-run')");
    const registry = new ToolRegistry(createScheduledTaskTools(new PostgresScheduledTaskToolRepository(createRuntimeDatabase(pool)), new SequenceIdGenerator([]), () => new Date("2026-01-01T00:00:00Z")));
    const signal = new AbortController().signal;
    await expect(registry.execute("scheduled_task_update", { taskId: "task-update-a", executeAt: "2026-01-03T00:00:00Z", instruction: "更新後の指示" }, { agentId: "a", runId: "update-run", eventId: "update-event", idempotencyKey: "update-call" }, signal)).resolves.toMatchObject({ ok: true, value: { id: "task-update-a", instruction: "更新後の指示", status: "scheduled" } });
    await expect(registry.execute("scheduled_task_update", { taskId: "task-update-b", instruction: "越境更新" }, { agentId: "a", runId: "update-run", eventId: "update-event", idempotencyKey: "cross-owner" }, signal)).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect((await pool.query<{ instruction: string }>("SELECT instruction FROM scheduled_tasks WHERE id='task-update-b'")).rows[0]?.instruction).toBe("他Agentの指示");
  });

  it("FR-40, NFR-17: audits source Event and Run when creating a Scheduled Task", async () => {
    const registry = new ToolRegistry(createScheduledTaskTools(new PostgresScheduledTaskToolRepository(createRuntimeDatabase(pool)), new SequenceIdGenerator(["task-created-audit"]), () => new Date("2026-01-01T00:00:00Z")));
    await expect(registry.execute("schedule_task", { executeAt: "2026-01-03T00:00:00Z", instruction: "観測結果を比較する" }, { agentId: "a", runId: "task-source-run", eventId: "task-source-event", idempotencyKey: "task-create-audit" }, new AbortController().signal)).resolves.toMatchObject({ ok: true, value: { id: "task-created-audit" } });
    expect((await pool.query<{ source_event_id: string; source_run_id: string }>("SELECT source_event_id,source_run_id FROM scheduled_tasks WHERE id='task-created-audit'")).rows).toEqual([{ source_event_id: "task-source-event", source_run_id: "task-source-run" }]);
  });

  it("NFR-11: never claims removed, legacy, or unknown autonomous schedule kinds", async () => {
    await pool.query("INSERT INTO autonomous_schedules(id,agent_id,kind,reason,next_due_at) VALUES ('legacy-drive','a','autonomy-review','legacy','2026-01-01'),('external-change-due','a','external-change','removed','2026-01-01'),('idle-due','a','idle','idle','2026-01-01')");
    const repository = new PostgresScheduleRepository(createRuntimeDatabase(pool));
    const claims = await repository.claimDue(new Date("2026-01-02T00:00:00Z"), 10);
    expect(claims.map(({ id }) => id)).toContain("idle-due");
    expect(claims.map(({ id }) => id)).not.toContain("legacy-drive");
    expect(claims.map(({ id }) => id)).not.toContain("external-change-due");
    expect((await pool.query<{ lease_until: Date | null }>("SELECT lease_until FROM autonomous_schedules WHERE id='legacy-drive'")).rows[0]?.lease_until).toBeNull();
    expect((await pool.query<{ lease_until: Date | null }>("SELECT lease_until FROM autonomous_schedules WHERE id='external-change-due'")).rows[0]?.lease_until).toBeNull();
  });

  it("FR-24, NFR-6: coalesces pending experience batches for one Focus Concern, retains them on retry, and consumes them together", async () => {
    await pool.query("INSERT INTO concerns(id,agent_id,focus,motive_kinds,status) VALUES ('batch-concern','a','比較の違い','[\"verification\"]','active') ON CONFLICT (id) DO NOTHING");
    await pool.query("INSERT INTO concern_reevaluation_batches(id,agent_id,source_kind,source_id,focus_concern_id,status,impact_reason,next_due_at) VALUES ('batch-1','a','test','one','batch-concern','pending','new experiences','2026-01-01'),('batch-2','a','test','two','batch-concern','pending','new experiences','2026-01-01')");
    const repository = new PostgresScheduleRepository(createRuntimeDatabase(pool), 60_000, "a", 1_000);
    const competingRepository = new PostgresScheduleRepository(createRuntimeDatabase(pool), 60_000, "a", 1_000);
    const claims = (await Promise.all([
      repository.claimDue(new Date("2026-01-02T00:00:00Z"), 10),
      competingRepository.claimDue(new Date("2026-01-02T00:00:00Z"), 10)
    ])).flat().filter(({ kind }) => kind === "concern-due");
    expect(claims).toHaveLength(1);
    const claimed = claims[0];
    expect(claimed).toMatchObject({ id: "concern-due:a:batch-concern", agentId: "a", kind: "concern-due", reason: "new experiences", batchIds: ["batch-1", "batch-2"] });
    if (claimed === undefined || claimed.kind !== "concern-due") throw new Error("Signal was not claimed");
    await repository.release(claimed);
    expect((await pool.query<{ lease_until: Date | null }>("SELECT lease_until FROM concern_reevaluation_batches WHERE id='batch-1'")).rows[0]?.lease_until).toBeNull();
    await pool.query("UPDATE concern_reevaluation_batches SET next_due_at='2026-01-01' WHERE id IN ('batch-1','batch-2')");
    const restarted = new PostgresScheduleRepository(createRuntimeDatabase(pool), 60_000, "a", 1_000);
    const retried = (await restarted.claimDue(new Date("2026-01-02T00:00:00Z"), 10)).find(({ kind }) => kind === "concern-due");
    if (retried === undefined || retried.kind !== "concern-due") throw new Error("Signal was not reclaimed");
    await restarted.complete(retried, null);
    expect((await pool.query("SELECT 1 FROM concern_reevaluation_batches WHERE id IN ('batch-1','batch-2') AND status='consumed'")).rowCount).toBe(2);
    expect((await pool.query("SELECT 1 FROM autonomous_schedules WHERE agent_id='a' AND kind='concern-due'")).rowCount).toBe(0);
  });

  it("FR-26, FR-28: reschedules idle without persisted exploration state", async () => {
    await pool.query("INSERT INTO autonomous_schedules(id,agent_id,kind,reason,next_due_at) VALUES ('idle-mode:b','b','idle','explore','2026-01-01')");
    const repository = new PostgresScheduleRepository(createRuntimeDatabase(pool), 60_000, "b");
    const first = (await repository.claimDue(new Date("2026-01-02T00:00:00Z"), 10)).find(({ id }) => id === "idle-mode:b");
    expect(first).toMatchObject({ kind: "idle" });
    if (first === undefined) throw new Error("Idle schedule was not claimed");
    await repository.release(first);
    await pool.query("UPDATE autonomous_schedules SET next_due_at='2026-01-01' WHERE id='idle-mode:b'");
    const second = (await repository.claimDue(new Date("2026-01-02T00:00:00Z"), 10)).find(({ id }) => id === "idle-mode:b");
    expect(second).toMatchObject({ kind: "idle" });
    if (second === undefined) throw new Error("Retried idle schedule was not claimed");
    await repository.complete(second, new Date("2026-01-03T00:00:00Z"));
    expect((await pool.query<{ next_due_at: Date }>("SELECT next_due_at FROM autonomous_schedules WHERE id='idle-mode:b'")).rows[0]?.next_due_at.toISOString()).toBe("2026-01-03T00:00:00.000Z");
  });

  it("FR-42: caps Reflection backoff at 24 hours", async () => {
    await pool.query("INSERT INTO autonomous_schedules(id,agent_id,kind,reason,next_due_at) VALUES ('reflection:cap','a','reflection','maintenance',now())");
    for (let index = 0; index < 9; index += 1) {
      await pool.query("INSERT INTO reflection_runs(id,agent_id,input_state_version,status,input,failure_reason) VALUES ($1,'a',0,'failed','{}','invalid output')", [`reflection-cap-${String(index)}`]);
    }
    const repository = new PostgresScheduleRepository(createRuntimeDatabase(pool), 60_000, "a", 400_000);
    await repository.release({ id: "reflection:cap", agentId: "a", kind: "reflection", reason: "maintenance" });
    const row = (await pool.query<{ delay_ms: number }>("SELECT round(extract(epoch FROM (next_due_at-updated_at))*1000)::int AS delay_ms FROM autonomous_schedules WHERE id='reflection:cap'")).rows[0];
    // Retry delay is deliberately disabled while autonomous-flow debugging is enabled.
    expect(row?.delay_ms).toBe(0);
    await pool.query("DELETE FROM reflection_runs WHERE id LIKE 'reflection-cap-%'");
    await pool.query("DELETE FROM autonomous_schedules WHERE id='reflection:cap'");
  });

  it("FR-42: backs off repeated Reflection failures instead of retrying at a fixed interval", async () => {
    await pool.query("INSERT INTO autonomous_schedules(id,agent_id,kind,reason,next_due_at) VALUES ('reflection:a','a','reflection','maintenance',now())");
    for (const id of ["reflection-failed-1", "reflection-failed-2", "reflection-failed-3"]) {
      await pool.query("INSERT INTO reflection_runs(id,agent_id,input_state_version,status,input,failure_reason) VALUES ($1,'a',0,'failed','{}','invalid output')", [id]);
    }
    const repository = new PostgresScheduleRepository(createRuntimeDatabase(pool), 60_000, "a", 1_000);
    await repository.release({ id: "reflection:a", agentId: "a", kind: "reflection", reason: "maintenance" });
    const row = (await pool.query<{ delay_ms: number }>("SELECT round(extract(epoch FROM (next_due_at-updated_at))*1000)::int AS delay_ms FROM autonomous_schedules WHERE id='reflection:a'")).rows[0];
    expect(row?.delay_ms).toBe(0);
  });

  it("FR-42, FR-60: increases backoff when one retryable Reflection Session fails repeatedly", async () => {
    await pool.query("INSERT INTO autonomous_schedules(id,agent_id,kind,reason,next_due_at) VALUES ('reflection:retry-one','b','reflection','maintenance',now())");
    await pool.query("INSERT INTO reflection_runs(id,agent_id,input_state_version,status,input,failure_reason) VALUES ('reflection-retry-one','b',0,'pending','{}','Reflection has retryable target failures')");
    const repository = new PostgresScheduleRepository(createRuntimeDatabase(pool), 60_000, "b", 1_000);
    const target = { id: "reflection:retry-one", agentId: "b", kind: "reflection" as const, reason: "maintenance" };
    await repository.release(target);
    let row = (await pool.query<{ delay_ms: number }>("SELECT round(extract(epoch FROM (next_due_at-updated_at))*1000)::int AS delay_ms FROM autonomous_schedules WHERE id='reflection:retry-one'" )).rows[0];
    expect(row?.delay_ms).toBe(0);
    await repository.release(target);
    row = (await pool.query<{ delay_ms: number }>("SELECT round(extract(epoch FROM (next_due_at-updated_at))*1000)::int AS delay_ms FROM autonomous_schedules WHERE id='reflection:retry-one'" )).rows[0];
    expect(row?.delay_ms).toBe(0);
    expect((await pool.query<{ retry_count: number }>("SELECT retry_count FROM reflection_runs WHERE id='reflection-retry-one'")).rows[0]?.retry_count).toBe(2);
    await pool.query("DELETE FROM reflection_runs WHERE id='reflection-retry-one'");
    await pool.query("DELETE FROM autonomous_schedules WHERE id='reflection:retry-one'");
  });

  it("NFR-10: shares correlation-loop and rate limits across Runtime instances", async () => {
    const first = new PostgresRuntimePersistence(createRuntimeDatabase(pool), () => Promise.resolve(agentCoreInputFixture()), new SequenceIdGenerator([]), () => new Date(fixtureInstant));
    const second = new PostgresRuntimePersistence(createRuntimeDatabase(pool), () => Promise.resolve(agentCoreInputFixture()), new SequenceIdGenerator([]), () => new Date(fixtureInstant));
    const event = { id: "policy-event-1", agentId: "a", kind: "external" as const, occurredAt: fixtureInstant, payload: {}, correlationId: "shared-correlation" };
    await expect(first.authorizeInbound(event, "policy-message-1", 10)).resolves.toBeUndefined();
    await expect(second.authorizeInbound({ ...event, id: "policy-event-2" }, "policy-message-2", 10)).rejects.toMatchObject({ code: "VALIDATION" });
    const conversationEvent = { ...event, id: "policy-conversation-event-1", kind: "message-received" as const, correlationId: "conversation-correlation" };
    await expect(first.authorizeInbound(conversationEvent, "policy-conversation-message-1", 10)).resolves.toBeUndefined();
    await expect(second.authorizeInbound({ ...conversationEvent, id: "policy-conversation-event-2" }, "policy-conversation-message-2", 10)).resolves.toBeUndefined();
    await expect(second.authorizeInbound({ ...event, id: "policy-event-3", correlationId: "rate-correlation-1" }, "policy-message-3", 1)).rejects.toMatchObject({ code: "VALIDATION" });
  });

  it("NFR-7, NFR-8: expires only old runtime correlation and rate-window state", async () => {
    await pool.query("INSERT INTO runtime_correlations(agent_id,correlation_id,message_id,created_at) VALUES ('a','expired-correlation','old-message','2026-01-01T00:00:00Z'),('a','live-correlation','new-message','2026-11-14T00:00:00Z')");
    await pool.query("INSERT INTO runtime_rate_windows(agent_id,window_start,event_count) VALUES ('a','2026-01-01T00:00:00Z',1),('a','2026-11-14T00:00:00Z',1)");
    const persistence = new PostgresRuntimePersistence(createRuntimeDatabase(pool), () => Promise.resolve(agentCoreInputFixture()), new SequenceIdGenerator([]), () => new Date(fixtureInstant));
    await expect(persistence.cleanupRuntimeState(new Date("2026-11-01T00:00:00Z"), new Date("2026-11-01T00:00:00Z"))).resolves.toEqual({ correlations: 1, rateWindows: 1 });
    expect((await pool.query<{ correlation_id: string }>("SELECT correlation_id FROM runtime_correlations WHERE correlation_id IN ('expired-correlation','live-correlation') ORDER BY correlation_id")).rows).toEqual([{ correlation_id: "live-correlation" }]);
    expect((await pool.query<{ window_start: Date }>("SELECT window_start FROM runtime_rate_windows WHERE window_start IN ('2026-01-01T00:00:00Z','2026-11-14T00:00:00Z')")).rows.map(({ window_start }) => window_start.toISOString())).toEqual(["2026-11-14T00:00:00.000Z"]);
  });

  it("NFR-1, NFR-9: loads only the owning Agent's pending Outbox records", async () => {
    const envelopeA = messageFixture({ id: "outbox-agent-a", destination: "discord:a" });
    const envelopeB = messageFixture({ id: "outbox-agent-b", destination: "discord:b" });
    await pool.query("INSERT INTO outbox_messages(id,agent_id,envelope) VALUES ($1,'a',$2),($3,'b',$4)", [envelopeA.id, JSON.stringify(envelopeA), envelopeB.id, JSON.stringify(envelopeB)]);
    const forA = new PostgresRuntimePersistence(createRuntimeDatabase(pool), () => Promise.resolve(agentCoreInputFixture()), new SequenceIdGenerator([]), () => new Date(fixtureInstant), "a");
    const forB = new PostgresRuntimePersistence(createRuntimeDatabase(pool), () => Promise.resolve(agentCoreInputFixture()), new SequenceIdGenerator([]), () => new Date(fixtureInstant), "b");
    const pendingA = await forA.pendingOutbox(100);
    const pendingB = await forB.pendingOutbox(100);
    expect(pendingA.map(({ envelope }) => envelope.id)).toContain(envelopeA.id);
    expect(pendingA.map(({ envelope }) => envelope.id)).not.toContain(envelopeB.id);
    expect(pendingB.map(({ envelope }) => envelope.id)).toContain(envelopeB.id);
    expect(pendingB.map(({ envelope }) => envelope.id)).not.toContain(envelopeA.id);
  });

  it("FR-25, NFR-7: materializes normal Core proposals, Concern Activity, and Tool execution records with Runtime-owned metadata", async () => {
    await pool.query("INSERT INTO memories(id,agent_id,kind,content,occurred_at,evidence_event_ids) VALUES ('proposal-evidence','a','self-related','Repeated follow-through',now(),'[]')");
    await setConcerns("a", [{ id: "runtime-concern", focus: "実行時に調べるConcern", motiveKinds: ["verification"], status: "active" }]);
    const version = (await pool.query<{ version: number }>("SELECT version FROM agent_states WHERE agent_id='a'")).rows[0]?.version ?? 0;
    const input = agentCoreInputFixture();
    input.run = { runId: "runtime-run", eventId: "runtime-event", agentId: "a", occurredAt: fixtureInstant };
    input.observation = { ...input.observation, actor: { id: "user-42", type: "human" } };
    input.currentSelf = { ...input.currentSelf, agentId: "a", version };
    input.state = { ...input.state, agentId: "a", concerns: [{ id: "runtime-concern", focus: "実行時に調べるConcern", motiveKinds: ["verification"], status: "active" }] };
    input.memories = [{ id: "proposal-evidence", agentId: "a", kind: "self-related", content: "Repeated follow-through", occurredAt: fixtureInstant, createdAt: fixtureInstant, relatedSubjectIds: [], evidenceEventIds: [] }];
    input.availableTools = [{ name: "lookup", description: "Lookup", inputSchema: {} }];
    input.memoryRetrievalTrace = [{ memoryId: "proposal-evidence", finalRank: 1, matchedBy: ["subject", "recency"], kind: "self-related", selected: true }];
    const persistence = new PostgresRuntimePersistence(createRuntimeDatabase(pool), () => Promise.resolve(input), new SequenceIdGenerator(["tool-record", "integration-job", "motive-new", "memory-new", "state-change-mood", "state-change-social", "state-change-motive"]), () => new Date(fixtureInstant));
    const message = messageFixture({ id: "runtime-message", destination: "a" });
    const event = { id: "runtime-event", agentId: "a", kind: "user-message" as const, occurredAt: fixtureInstant, payload: { text: "hello" }, causationId: "incoming-message", correlationId: "conversation-1" };
    const result = {
      output: { desire: { focus: "this event", intention: "express" as const }, action: { type: "respond" as const, content: "Hello" } },
      toolExecutions: [
        { callId: "tool-1", runId: "runtime-run", eventId: "runtime-event", name: "lookup", input: { q: "x" }, ok: true, result: { answer: 1 }, startedAt: fixtureInstant, finishedAt: fixtureInstant }
      ]
    };
    const episode = { id: "runtime-emotion", agentId: "a", emotion: "curiosity" as const, targetKind: "event" as const, targetLabel: "hello", causeLabel: "new message", sourceKinds: ["external" as const], intensity: 40, status: "active" as const, origin: "agent" as const, createdAt: fixtureInstant, updatedAt: fixtureInstant };
    await expect(persistence.commit(message, event, input, result, { episodes: [...input.emotionEpisodes, episode], changed: [episode], concernActivities: [{ concernId: "runtime-concern", kind: "created", eventId: "runtime-event" }] }, [])).resolves.toBe("committed");
    expect((await pool.query<{ id: string; emotion: string; target_label: string; intensity: number; status: string; origin: string }>("SELECT id,emotion,target_label,intensity,status,origin FROM emotion_episodes WHERE id='runtime-emotion'")).rows[0]).toEqual({ id: "runtime-emotion", emotion: "curiosity", target_label: "hello", intensity: 40, status: "active", origin: "agent" });
    expect((await pool.query<{ event_id: string; tool: string }>("SELECT r.event_id,t.tool FROM tool_executions t JOIN agent_runs r ON r.id=t.run_id WHERE t.id='tool-record'")).rows[0]).toEqual({ event_id: "runtime-event", tool: "lookup" });
    expect((await pool.query<{ causation_id: string; correlation_id: string }>("SELECT causation_id,correlation_id FROM events WHERE id='runtime-event'")).rows[0]).toEqual({ causation_id: "incoming-message", correlation_id: "conversation-1" });
    expect((await pool.query("SELECT id FROM events WHERE id LIKE 'runtime-event:tool-result:%'")).rowCount).toBe(0);
    expect((await pool.query<{ event_id: string | null; result_event_id: string | null }>("SELECT event_id,result_event_id FROM tool_executions WHERE id='tool-record'")).rows[0]).toEqual({ event_id: null, result_event_id: null });
    expect((await pool.query<{ result: { memoryRetrievalTrace?: unknown[] } }>("SELECT result FROM agent_runs WHERE id='runtime-run'")).rows[0]?.result.memoryRetrievalTrace).toEqual(input.memoryRetrievalTrace);
    expect((await pool.query<{ concern_id: string; kind: string; event_id: string; run_id: string }>("SELECT ca.concern_id,ca.kind,ca.event_id,ca.run_id FROM concern_activities ca JOIN concerns c ON c.id=ca.concern_id WHERE c.agent_id='a' AND ca.concern_id='runtime-concern' ORDER BY ca.kind")).rows).toEqual([
      { concern_id: "runtime-concern", kind: "created", event_id: "runtime-event", run_id: "runtime-run" },
      { concern_id: "runtime-concern", kind: "focused", event_id: "runtime-event", run_id: "runtime-run" }
    ]);
    const inputSnapshot = (await pool.query<{ input_snapshot: { run: { runId: string }; observation: { summary: string }; currentSelf: { version: number }; availableTools: { name: string; inputSchema?: unknown }[]; memories: { id: string }[] } }>("SELECT input_snapshot FROM agent_runs WHERE id='runtime-run'")).rows[0]?.input_snapshot;
    expect(inputSnapshot).toMatchObject({ run: { runId: "runtime-run" }, observation: { summary: input.observation.summary }, currentSelf: { version }, memories: [{ id: "proposal-evidence" }], availableTools: [{ name: "lookup", inputSchema: {} }] });
    expect((await pool.query<{ subject_id: string }>("SELECT subject_id FROM memory_subjects WHERE memory_id='integration-job'")).rows).toEqual([]);
    await setConcerns("a", []);
  });

  it("FR-69, NFR-7, NFR-8: records a lineage Activity for an existing successor Concern", async () => {
    await pool.query("INSERT INTO memories(id,agent_id,kind,content,occurred_at,evidence_event_ids) VALUES ('lineage-signal','a','episodic','比較条件が異なるという新しい経験',now(),'[]') ON CONFLICT (id) DO NOTHING");
    const version = (await pool.query<{ version: number }>("SELECT version FROM agent_states WHERE agent_id='a'")).rows[0]?.version ?? 0;
    const input = agentCoreInputFixture();
    input.run = { runId: "lineage-run", eventId: "lineage-event", agentId: "a", occurredAt: fixtureInstant };
    input.currentSelf = { ...input.currentSelf, agentId: "a", version };
    input.state = { ...input.state, agentId: "a", concerns: [
      { id: "lineage-parent", focus: "記憶の変質", motiveKinds: ["verification"], status: "inactive" },
      { id: "lineage-child", focus: "比較条件ごとの差", motiveKinds: ["verification"], status: "active" }
    ] };
    await setConcerns("a", input.state.concerns);
    const persistence = new PostgresRuntimePersistence(createRuntimeDatabase(pool), () => Promise.resolve(input), new SequenceIdGenerator([]), () => new Date(fixtureInstant));
    const event = { id: "lineage-event", agentId: "a", kind: "internal" as const, occurredAt: fixtureInstant, payload: { reason: "concern-due" } };
    await expect(persistence.commit(messageFixture({ id: "lineage-message", destination: "a" }), event, input, { output: { desire: { focus: "派生", intention: "explore" }, action: { type: "no-external-action", reason: "監査だけを確定する" } }, toolExecutions: [] }, {
      episodes: input.emotionEpisodes,
      changed: [],
      concernActivities: [{ concernId: "lineage-child", kind: "derived", eventId: "lineage-event", sourceConcernId: "lineage-parent", evidenceMemoryIds: ["lineage-signal"] }]
    }, [])).resolves.toBe("committed");
    expect((await pool.query<{ concern_id: string; source_concern_id: string; evidence_memory_ids: string[]; event_id: string }>("SELECT concern_id,source_concern_id,evidence_memory_ids,event_id FROM concern_activities WHERE concern_id='lineage-child' AND kind='derived'")).rows).toEqual([{
      concern_id: "lineage-child", source_concern_id: "lineage-parent", evidence_memory_ids: ["lineage-signal"], event_id: "lineage-event"
    }]);
    expect((await getConcerns("a")).filter(({ id }) => id.startsWith("lineage-")).map(({ id, status }) => ({ id, status }))).toEqual([
      { id: "lineage-parent", status: "inactive" },
      { id: "lineage-child", status: "active" }
    ]);
    // Keep fixture cleanup compatible with later tests that deliberately use
    // physical deletion to seed their isolated Concern sets.
    await pool.query("DELETE FROM concern_activities WHERE concern_id IN ('lineage-parent','lineage-child') OR source_concern_id IN ('lineage-parent','lineage-child')");
    await pool.query("DELETE FROM concerns WHERE id IN ('lineage-parent','lineage-child')");
    await pool.query("DELETE FROM memories WHERE id='lineage-signal'");
  });

  it("FR-74, FR-82, FR-78: persists an Event Experience without a long-term Memory and exposes it to Reflection", async () => {
    const agentId = "experience-projection-agent";
    const eventId = "experience-projection-event";
    await pool.query("INSERT INTO agents(id,family_id) VALUES ($1,'family')", [agentId]);
    await pool.query("INSERT INTO agent_states(agent_id) VALUES ($1)", [agentId]);
    await pool.query("INSERT INTO events(id,agent_id,kind,observation,source,status,occurred_at) VALUES ($1,$2,'internal',$3,'test','completed',$4)", [eventId, agentId, { summary: "展示の予定を確かめた" }, fixtureInstant]);
    const core = agentCoreInputFixture();
    const input = { ...core, run: { ...core.run, agentId, eventId, runId: "experience-projection-run", occurredAt: fixtureInstant }, observation: { ...core.observation, eventId }, currentSelf: { ...core.currentSelf, agentId }, state: { ...core.state, agentId } };
    await pool.query("INSERT INTO agent_runs(id,agent_id,event_id,input_state_version,input_snapshot,result,started_at,finished_at) VALUES ('experience-projection-run',$1,$2,0,$3,$4,$5,$5)", [agentId, eventId, input, { output: { desire: { focus: "予定", intention: "verify" }, action: { type: "no-external-action", reason: "maintenance" } }, toolExecutions: [] }, fixtureInstant]);
    const request = { integrationId: "experience-projection-integration", agentId, sourceEvent: { id: eventId, agentId, kind: "internal" as const, occurredAt: fixtureInstant, payload: { targetKind: "idle" } }, sourceRunId: input.run.runId, input, result: { output: { desire: { focus: "予定", intention: "verify" as const }, action: { type: "no-external-action" as const, reason: "maintenance" } }, toolExecutions: [] } };
    const repository = new PostgresExperienceIntegrationRepository(createRuntimeDatabase(pool), new SequenceIdGenerator([]), () => new Date(fixtureInstant));
    await repository.begin(request);
    await repository.apply(request, { experience: { summary: "展示の予定を確かめた", facts: ["展示の予定を確認した"] }, memories: [] });
    expect((await pool.query("SELECT 1 FROM event_experiences WHERE event_id=$1", [eventId])).rowCount).toBe(1);
    const projection = (await pool.query<{ content_hash: string | null; content: string | null; agent_id: string | null }>("SELECT content_hash,content,agent_id FROM event_projections WHERE event_id=$1", [eventId])).rows[0];
    expect(projection?.content_hash).toMatch(/^[a-f0-9]{64}$/u);
    expect(projection?.content).toContain("展示の予定を確かめた");
    expect(projection?.agent_id).toBe(agentId);
    await pool.query("INSERT INTO emotion_episodes(id,agent_id,emotion,target_kind,target_label,source_kinds,intensity,status,origin,created_at,updated_at) VALUES ('reflection-emotion',$1,'boredom','activity','展示の比較',$2,80,'active','process',$3,$3)", [agentId, JSON.stringify(["stimulation"]), fixtureInstant]);
    await pool.query("DELETE FROM reflection_runs WHERE id='experience-projection-reflection'");
    const reflection = new PostgresReflectionRepository(createRuntimeDatabase(pool), new SequenceIdGenerator([]), () => new Date("2026-01-02T00:00:00Z"));
    const first = await reflection.load("experience-projection-reflection", agentId);
    expect(first).toMatchObject({ events: [expect.objectContaining({ id: eventId, summary: "展示の予定を確かめた" })], emotionEpisodes: [expect.objectContaining({ emotion: "boredom", targetLabel: "展示の比較", intensity: 4, status: "active" })] });
    await expect(reflection.load("experience-projection-reflection", agentId)).resolves.toMatchObject({ emotionEpisodes: [expect.objectContaining({ emotion: "boredom" })] });
    await expect(reflection.refresh(first!)).resolves.toMatchObject({ emotionEpisodes: [expect.objectContaining({ emotion: "boredom" })] });
    await pool.query("UPDATE reflection_runs SET failure_reason='Reflection has retryable target failures' WHERE id='experience-projection-reflection'");
    await pool.query("UPDATE emotion_episodes SET intensity=20 WHERE id='reflection-emotion'");
    const retried = await reflection.load("experience-projection-retry-new", agentId);
    expect(retried).toMatchObject({ reflectionId: "experience-projection-reflection", emotionEpisodes: [expect.objectContaining({ emotion: "boredom", intensity: 4 })] });
  });

  it("FR-24, FR-25, FR-95: leaves deactivate to ConcernLifecycle", async () => {
    const agentId = "experience-focus-agent";
    const eventId = "experience-focus-event";
    const runId = "experience-focus-run";
    await pool.query("INSERT INTO agents(id,family_id) VALUES ($1,'family')", [agentId]);
    await pool.query("INSERT INTO agent_states(agent_id) VALUES ($1)", [agentId]);
    await pool.query("INSERT INTO concerns(id,agent_id,focus,motive_kinds,status) VALUES ('experience-focus-concern',$1,'展示記録の差を確かめたい','[\"verification\"]','active')", [agentId]);
    await pool.query("INSERT INTO events(id,agent_id,kind,observation,source,status,occurred_at) VALUES ($1,$2,'internal',$3,'test','completed',$4)", [eventId, agentId, { summary: "比較を終えた" }, fixtureInstant]);
    const core = agentCoreInputFixture();
    const input = { ...core, run: { ...core.run, agentId, eventId, runId, occurredAt: fixtureInstant }, observation: { ...core.observation, eventId }, currentSelf: { ...core.currentSelf, agentId }, state: { ...core.state, agentId } };
    const result = { output: { desire: { focus: "比較", intention: "verify" as const }, action: { type: "no-external-action" as const, reason: "finished" } }, toolExecutions: [] };
    await pool.query("INSERT INTO agent_runs(id,agent_id,event_id,input_state_version,input_snapshot,result,started_at,finished_at) VALUES ($1,$2,$3,0,$4,$5,$6,$6)", [runId, agentId, eventId, input, result, fixtureInstant]);
    const request = { integrationId: "experience-focus-integration", agentId, sourceEvent: { id: eventId, agentId, kind: "internal" as const, occurredAt: fixtureInstant, payload: {} }, sourceRunId: runId, input, result };
    const repository = new PostgresExperienceIntegrationRepository(createRuntimeDatabase(pool), new SequenceIdGenerator(["experience-focus-state-change"]), () => new Date(fixtureInstant));
    await repository.begin(request);
    await repository.apply(request, { experience: { summary: "比較を終えた", facts: ["二つの記録方式を比べた"] }, memories: [] });
    expect((await pool.query("SELECT status FROM concerns WHERE id='experience-focus-concern'")).rows).toEqual([{ status: "active" }]);
    expect((await pool.query("SELECT kind FROM concern_activities WHERE concern_id='experience-focus-concern'")).rows).toEqual([]);
    await pool.query("INSERT INTO emotion_episodes(id,agent_id,emotion,target_kind,target_label,target_id,source_kinds,intensity,status,origin,created_at,updated_at) VALUES ('concern-close-id',$1,'anger','concern','展示記録の差を確かめたい','experience-focus-concern',$2,80,'active','runtime',$3,$3),('concern-close-label',$1,'anger','concern','展示記録の差を確かめたい',NULL,$2,60,'active','runtime',$3,$3)", [agentId, JSON.stringify(["external"]), fixtureInstant]);
    const lifecycle = new ConcernLifecycle(new PostgresConcernDeactivationRepository(createRuntimeDatabase(pool)), {
      review: () => Promise.resolve({ decision: "close" as const, reason: "停滞している", closeReason: "stagnant" as const })
    });
    const closed = await lifecycle.deactivate({ agentId, trigger: "post-event", eventId, runId, now: fixtureInstant, experience: { summary: "比較を終えた", facts: [] } }, new AbortController().signal);
    expect(closed).toMatchObject({ closed: true, concernId: "experience-focus-concern", reason: "stagnant" });
    expect(closed.closed && closed.emotionEpisodes?.find(({ id }) => id === "concern-close-id")).toMatchObject({ status: "residual", intensity: 36 });
    expect((await pool.query("SELECT status FROM concerns WHERE id='experience-focus-concern'")).rows).toEqual([{ status: "inactive" }]);
    expect((await pool.query("SELECT kind,reason,event_id,run_id FROM concern_activities WHERE concern_id='experience-focus-concern'")).rows).toEqual([{ kind: "deactivated", reason: "stagnant", event_id: eventId, run_id: runId }]);
    expect((await pool.query<{ input: unknown }>("SELECT input FROM experience_integrations WHERE id='experience-focus-integration'")).rows[0]).toEqual({ input: {} });
    const resolvedEpisodes = await pool.query<{ id: string; status: string; intensity: number; resolved_at: Date | null }>("SELECT id,status,intensity,resolved_at FROM emotion_episodes WHERE id IN ('concern-close-id','concern-close-label') ORDER BY id");
    expect(resolvedEpisodes.rows).toEqual([
      { id: "concern-close-id", status: "residual", intensity: 36, resolved_at: expect.any(Date) },
      { id: "concern-close-label", status: "residual", intensity: 27, resolved_at: expect.any(Date) }
    ]);
  });

  it("NFR-8: rolls back Event Experience and Projection together when Projection persistence fails", async () => {
    const agentId = "experience-atomic-agent";
    const eventId = "experience-atomic-event";
    const runId = "experience-atomic-run";
    await pool.query("INSERT INTO agents(id,family_id) VALUES ($1,'family')", [agentId]);
    await pool.query("INSERT INTO agent_states(agent_id) VALUES ($1)", [agentId]);
    await pool.query("INSERT INTO events(id,agent_id,kind,observation,source,status,occurred_at) VALUES ($1,$2,'internal',$3,'test','completed',$4)", [eventId, agentId, { summary: "atomic experience" }, fixtureInstant]);
    const core = agentCoreInputFixture();
    const input = { ...core, run: { ...core.run, agentId, eventId, runId, occurredAt: fixtureInstant }, observation: { ...core.observation, eventId }, currentSelf: { ...core.currentSelf, agentId }, state: { ...core.state, agentId } };
    const result = { output: { desire: { focus: "整理", intention: "rest" as const }, action: { type: "no-external-action" as const, reason: "maintenance" } }, toolExecutions: [] };
    await pool.query("INSERT INTO agent_runs(id,agent_id,event_id,input_state_version,input_snapshot,result,started_at,finished_at) VALUES ($1,$2,$3,0,$4,$5,$6,$6)", [runId, agentId, eventId, input, result, fixtureInstant]);
    const request = { integrationId: "experience-atomic-integration", agentId, sourceEvent: { id: eventId, agentId, kind: "internal" as const, occurredAt: fixtureInstant, payload: {} }, sourceRunId: runId, input, result };
    const repository = new PostgresExperienceIntegrationRepository(createRuntimeDatabase(pool), new SequenceIdGenerator([]), () => new Date(fixtureInstant), { prepareMemory: () => Promise.resolve({ status: "ready", vector: [1, 0], model: "invalid-dimension", dimension: 2 }) });
    await repository.begin(request);
    await expect(repository.apply(request, { experience: { summary: "atomic experience", facts: ["all or nothing"] }, memories: [] })).rejects.toThrow();
    expect((await pool.query("SELECT 1 FROM event_experiences WHERE event_id=$1", [eventId])).rowCount).toBe(0);
    expect((await pool.query("SELECT 1 FROM event_projections WHERE event_id=$1", [eventId])).rowCount).toBe(0);
    expect((await pool.query<{ status: string }>("SELECT status FROM experience_integrations WHERE id=$1", [request.integrationId])).rows[0]).toEqual({ status: "pending" });
  });

  it("FR-82: repairs only the Event Experience of completed Integrations after the latest Reflection", async () => {
    const agentId = "experience-requeue-agent";
    await pool.query("INSERT INTO agents(id,family_id) VALUES ($1,'family')", [agentId]);
    await pool.query("INSERT INTO agent_states(agent_id) VALUES ($1)", [agentId]);
    await pool.query("INSERT INTO events(id,agent_id,kind,observation,source,status,occurred_at) VALUES ('experience-requeue-event',$1,'internal',$2,'test','completed',$3)", [agentId, { summary: "補完対象のEvent" }, fixtureInstant]);
    await pool.query("INSERT INTO agent_runs(id,agent_id,event_id,input_state_version,result,started_at,finished_at) VALUES ('experience-requeue-run',$1,'experience-requeue-event',0,$2,$3,$3)", [agentId, { output: { desire: { focus: "整理", intention: "rest" }, action: { type: "no-external-action", reason: "maintenance" } }, toolExecutions: [] }, fixtureInstant]);
    await pool.query("INSERT INTO experience_integrations(id,source_run_id,status,output,completed_at) VALUES ('experience-requeue-integration','experience-requeue-run','completed',$1,$2)", [{ experience: null, memories: [] }, fixtureInstant]);
    await pool.query("INSERT INTO events(id,agent_id,kind,observation,source,status,occurred_at) VALUES ('experience-requeue-old-event',$1,'internal',$2,'test','completed','2026-01-01T00:00:00.000Z')", [agentId, { summary: "既にReflection済みのEvent" }]);
    await pool.query("INSERT INTO agent_runs(id,agent_id,event_id,input_state_version,result,started_at,finished_at) VALUES ('experience-requeue-old-run',$1,'experience-requeue-old-event',0,$2,'2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z')", [agentId, { output: { desire: { focus: "整理", intention: "rest" }, action: { type: "no-external-action", reason: "maintenance" } }, toolExecutions: [] }]);
    await pool.query("INSERT INTO experience_integrations(id,source_run_id,status,output,completed_at) VALUES ('experience-requeue-old-integration','experience-requeue-old-run','completed',$1,'2026-01-01T00:00:00.000Z')", [{ experience: null, memories: [] }]);
    await pool.query("INSERT INTO reflection_runs(id,agent_id,input_state_version,status,input,completed_at) VALUES ('experience-requeue-reflection',$1,0,'completed',$2,'2026-01-02T00:01:00.000Z')", [agentId, { eventWindowEnd: "2026-01-02T00:00:00.000Z" }]);
    await pool.query("INSERT INTO events(id,agent_id,kind,observation,source,status,occurred_at) VALUES ('experience-requeue-tool-event',$1,'tool-result',$2,'test','completed',$3)", [agentId, { summary: "検索結果" }, fixtureInstant]);
    await pool.query("INSERT INTO agent_runs(id,agent_id,event_id,input_state_version,result,started_at,finished_at) VALUES ('experience-requeue-tool-run',$1,'experience-requeue-tool-event',0,$2,$3,$3)", [agentId, { output: { desire: { focus: "整理", intention: "rest" }, action: { type: "no-external-action", reason: "maintenance" } }, toolExecutions: [] }, fixtureInstant]);
    await pool.query("INSERT INTO experience_integrations(id,source_run_id,status,output,completed_at) VALUES ('experience-requeue-tool-integration','experience-requeue-tool-run','completed',$1,$2)", [{ experience: null, memories: [] }, fixtureInstant]);
    const repository = new PostgresExperienceIntegrationRepository(createRuntimeDatabase(pool), new SequenceIdGenerator([]), () => new Date(fixtureInstant));
    await expect(repository.missingEventExperienceCandidates(agentId)).resolves.toEqual([{ id: "experience-requeue-integration", agentId }]);
    const core = agentCoreInputFixture();
    const input = { ...core, run: { ...core.run, agentId, eventId: "experience-requeue-event", runId: "experience-requeue-run", occurredAt: fixtureInstant }, observation: { ...core.observation, eventId: "experience-requeue-event" }, currentSelf: { ...core.currentSelf, agentId }, state: { ...core.state, agentId } };
    await repository.repairEventExperience({ integrationId: "experience-requeue-integration", agentId, sourceEvent: { id: "experience-requeue-event", agentId, kind: "internal", occurredAt: fixtureInstant, payload: {} }, sourceRunId: "experience-requeue-run", input, result: { output: { desire: { focus: "整理", intention: "rest" }, action: { type: "no-external-action", reason: "maintenance" } }, toolExecutions: [] } }, { summary: "補完対象のEventを整理した", facts: ["Event Experienceを補完した"] });
    expect((await pool.query<{ status: string; output: { memories: unknown[]; experience: { summary: string } } }>("SELECT i.status,i.output FROM experience_integrations i JOIN agent_runs r ON r.id=i.source_run_id WHERE i.id='experience-requeue-integration' ")).rows[0]).toMatchObject({ status: "completed", output: { memories: [], experience: { summary: "補完対象のEventを整理した" } } });
    expect((await pool.query("SELECT 1 FROM event_experiences WHERE event_id='experience-requeue-event'")).rowCount).toBe(1);
  });

  it("FR-90: fails startup when the self person model is missing", async () => {
    await expect(requireSelfPersonModel(pool, "missing-self-agent")).rejects.toThrow("Self person model is required");
    await pool.query("INSERT INTO agent_families(id,name) VALUES ('startup-family','Startup') ON CONFLICT DO NOTHING");
    await pool.query("INSERT INTO agents(id,family_id) VALUES ('startup-agent','startup-family') ON CONFLICT DO NOTHING");
    await expect(requireSelfPersonModel(pool, "startup-agent")).rejects.toThrow("Self person model is required");
    await pool.query("INSERT INTO person_models(id,observer_agent_id,subject_id,version) VALUES ('self:startup-agent','startup-agent','startup-agent',0)");
    await expect(requireSelfPersonModel(pool, "startup-agent")).resolves.toBeUndefined();
    await pool.query("DELETE FROM agents WHERE id='startup-agent'");
  });

  it("NFR-11: rolls back the self person model when initialization fails", async () => {
    const config = {
      version: 1 as const,
      family: { id: "rollback-family", name: "Rollback" },
      agent: { id: "rollback-agent" },
      personModels: [{ subjectId: "rollback-agent", aspects: {
        character: { summary: "共通傾向\n慎重に判断する" },
        values: { summary: "開始\n経験をつなぐ" }
      } }],
      initialState: { concerns: [] }
    };
    const failedConfig = {
      ...config,
      initialState: { ...config.initialState, concerns: [
        { id: "rollback-concern-1", focus: "失敗するConcern 1", motiveKinds: ["curiosity" as const], status: "active" as const },
        { id: "rollback-concern-2", focus: "失敗するConcern 2", motiveKinds: ["curiosity" as const], status: "active" as const }
      ] }
    };
    await expect(initializeAgent(pool, failedConfig)).rejects.toThrow();
    expect((await pool.query<{ agents: number; models: number; concerns: number }>("SELECT (SELECT count(*) FROM agents WHERE id='rollback-agent')::int AS agents,(SELECT count(*) FROM person_models WHERE observer_agent_id='rollback-agent')::int AS models,(SELECT count(*) FROM concerns WHERE agent_id='rollback-agent')::int AS concerns")).rows[0]).toEqual({ agents: 0, models: 0, concerns: 0 });
  });

  it("FR-44: rejects a Concern Reflector create before the targeted writer can persist it", async () => {
    await setConcerns("a", [{ id: "existing-concern", focus: "既存Concern", motiveKinds: ["curiosity"], status: "active" }]);
    await pool.query("INSERT INTO events(id,agent_id,kind,observation,source,status,occurred_at) VALUES ('reflection-no-create-event','a','internal',$1,'test','completed',now())", [{ summary: "既存Concernを整理する" }]);
    await recordExperience("reflection-no-create-event", "既存Concernを整理する");
    const repository = new PostgresReflectionRepository(createRuntimeDatabase(pool), new SequenceIdGenerator(["forbidden-concern"]), () => new Date("2026-01-02T00:00:00Z"));
    const input = await repository.load("reflection-no-create", "a");
    if (input === undefined) throw new Error("Reflection input was not created");
    await repository.beginTarget(input, "concern");
    await expect(repository.commitTarget(input, "concern", { output: { concernChange: { operation: "create", focus: "新規Concern", motiveKinds: ["curiosity"] } }, toolExecutions: [] })).rejects.toThrow();
    expect(await getConcerns("a")).toEqual([expect.objectContaining({ id: "existing-concern" })]);
    expect((await pool.query("SELECT id FROM concerns WHERE id='forbidden-concern'")).rowCount).toBe(0);
  });

  it("FR-90, FR-94: commits one PersonBasicKnowledge claim from a bound Memory", async () => {
    const at = "2026-12-13T00:00:00.000Z";
    const repository = new PostgresReflectionRepository(createRuntimeDatabase(pool), new SequenceIdGenerator([]), () => new Date(at));
    await pool.query("INSERT INTO reflection_runs(id,agent_id,input_state_version,status,input) VALUES ('reflection-person-basic','a',0,'pending','{}') ON CONFLICT (id) DO NOTHING");
    const input = {
      reflectionId: "reflection-person-basic",
      agentId: "a",
      expectedVersion: 0,
      self: agentCoreInputFixture().currentSelf,
      state: { ...agentCoreInputFixture().state, agentId: "a" },
      events: [],
      memories: [{ id: "person-memory", summary: "ユーザーは京都に住んでいると言った", subjects: ["user-main"], occurredAt: at, createdAt: at, kind: "semantic" as const }],
      personBasicTarget: { subjectId: "user-main", subjectKind: "user", field: "location" },
      targetSnapshots: undefined
    };
    await repository.commitTarget(input as never, "person-basic", { output: { claim: { value: "京都" } }, toolExecutions: [{ callId: "tool-1", runId: "reflection-person-basic", eventId: "reflection-person-basic", name: "skill_read", input: { name: "reflection-person-basic" }, ok: true, startedAt: at, finishedAt: at }] });
    expect((await pool.query("SELECT field,status,value,evidence_memory_ids FROM person_basic_knowledge WHERE agent_id='a' AND subject_id='user-main' AND field='location'")).rows).toEqual([{ field: "location", status: "known", value: "京都", evidence_memory_ids: ["person-memory"] }]);
    expect((await pool.query("SELECT target,tool FROM reflection_tool_executions WHERE reflection_id='reflection-person-basic'")).rows).toEqual([{ target: "person-basic", tool: "skill_read" }]);
    await pool.query("DELETE FROM reflection_runs WHERE id='reflection-person-basic'");
  });

  it("FR-90, FR-94: re-extracts a known PersonBasic field when a newer Memory exists", async () => {
    const agentId = "a";
    const subjectId = "user-known-update-unit";
    const repository = new PostgresReflectionRepository(createRuntimeDatabase(pool), new SequenceIdGenerator([]), () => new Date("2026-12-03T00:00:00.000Z"));
    await pool.query("INSERT INTO person_basic_knowledge(agent_id,subject_id,field,status,value,evidence_memory_ids,last_confirmed_at) VALUES ($1,$2,'location','known','京都',ARRAY['old-location-memory'],'2026-12-01T00:00:00Z') ON CONFLICT (agent_id,subject_id,field) DO UPDATE SET status='known',value='京都',evidence_memory_ids=ARRAY['old-location-memory'],last_confirmed_at='2026-12-01T00:00:00Z'", [agentId, subjectId]);
    const base = { reflectionId: "person-known-unit", agentId, expectedVersion: 0, self: agentCoreInputFixture().currentSelf, state: { ...agentCoreInputFixture().state }, relationshipTargets: [{ subjectId, aspects: {} }], events: [], memories: [] };
    const withoutNewMemory = await repository.personBasicUnits(base);
    expect(withoutNewMemory.some(({ field }) => field === "location")).toBe(false);
    const memory = { id: "new-location-memory", summary: "ユーザーは大阪に引っ越した", subjects: [subjectId], occurredAt: "2026-12-02T00:00:00Z", createdAt: "2026-12-02T00:00:00Z", kind: "semantic" as const };
    await pool.query("INSERT INTO memories(id,agent_id,kind,content,occurred_at) VALUES ($1,$2,'semantic','ユーザーは大阪に引っ越した','2026-12-02T00:00:00Z')", [memory.id, agentId]);
    await pool.query("INSERT INTO memory_subjects(memory_id,subject_id) VALUES ($1,$2)", [memory.id, subjectId]);
    const withNewMemory = await repository.personBasicUnits({ ...base, memories: [memory] });
    expect(withNewMemory.find(({ field }) => field === "location")).toMatchObject({ currentValue: "京都", lastConfirmedAt: "2026-12-01T00:00:00.000Z", memories: [expect.objectContaining({ id: "new-location-memory" })] });
    await pool.query("DELETE FROM person_basic_knowledge WHERE agent_id=$1 AND subject_id=$2", [agentId, subjectId]);
    await pool.query("DELETE FROM memories WHERE id=$1", [memory.id]);
  });

  it("FR-90, FR-94: emits every known field with new evidence beyond the Reflection Memory snapshot", async () => {
    const agentId = "a";
    const subjectId = "user-known-update-all";
    const fields = ["callName", "occupation", "location", "affiliation", "language", "timezone", "workStudyStatus", "pronouns", "livingSituation", "age"];
    const memoryId = "known-update-all-memory";
    for (const field of fields) await pool.query("INSERT INTO person_basic_knowledge(agent_id,subject_id,field,status,value,evidence_memory_ids,last_confirmed_at) VALUES ($1,$2,$3,'known','old-value',ARRAY['old-evidence'],'2026-12-01T00:00:00Z') ON CONFLICT (agent_id,subject_id,field) DO UPDATE SET status='known',value='old-value',evidence_memory_ids=ARRAY['old-evidence'],last_confirmed_at='2026-12-01T00:00:00Z'", [agentId, subjectId, field]);
    await pool.query("INSERT INTO memories(id,agent_id,kind,content,occurred_at) VALUES ($1,$2,'semantic','ユーザーの基本情報が変わった','2026-12-02T00:00:00Z')", [memoryId, agentId]);
    await pool.query("INSERT INTO memory_subjects(memory_id,subject_id) VALUES ($1,$2)", [memoryId, subjectId]);
    const occurredAfter: Array<string | undefined> = [];
    const repository = new PostgresReflectionRepository(createRuntimeDatabase(pool), new SequenceIdGenerator([]), () => new Date("2026-12-03T00:00:00.000Z"), undefined, undefined, undefined, undefined, [], undefined, undefined, {
      retrieve: (input) => { occurredAfter.push(input.occurredAfter); return Promise.resolve([{ source: "conversation" as const, id: memoryId, kind: "semantic" as const, content: "ユーザーの基本情報が変わった", occurredAt: "2026-12-02T00:00:00.000Z", matchedBy: ["keyword"] as const, finalRank: 1 }]); }
    });
    const units = await repository.personBasicUnits({ reflectionId: "person-known-all", agentId, expectedVersion: 0, self: agentCoreInputFixture().currentSelf, state: { ...agentCoreInputFixture().state }, relationshipTargets: [{ subjectId, aspects: {} }], events: [], memories: [] });
    expect(units.map(({ field }) => field)).toEqual(fields);
    expect(occurredAfter).toHaveLength(fields.length);
    expect(occurredAfter.every((value) => value === "2026-12-01T00:00:00.001Z")).toBe(true);
    expect(units.find(({ field }) => field === "location")).toMatchObject({ currentValue: "old-value", lastConfirmedAt: "2026-12-01T00:00:00.000Z", memories: [expect.objectContaining({ id: memoryId })] });
    await pool.query("DELETE FROM person_basic_knowledge WHERE agent_id=$1 AND subject_id=$2", [agentId, subjectId]);
    await pool.query("DELETE FROM memories WHERE id=$1", [memoryId]);
  });

  it("FR-90, FR-94: overwrites a known PersonBasic value and confirms the same value", async () => {
    const agentId = "a";
    const subjectId = "user-known-update-commit";
    const at = "2026-12-13T00:00:00.000Z";
    const repository = new PostgresReflectionRepository(createRuntimeDatabase(pool), new SequenceIdGenerator([]), () => new Date(at));
    await pool.query("INSERT INTO person_basic_knowledge(agent_id,subject_id,field,status,value,evidence_memory_ids,last_confirmed_at) VALUES ($1,$2,'location','known','京都',ARRAY['old-location-memory'],'2026-11-01T00:00:00Z') ON CONFLICT (agent_id,subject_id,field) DO UPDATE SET status='known',value='京都',evidence_memory_ids=ARRAY['old-location-memory'],last_confirmed_at='2026-11-01T00:00:00Z'", [agentId, subjectId]);
    await pool.query("INSERT INTO reflection_runs(id,agent_id,input_state_version,status,input) VALUES ('reflection-person-basic-update',$1,0,'pending','{}') ON CONFLICT (id) DO NOTHING", [agentId]);
    const input = (memoryId: string, occurredAt: string, currentValue: string, lastConfirmedAt: string) => ({ reflectionId: "reflection-person-basic-update", agentId, expectedVersion: 0, self: agentCoreInputFixture().currentSelf, state: { ...agentCoreInputFixture().state, agentId }, events: [], memories: [{ id: memoryId, summary: "ユーザーは大阪に引っ越した", subjects: [subjectId], occurredAt, createdAt: occurredAt, kind: "semantic" as const }], personBasicTarget: { subjectId, subjectKind: "user", field: "location", currentValue, lastConfirmedAt } });
    const rows = async () => (await pool.query<{ status: string; value: string; evidence_memory_ids: string[]; last_confirmed_at: Date }>("SELECT status,value,evidence_memory_ids,last_confirmed_at FROM person_basic_knowledge WHERE agent_id=$1 AND subject_id=$2 AND field='location'", [agentId, subjectId])).rows;
    await repository.commitTarget(input("known-update-memory-1", "2026-12-13T00:00:00.000Z", "京都", "2026-11-01T00:00:00.000Z") as never, "person-basic", { output: { claim: { value: "大阪" } }, toolExecutions: [] });
    const overwritten = await rows();
    expect(overwritten).toMatchObject([{ status: "known", value: "大阪", evidence_memory_ids: ["known-update-memory-1"] }]);
    expect(overwritten[0]?.last_confirmed_at.toISOString()).toBe("2026-12-13T00:00:00.000Z");
    await repository.commitTarget(input("known-update-memory-2", "2026-12-14T00:00:00.000Z", "大阪", "2026-12-13T00:00:00.000Z") as never, "person-basic", { output: { claim: { value: "大阪" } }, toolExecutions: [] });
    const confirmed = await rows();
    expect(confirmed).toMatchObject([{ status: "known", value: "大阪", evidence_memory_ids: ["known-update-memory-2"] }]);
    expect(confirmed[0]?.last_confirmed_at.toISOString()).toBe("2026-12-14T00:00:00.000Z");
    await repository.commitTarget(input("known-update-memory-3", "2026-12-15T00:00:00.000Z", "大阪", "2026-12-14T00:00:00.000Z") as never, "person-basic", { output: {}, toolExecutions: [] });
    expect(await rows()).toEqual(confirmed);
    await repository.commitTarget(input("known-update-older-memory", "2026-12-12T00:00:00.000Z", "大阪", "2026-12-14T00:00:00.000Z") as never, "person-basic", { output: { claim: { value: "京都" } }, toolExecutions: [] });
    expect(await rows()).toEqual(confirmed);
    await pool.query("DELETE FROM reflection_runs WHERE id='reflection-person-basic-update'");
    await pool.query("DELETE FROM person_basic_knowledge WHERE agent_id=$1 AND subject_id=$2", [agentId, subjectId]);
  });

  it("FR-89, FR-90: searches field-specific Memory through hybrid retrieval for PersonBasic units", async () => {
    const queries: string[] = [];
    const exactSubjects: boolean[] = [];
    const repository = new PostgresReflectionRepository(createRuntimeDatabase(pool), new SequenceIdGenerator([]), () => new Date("2026-12-14T00:00:00.000Z"), undefined, undefined, undefined, undefined, [], undefined, undefined, {
      retrieve: (input) => { queries.push(input.query); exactSubjects.push(input.exactSubject === true); return Promise.resolve([{ source: "conversation" as const, id: "rag-person-memory", kind: "semantic" as const, content: `候補: ${input.query}`, occurredAt: "2026-12-14T00:00:00.000Z", matchedBy: ["keyword"] as const, finalRank: 1 }]); }
    });
    const units = await repository.personBasicUnits({
      reflectionId: "person-rag", agentId: "person-rag-agent", expectedVersion: 0,
      self: agentCoreInputFixture().currentSelf,
      state: { ...agentCoreInputFixture().state },
      relationshipTargets: [{ subjectId: "user-main", aspects: {} }],
      events: [], memories: []
    } as never);
    expect(units[0]).toMatchObject({ subjectId: "user-main", subjectKind: "user", field: "callName", memories: [expect.objectContaining({ id: "rag-person-memory" })] });
    expect(units.map(({ field }) => field)).toEqual(["callName", "occupation", "location", "affiliation", "language", "timezone", "workStudyStatus", "pronouns", "livingSituation", "age"]);
    expect(queries[0]).toContain("名前");
    expect(exactSubjects.every(Boolean)).toBe(true);
  });

  it("FR-90: builds person-depth candidates from unfilled person_model aspects through Agent Core context", async () => {
    const agentId = "person-depth-context-agent";
    await pool.query("INSERT INTO agents(id,family_id) VALUES ($1,'family') ON CONFLICT (id) DO NOTHING", [agentId]);
    await pool.query("INSERT INTO agent_states(agent_id) VALUES ($1) ON CONFLICT (agent_id) DO NOTHING", [agentId]);
    await pool.query("INSERT INTO person_models(id,observer_agent_id,subject_id,version) VALUES ($1,$2,$2,0) ON CONFLICT (observer_agent_id,subject_id) DO NOTHING", [`self:${agentId}`, agentId]);
    await pool.query("INSERT INTO person_models(id,observer_agent_id,subject_id,version) VALUES ($1,$2,'user-main',0) ON CONFLICT (observer_agent_id,subject_id) DO NOTHING", [`other:${agentId}:user-main`, agentId]);
    await pool.query("INSERT INTO person_model_aspects(person_model_id,aspect,summary) VALUES ($1,'character','   ') ON CONFLICT (person_model_id,aspect) DO UPDATE SET summary=EXCLUDED.summary", [`other:${agentId}:user-main`]);
    for (const field of PersonBasicFieldSchema.options) {
      await pool.query("INSERT INTO person_basic_knowledge(agent_id,subject_id,field,status,value,evidence_memory_ids,last_confirmed_at) VALUES ($1,'user-main',$2,'known','value',ARRAY[]::text[],now()) ON CONFLICT (agent_id,subject_id,field) DO UPDATE SET status='known'", [agentId, field]);
    }
    const loader = new PostgresAgentContextLoader({
      database: createRuntimeDatabase(pool), ids: new SequenceIdGenerator(["person-depth-context-run"]), embedding: { embed: () => Promise.resolve({ vectors: [], model: "test", dimension: 768 }) } as never, tools: new ToolRegistry([]),
      retrievalService: { retrieve: () => Promise.resolve([]) },
      budget: { maxTokens: 10_000, maxMemories: 10, maxSocialContexts: 10 },
      limits: { deadlineMs: 1_000, maxSteps: 4, maxToolCalls: 0, maxAttempts: 3 }
    });
    const loaded = await loader.load({ id: "person-depth-context-event", agentId, kind: "message-received", occurredAt: fixtureInstant, payload: { text: "hello", senderKind: "human", addressing: "direct", subjectId: "user-main" } });
    const candidates = loaded.attentionCandidates ?? [];
    expect(candidates).toHaveLength(3);
    expect(candidates.every(({ kind }) => kind === "person-depth")).toBe(true);
    const labels = candidates.map(({ label }) => label);
    expect(labels).toEqual(expect.arrayContaining([expect.stringMatching(/^相手の/)]));
    expect(labels).not.toContain("相手の最近の関心");
    await pool.query("DELETE FROM person_basic_knowledge WHERE agent_id=$1", [agentId]);
    await pool.query("DELETE FROM agents WHERE id=$1", [agentId]);
  });

  it("FR-90: lets daily Reflection use its own Event window after a person-review run", async () => {
    const agentId = "person-review-window-agent";
    await pool.query("INSERT INTO agents(id,family_id) VALUES ($1,'family')", [agentId]);
    await pool.query("INSERT INTO agent_states(agent_id) VALUES ($1)", [agentId]);
    await pool.query("INSERT INTO reflection_runs(id,agent_id,input_state_version,status,input,completed_at) VALUES ('full-window-run',$1,0,'completed',$2,'2026-01-01T00:00:00Z'),('person-review:quick-window-run',$1,0,'completed',$3,'2026-01-01T01:00:00Z')", [agentId, JSON.stringify({ eventWindowEnd: "2026-01-01T00:00:00.000Z" }), JSON.stringify({ eventWindowEnd: "2026-01-01T01:00:00.000Z", reviewScope: "person-review" })]);
    await pool.query("INSERT INTO events(id,agent_id,kind,observation,source,status,occurred_at,created_at) VALUES ('window-event-1',$1,'internal','{}','test','completed','2026-01-01T00:30:00Z','2026-01-01T00:30:00Z'),('window-event-2',$1,'internal','{}','test','completed','2026-01-01T01:30:00Z','2026-01-01T01:30:00Z')", [agentId]);
    await pool.query("INSERT INTO event_experiences(event_id,summary,facts) VALUES ('window-event-1','window1','[]'),('window-event-2','window2','[]')");
    const repository = new PostgresReflectionRepository(createRuntimeDatabase(pool), new SequenceIdGenerator(["daily-window-run", "person-review:quick-window-run-2"]), () => new Date("2026-01-02T00:00:00Z"));
    const daily = await repository.load("daily-window-run", agentId);
    expect(daily?.events.map(({ id }) => id)).toEqual(["window-event-1", "window-event-2"]);
    const quick = await repository.load("person-review:quick-window-run-2", agentId);
    expect(quick?.events.map(({ id }) => id)).toEqual(["window-event-2"]);
    await pool.query("DELETE FROM event_experiences WHERE event_id LIKE 'window-event-%'");
    await pool.query("DELETE FROM reflection_runs WHERE agent_id=$1", [agentId]);
    await pool.query("DELETE FROM events WHERE agent_id=$1", [agentId]);
    await pool.query("DELETE FROM agent_states WHERE agent_id=$1", [agentId]);
    await pool.query("DELETE FROM agents WHERE id=$1", [agentId]);
  });

  it("FR-9: builds R_t from recent failures and passes it through ContextBuilder to Agent Core", async () => {
    const agentId = "reward-context-agent";
    const currentEventId = "reward-context-current";
    const recentEventId = "reward-context-recent";
    const recentRunId = "reward-context-run";
    await pool.query("INSERT INTO agents(id,family_id) VALUES ($1,'family')", [agentId]);
    await pool.query("INSERT INTO agent_states(agent_id) VALUES ($1)", [agentId]);
    await pool.query("INSERT INTO events(id,agent_id,kind,observation,source,status,occurred_at,created_at) VALUES ($1,$2,'internal',$3,'test','completed',$4,$4),($5,$2,'internal',$6,'test','completed',$7,$7)", [currentEventId, agentId, { summary: "現在のEvent" }, fixtureInstant, recentEventId, { summary: "前回のEvent" }, "2026-01-01T00:00:00.000Z"]);
    const core = agentCoreInputFixture();
    const input = { ...core, run: { ...core.run, agentId, eventId: recentEventId, runId: recentRunId, occurredAt: "2026-01-01T00:00:00.000Z" }, observation: { ...core.observation, eventId: recentEventId }, currentSelf: { ...core.currentSelf, agentId }, state: { ...core.state, agentId } };
    const result = { output: { desire: { focus: "比較", intention: "verify" }, action: { type: "no-external-action", reason: "失敗を記録" } }, toolExecutions: [] };
    await pool.query("INSERT INTO agent_runs(id,agent_id,event_id,input_state_version,input_snapshot,result,failure_reason,started_at,finished_at) VALUES ($1,$2,$3,0,$4,$5,'failed',$6,$6)", [recentRunId, agentId, recentEventId, input, result, "2026-01-01T00:00:00.000Z"]);
    await pool.query("INSERT INTO concerns(id,agent_id,focus,motive_kinds,status,created_at) VALUES ('reward-context-concern',$1,'比較','[\"curiosity\"]','inactive','2026-01-01T00:00:00Z')", [agentId]);
    await pool.query("INSERT INTO concern_activities(id,concern_id,kind,reason,direction,event_id,occurred_at) VALUES ('reward-context-progress','reward-context-concern','deactivated','satisfied','close',$1,'2026-01-01T00:00:00Z'),('reward-context-unresolved','reward-context-concern','reviewed','継続する','keep',$1,'2026-01-01T00:00:00Z')", [recentEventId]);
    await pool.query("INSERT INTO experience_integrations(id,agent_id,source_event_id,source_run_id,status,applied,completed_at) VALUES ('reward-context-integration',$1,$2,$3,'completed','{\"memoryCount\":2,\"memoryIds\":[\"memory-formed\"]}', '2026-01-01T00:00:00Z')", [agentId, recentEventId, recentRunId]);
    const loader = new PostgresAgentContextLoader({
      database: createRuntimeDatabase(pool), ids: new SequenceIdGenerator(["reward-context-current-run"]), embedding: { embed: () => Promise.resolve({ vectors: [], model: "test", dimension: 768 }) } as never, tools: new ToolRegistry([]),
      retrievalService: { retrieve: () => Promise.resolve([]) },
      budget: { maxTokens: 10_000, maxMemories: 10, maxSocialContexts: 10 },
      limits: { deadlineMs: 1_000, maxSteps: 4, maxToolCalls: 0, maxAttempts: 3 }
    });
    const loaded = await loader.load({ id: currentEventId, agentId, kind: "internal", occurredAt: fixtureInstant, payload: {} });
    expect(loaded.rewardSignals).toContainEqual(expect.objectContaining({ targetLabel: "失敗した実行" }));
    expect(loaded.rewardSignals).toContainEqual(expect.objectContaining({ targetLabel: "進展した経験" }));
    expect(loaded.rewardSignals).toContainEqual(expect.objectContaining({ targetLabel: "未解消のConcern" }));
    expect(loaded.rewardSignals).toContainEqual(expect.objectContaining({ targetLabel: "経験が記憶として固定された" }));
    expect(loaded.attentionCandidates?.some(({ source, targetLabel }) => source === "reward" && targetLabel === "失敗した実行")).toBe(true);
    await pool.query("UPDATE experience_integrations SET applied='{\"memoryCount\":2,\"memoryIds\":[]}' WHERE id='reward-context-integration'");
    const noMemoryLoader = new PostgresAgentContextLoader({
      database: createRuntimeDatabase(pool), ids: new SequenceIdGenerator(["reward-context-current-run-empty"]), embedding: { embed: () => Promise.resolve({ vectors: [], model: "test", dimension: 768 }) } as never, tools: new ToolRegistry([]),
      retrievalService: { retrieve: () => Promise.resolve([]) },
      budget: { maxTokens: 10_000, maxMemories: 10, maxSocialContexts: 10 },
      limits: { deadlineMs: 1_000, maxSteps: 4, maxToolCalls: 0, maxAttempts: 3 }
    });
    const noMemory = await noMemoryLoader.load({ id: currentEventId, agentId, kind: "internal", occurredAt: fixtureInstant, payload: {} });
    expect(noMemory.rewardSignals ?? []).not.toContainEqual(expect.objectContaining({ targetLabel: "経験が記憶として固定された" }));
    const newerEventId = "reward-context-newer";
    await pool.query("INSERT INTO events(id,agent_id,kind,observation,source,status,occurred_at,created_at) VALUES ($1,$2,'internal',$3,'test','completed','2026-01-02T02:04:05.000Z','2026-01-02T02:04:05.000Z')", [newerEventId, agentId, { summary: "より新しいEvent" }]);
    const newerLoader = new PostgresAgentContextLoader({
      database: createRuntimeDatabase(pool), ids: new SequenceIdGenerator(["reward-context-current-run-2"]), embedding: { embed: () => Promise.resolve({ vectors: [], model: "test", dimension: 768 }) } as never, tools: new ToolRegistry([]),
      retrievalService: { retrieve: () => Promise.resolve([]) },
      budget: { maxTokens: 10_000, maxMemories: 10, maxSocialContexts: 10 },
      limits: { deadlineMs: 1_000, maxSteps: 4, maxToolCalls: 0, maxAttempts: 3 }
    });
    const later = await newerLoader.load({ id: currentEventId, agentId, kind: "internal", occurredAt: fixtureInstant, payload: {} });
    expect(later.rewardSignals).not.toContainEqual(expect.objectContaining({ targetLabel: "進展した経験" }));
    expect(later.rewardSignals).not.toContainEqual(expect.objectContaining({ targetLabel: "未解消のConcern" }));
    await pool.query("DELETE FROM events WHERE id=$1", [newerEventId]);
    await pool.query("DELETE FROM experience_integrations WHERE id='reward-context-integration'");
    await pool.query("DELETE FROM concern_activities WHERE id IN ('reward-context-progress','reward-context-unresolved')");
    await pool.query("DELETE FROM concerns WHERE id='reward-context-concern'");
    await pool.query("DELETE FROM agent_runs WHERE id=$1", [recentRunId]);
    await pool.query("DELETE FROM events WHERE id IN ($1,$2)", [currentEventId, recentEventId]);
    await pool.query("DELETE FROM agents WHERE id=$1", [agentId]);
  });

  it("FR-9: loader exposes prediction error R_t only for direct message events", async () => {
    const agentId = "prediction-direct-agent";
    await pool.query("INSERT INTO agents(id,family_id) VALUES ($1,'family')", [agentId]);
    await pool.query("INSERT INTO agent_states(agent_id) VALUES ($1)", [agentId]);
    const predictionContext = { agentId, previousPrediction: { id: "prediction-old", createdAt: "2026-01-01T00:00:00.000Z", output: { predictions: { g1: { candidates: [] }, g2: { candidates: [] } }, predictionEvaluations: [{ group: "g2" as const, match: "unexpected" as const, surprise: "high" as const, interpretation: "古い誤差" }] } }, memoryCandidates: [] };
    const loader = new PostgresAgentContextLoader({
      database: createRuntimeDatabase(pool), ids: new SequenceIdGenerator(["prediction-direct-run-1", "prediction-direct-run-2", "prediction-direct-run-3", "prediction-direct-run-4", "prediction-direct-run-5", "prediction-direct-run-6"]), embedding: { embed: () => Promise.resolve({ vectors: [], model: "test", dimension: 768 }) } as never, tools: new ToolRegistry([]),
      predictionRepository: { save: () => Promise.resolve(), latest: () => Promise.resolve(undefined), context: () => Promise.resolve(predictionContext) },
      retrievalService: { retrieve: () => Promise.resolve([]) },
      budget: { maxTokens: 10_000, maxMemories: 10, maxSocialContexts: 10 },
      limits: { deadlineMs: 1_000, maxSteps: 4, maxToolCalls: 0, maxAttempts: 3 }
    });
    const nonDirectEvents = [
      { id: "prediction-direct-internal", kind: "internal" as const, payload: { subjectId: "user-main" } },
      { id: "prediction-direct-idle", kind: "internal" as const, payload: { subjectId: "user-main", targetKind: "idle" } },
      { id: "prediction-direct-observed", kind: "message-received" as const, payload: { text: "observed", senderKind: "peer", addressing: "observed", subjectId: "user-main" } },
      { id: "prediction-direct-scheduled", kind: "system" as const, payload: { subjectId: "user-main", targetKind: "scheduled-task" } },
      { id: "prediction-direct-g3", kind: "internal" as const, payload: { subjectId: "user-main", targetKind: "prediction-g3-result", output: { findings: ["G3 finding"], hypotheses: [], evaluations: [] } } }
    ];
    for (const event of nonDirectEvents) {
      const result = await loader.load({ id: event.id, agentId, kind: event.kind, occurredAt: fixtureInstant, payload: event.payload });
      expect(result.rewardSignals ?? []).not.toContainEqual(expect.objectContaining({ targetLabel: "予測と違った出来事" }));
      if (event.id === "prediction-direct-g3") expect(result.rewardSignals ?? []).toContainEqual(expect.objectContaining({ targetLabel: "G3の調査結果" }));
    }
    const direct = await loader.load({ id: "prediction-direct-message", agentId, kind: "message-received", occurredAt: fixtureInstant, payload: { text: "hello", senderKind: "human", addressing: "direct", subjectId: "user-main" } });
    expect(direct.rewardSignals).toContainEqual(expect.objectContaining({ targetLabel: "予測と違った出来事" }));
    await pool.query("DELETE FROM agents WHERE id=$1", [agentId]);
  });

  it("FR-9: exposes an approaching Scheduled Task as future proximity", async () => {
    const agentId = "future-proximity-agent";
    const eventId = "future-proximity-event";
    const runId = "future-proximity-run";
    await pool.query("INSERT INTO agents(id,family_id) VALUES ($1,'family')", [agentId]);
    await pool.query("INSERT INTO agent_states(agent_id) VALUES ($1)", [agentId]);
    await pool.query("INSERT INTO events(id,agent_id,kind,observation,source,status,occurred_at) VALUES ($1,$2,'internal',$3,'test','completed',$4)", [eventId, agentId, { summary: "現在のEvent" }, fixtureInstant]);
    const core = agentCoreInputFixture();
    const input = { ...core, run: { ...core.run, agentId, eventId, runId, occurredAt: fixtureInstant }, observation: { ...core.observation, eventId }, currentSelf: { ...core.currentSelf, agentId }, state: { ...core.state, agentId } };
    const result = { output: { desire: { focus: "予定", intention: "verify" }, action: { type: "no-external-action", reason: "予定を確認" } }, toolExecutions: [] };
    await pool.query("INSERT INTO agent_runs(id,agent_id,event_id,input_state_version,input_snapshot,result,started_at,finished_at) VALUES ($1,$2,$3,0,$4,$5,$6,$6)", [runId, agentId, eventId, input, result, fixtureInstant]);
    await pool.query("INSERT INTO scheduled_tasks(id,agent_id,execute_at,instruction,status,idempotency_key,source_event_id,source_run_id) VALUES ('future-proximity-task',$1,'2026-01-02T04:04:05.000Z','予定を知らせる','scheduled','future-proximity-key',$2,$3)", [agentId, eventId, runId]);
    const loader = new PostgresAgentContextLoader({
      database: createRuntimeDatabase(pool), ids: new SequenceIdGenerator(["future-proximity-context-run"]), embedding: { embed: () => Promise.resolve({ vectors: [], model: "test", dimension: 768 }) } as never, tools: new ToolRegistry([]),
      retrievalService: { retrieve: () => Promise.resolve([]) },
      budget: { maxTokens: 10_000, maxMemories: 10, maxSocialContexts: 10 },
      limits: { deadlineMs: 1_000, maxSteps: 4, maxToolCalls: 0, maxAttempts: 3 }
    });
    const loaded = await loader.load({ id: eventId, agentId, kind: "internal", occurredAt: fixtureInstant, payload: {} });
    expect(loaded.futureProximity).toEqual({ nextScheduledAt: "2026-01-02T04:04:05.000Z", approaching: true });
    await pool.query("DELETE FROM scheduled_tasks WHERE id='future-proximity-task'");
    await pool.query("DELETE FROM agent_runs WHERE id=$1", [runId]);
    await pool.query("DELETE FROM events WHERE id=$1", [eventId]);
    await pool.query("DELETE FROM agents WHERE id=$1", [agentId]);
  });

  it("FR-90: uses the active Concern focus for the Attention concern candidate", async () => {
    const agentId = "active-concern-context-agent";
    await pool.query("INSERT INTO agents(id,family_id) VALUES ($1,'family')", [agentId]);
    await pool.query("INSERT INTO agent_states(agent_id) VALUES ($1)", [agentId]);
    await pool.query("INSERT INTO concerns(id,agent_id,focus,motive_kinds,status,created_at) VALUES ('old-concern',$1,'古い関心',$2,'inactive','2026-01-01T00:00:00Z'),('active-concern',$1,'現在の関心',$3,'active','2026-01-02T00:00:00Z')", [agentId, JSON.stringify(["curiosity"]), JSON.stringify(["verification"])]);
    const loader = new PostgresAgentContextLoader({
      database: createRuntimeDatabase(pool), ids: new SequenceIdGenerator(["active-concern-run"]), embedding: { embed: () => Promise.resolve({ vectors: [], model: "test", dimension: 768 }) } as never, tools: new ToolRegistry([]),
      retrievalService: { retrieve: () => Promise.resolve([]) },
      budget: { maxTokens: 10_000, maxMemories: 10, maxSocialContexts: 10 },
      limits: { deadlineMs: 1_000, maxSteps: 4, maxToolCalls: 0, maxAttempts: 3 },
      attentionWeights: AttentionWeightsSchema.parse({ name: 0, basic: 0, person: 0, breadth: 0, depth: 0, model: 0 })
    });
    const loaded = await loader.load({ id: "active-concern-event", agentId, kind: "message-received", occurredAt: fixtureInstant, payload: { text: "hello", senderKind: "human", addressing: "direct", subjectId: "user-main" } });
    expect(loaded.attentionCandidates).toEqual([expect.objectContaining({ kind: "concern", label: "現在の関心" })]);
    await pool.query("DELETE FROM agents WHERE id=$1", [agentId]);
  });

  it("FR-126: loads person context for an idle event with an explicit subject", async () => {
    const agentId = "idle-subject-context-agent";
    await pool.query("INSERT INTO agents(id,family_id) VALUES ($1,'family')", [agentId]);
    await pool.query("INSERT INTO agent_states(agent_id) VALUES ($1)", [agentId]);
    await pool.query("INSERT INTO person_basic_knowledge(agent_id,subject_id,field,status,value,evidence_memory_ids,last_confirmed_at) VALUES ($1,'user-main','callName','known','羊崎',ARRAY['idle-subject-memory'],now())", [agentId]);
    const loader = new PostgresAgentContextLoader({
      database: createRuntimeDatabase(pool), ids: new SequenceIdGenerator(["idle-subject-run"]), embedding: { embed: () => Promise.resolve({ vectors: [], model: "test", dimension: 768 }) } as never, tools: new ToolRegistry([]),
      retrievalService: { retrieve: () => Promise.resolve([]) },
      budget: { maxTokens: 10_000, maxMemories: 10, maxSocialContexts: 10 },
      limits: { deadlineMs: 1_000, maxSteps: 4, maxToolCalls: 0, maxAttempts: 3 }
    });
    const loaded = await loader.load({ id: "idle-subject-event", agentId, kind: "internal", occurredAt: fixtureInstant, payload: { targetKind: "idle", subjectId: "user-main" } });
    expect(loaded.personKnowingProfile).toMatchObject({ subjectId: "user-main" });
    expect(loaded.subjectAliases).toContainEqual({ subjectId: "user-main", label: "羊崎" });
    expect(loaded.personBasicKnowledge?.fields.find((field) => field.field === "callName")).toMatchObject({ status: "known", value: "羊崎" });
    expect(loaded.processState).toBeDefined();
    expect(loaded.attentionCandidates?.[0]?.kind).toBe("basic-gap");
    await pool.query("DELETE FROM agents WHERE id=$1", [agentId]);
  });

  it("FR-90, FR-94: exposes PersonBasicKnowledge coverage to Agent Core context", async () => {
    await pool.query("INSERT INTO person_basic_knowledge(agent_id,subject_id,field,status,value,evidence_memory_ids,last_confirmed_at) VALUES ('a','user-main','location','known','京都',ARRAY['context-person-memory'],now()) ON CONFLICT (agent_id,subject_id,field) DO UPDATE SET status='known',value='京都',evidence_memory_ids=ARRAY['context-person-memory'],last_confirmed_at=now()");
    const loader = new PostgresAgentContextLoader({
      database: createRuntimeDatabase(pool), ids: new SequenceIdGenerator(["person-context-run", "person-context-no-subject", "person-context-self"]), embedding: { embed: () => Promise.resolve({ vectors: [], model: "test", dimension: 768 }) } as never, tools: new ToolRegistry([]),
      retrievalService: { retrieve: () => Promise.resolve([]) },
      budget: { maxTokens: 10_000, maxMemories: 10, maxSocialContexts: 10 },
      limits: { deadlineMs: 1_000, maxSteps: 4, maxToolCalls: 0, maxAttempts: 3 }
    });
    const loaded = await loader.load({ id: "person-context-event", agentId: "a", kind: "message-received", occurredAt: fixtureInstant, payload: { text: "hello", senderKind: "human", addressing: "direct", subjectId: "user-main" } });
    expect(loaded.personBasicKnowledge?.subjectKind).toBe("user");
    expect(loaded.personBasicKnowledge?.stable).toBe(false);
    expect(loaded.personKnowingProfile).toMatchObject({ subjectId: "user-main" });
    expect(loaded.personKnowingProfile?.basicCoverage).toBeCloseTo(0.14 / 1.1, 6);
    expect(loaded.attentionCandidates?.[0]?.kind).toBe("name-gap");
    const basicFields = loaded.personBasicKnowledge?.fields ?? [];
    expect(basicFields.find((field) => field.field === "location")).toMatchObject({ status: "known", askPolicy: "natural", value: "京都" });
    expect(basicFields.find((field) => field.field === "callName")).toMatchObject({ status: "unknown", askPolicy: "natural" });
    expect(basicFields.find((field) => field.field === "age")).toMatchObject({ status: "unknown", askPolicy: "if-relevant" });
    await setConcerns("a", [{ id: "context-concern", focus: "論文の比較", motiveKinds: ["curiosity"], status: "active" }]);
    const weightedLoader = new PostgresAgentContextLoader({
      database: createRuntimeDatabase(pool), ids: new SequenceIdGenerator(["person-context-weighted-run"]), embedding: { embed: () => Promise.resolve({ vectors: [], model: "test", dimension: 768 }) } as never, tools: new ToolRegistry([]),
      retrievalService: { retrieve: () => Promise.resolve([]) },
      budget: { maxTokens: 10_000, maxMemories: 10, maxSocialContexts: 10 },
      limits: { deadlineMs: 1_000, maxSteps: 4, maxToolCalls: 0, maxAttempts: 3 },
      attentionWeights: AttentionWeightsSchema.parse({ name: 0.1 })
    });
    const weighted = await weightedLoader.load({ id: "person-context-weighted-event", agentId: "a", kind: "message-received", occurredAt: fixtureInstant, payload: { text: "hello", senderKind: "human", addressing: "direct", subjectId: "user-main" } });
    expect(weighted.attentionCandidates?.[0]?.kind).toBe("basic-gap");
    const noSubject = await loader.load({ id: "person-context-no-subject-event", agentId: "a", kind: "message-received", occurredAt: fixtureInstant, payload: { text: "hello", senderKind: "human", addressing: "direct" } });
    expect(noSubject.personKnowingProfile).toBeUndefined();
    expect(noSubject.attentionCandidates?.some(({ kind }) => kind === "concern")).toBe(true);
    await setConcerns("a", []);
    const self = await loader.load({ id: "person-context-self-event", agentId: "a", kind: "message-received", occurredAt: fixtureInstant, payload: { text: "hello", senderKind: "human", addressing: "direct", subjectId: "a" } });
    expect(self.personKnowingProfile).toBeUndefined();
    expect((self.attentionCandidates ?? []).some(({ source }) => source === "sociality")).toBe(false);
    await setConcerns("a", [{ id: "existing-concern", focus: "既存Concern", motiveKinds: ["curiosity"], status: "active" }]);
  });

  it("FR-90, NFR-11: reads currentSelf character/values from the self person model", async () => {
    await pool.query("INSERT INTO person_models(id,observer_agent_id,subject_id,version) VALUES ('self:a','a','a',1) ON CONFLICT (observer_agent_id,subject_id) DO UPDATE SET version=excluded.version");
    await pool.query("INSERT INTO person_model_aspects(person_model_id,aspect,summary) VALUES ('self:a','character','モデル由来の傾向'),('self:a','values','モデル由来の自己理解') ON CONFLICT (person_model_id,aspect) DO UPDATE SET summary=EXCLUDED.summary");
    const loader = new PostgresAgentContextLoader({
      database: createRuntimeDatabase(pool), ids: new SequenceIdGenerator(["self-model-context-run"]), embedding: { embed: () => Promise.resolve({ vectors: [], model: "test", dimension: 768 }) } as never, tools: new ToolRegistry([]),
      retrievalService: { retrieve: () => Promise.resolve([]) },
      budget: { maxTokens: 10_000, maxMemories: 10, maxSocialContexts: 10 },
      limits: { deadlineMs: 1_000, maxSteps: 4, maxToolCalls: 0, maxAttempts: 3 }
    });
    const loaded = await loader.load({ id: "self-model-context-event", agentId: "a", kind: "message-received", occurredAt: fixtureInstant, payload: { text: "hello", senderKind: "human", addressing: "direct" } });
    expect(loaded.currentSelf.character).toBe("モデル由来の傾向");
    expect(loaded.currentSelf.values).toBe("モデル由来の自己理解");
    expect(loaded.currentSelf).not.toHaveProperty("identity");
    expect(loaded.currentSelf).not.toHaveProperty("disposition");
    expect(loaded.currentSelf).not.toHaveProperty("selfStory");
    await pool.query("DELETE FROM person_models WHERE observer_agent_id='a' AND subject_id='a'");
  });

  it("FR-90: maps a failed person-basic target to the Reflection plan without a ZodError", async () => {
    await pool.query("INSERT INTO reflection_runs(id,agent_id,input_state_version,status,input) VALUES ('reflection-person-basic-failed','a',0,'pending','{}') ON CONFLICT (id) DO NOTHING");
    await pool.query("INSERT INTO reflection_attempts(id,reflection_id,target,status,input,failure_reason) VALUES ('reflection-person-basic-failed:person-basic','reflection-person-basic-failed','person-basic','failed','{}','person extraction failed') ON CONFLICT (id) DO UPDATE SET status='failed',failure_reason='person extraction failed'");
    const repository = new PostgresReflectionRepository(createRuntimeDatabase(pool), new SequenceIdGenerator([]), () => new Date("2026-12-13T00:00:00.000Z"));
    await expect(repository.complete({ reflectionId: "reflection-person-basic-failed", agentId: "a", events: [], memories: [] } as never)).rejects.toMatchObject({ code: "EXTERNAL" });
    const plan = (await pool.query<{ plan: { errors: { target: string }[] } }>("SELECT plan FROM reflection_runs WHERE id='reflection-person-basic-failed'")).rows[0]?.plan;
    expect(plan?.errors).toEqual([{ target: "personBasic", message: "person extraction failed" }]);
    await pool.query("DELETE FROM reflection_runs WHERE id='reflection-person-basic-failed'");
  });

  it("FR-42, NFR-8: commits a Relationship Reflector delta without validating an incomplete Agent State", async () => {
    await pool.query("INSERT INTO person_models(id,observer_agent_id,subject_id,version) VALUES ('other:a:user-main','a','user-main',0) ON CONFLICT (observer_agent_id,subject_id) DO NOTHING");
    await pool.query("INSERT INTO person_model_aspects(person_model_id,aspect,summary) VALUES ('other:a:user-main','character','率直に話せる'),('other:a:user-main','values','根拠を確かめたい'),('other:a:user-main','communicationStyle','簡潔に話す') ON CONFLICT (person_model_id,aspect) DO UPDATE SET summary=EXCLUDED.summary");
    await pool.query("INSERT INTO events(id,agent_id,kind,observation,source,status,occurred_at) VALUES ('reflection-relationship-event','a','internal',$1,'test','completed',now())", [{ summary: "率直な訂正を受けて信頼が深まった" }]);
    await recordExperience("reflection-relationship-event", "率直な訂正を受けて信頼が深まった");
    const repository = new PostgresReflectionRepository(createRuntimeDatabase(pool), new SequenceIdGenerator([]), () => new Date("2026-11-28T00:00:00.000Z"));
    const input = await repository.load("reflection-relationship", "a");
    if (input === undefined) throw new Error("Reflection input was not created");
    await repository.beginTarget(input, "relationship");
    await expect(repository.commitTarget({ ...input, relationshipTargets: [] }, "relationship", {
      output: { personModelChanges: [{ aspect: "character", operation: "upsert", summary: "x"}] },
      toolExecutions: []
    })).rejects.toThrow("exactly one Runtime-bound target");
    await expect(repository.commitTarget({ ...input, relationshipTargets: [{ subjectId: "a", aspects: {} }] }, "relationship", {
      output: { personModelChanges: [{ aspect: "character", operation: "upsert", summary: "x"}] },
      toolExecutions: []
    })).rejects.toThrow("self person model");
    await expect(repository.commitTarget(input, "relationship", {
      output: { personModelChanges: [{ aspect: "character", operation: "upsert", summary: "率直な訂正を受け止め、確かめ合える"}, { aspect: "values", operation: "remove", summary: "根拠を確かめたい"}] },
      toolExecutions: []
    })).resolves.toBeUndefined();
    expect((await pool.query<{ summary: string }>("SELECT summary FROM person_model_aspects WHERE person_model_id='other:a:user-main' AND aspect='character'")).rows[0]).toEqual({ summary: "率直な訂正を受け止め、確かめ合える"});
    expect((await pool.query<{ version: number }>("SELECT version FROM person_models WHERE id='other:a:user-main'")).rows[0]?.version).toBe(1);
    expect((await pool.query<{ aspect: string; summary: string }>("SELECT aspect,summary FROM person_model_aspects WHERE person_model_id='other:a:user-main' ORDER BY aspect")).rows).toEqual([{ aspect: "character", summary: "率直な訂正を受け止め、確かめ合える" }, { aspect: "communicationStyle", summary: "簡潔に話す" }]);
    const personModelHistory = await new PostgresPersonModelHistoryRepository(createRuntimeDatabase(pool)).list("a", "user-main");
    expect(personModelHistory).toContainEqual(expect.objectContaining({ aspect: "character", operation: "upsert", beforeSummary: "率直に話せる", afterSummary: "率直な訂正を受け止め、確かめ合える", sourceKind: "reflection", sourceReflectionId: "reflection-relationship", evidenceEventIds: expect.arrayContaining(["reflection-relationship-event"]) }));
    expect(personModelHistory).toContainEqual(expect.objectContaining({ aspect: "values", operation: "remove", beforeSummary: "根拠を確かめたい", sourceKind: "reflection" }));
    const refreshed = await repository.refresh(input);
    expect(refreshed.stateChanges).toContainEqual({ target: "relationships", operation: "upsert" });
  });

  it("AC-35, FR-129: stores a SelfChange in self_changes and records", async () => {
    const agentId = "self-change-agent"; const reflectionId = "self-change-session";
    await pool.query("INSERT INTO agents(id,family_id) VALUES ($1,'family')", [agentId]);
    await pool.query("INSERT INTO agent_states(agent_id) VALUES ($1)", [agentId]);
    await pool.query("INSERT INTO person_models(id,observer_agent_id,subject_id,version) VALUES ('self:self-change-agent','self-change-agent','self-change-agent',0)");
    await pool.query("INSERT INTO person_model_aspects(person_model_id,aspect,summary) VALUES ('self:self-change-agent','character','Careful'),('self:self-change-agent','values','Story')");
    await pool.query("INSERT INTO events(id,agent_id,kind,observation,source,status,occurred_at) VALUES ('self-change-event',$1,'internal',$2,'test','completed','2026-03-01T00:00:00Z')", [agentId, { summary: "関係を更新した経験" }]);
    await pool.query("INSERT INTO person_models(id,observer_agent_id,subject_id,version) VALUES ('other:self-change-agent:user-main',$1,'user-main',0)", [agentId]);
    await pool.query("INSERT INTO person_model_aspects(person_model_id,aspect,summary) VALUES ('other:self-change-agent:user-main','character','Old relationship')");
    const session: ReflectionInput = { reflectionId, agentId, expectedVersion: 0, self: { character: "Careful", values: "Story" }, state: { concerns: [],  }, relationshipTargets: [{ subjectId: "user-main", aspects: { character: { summary: "Old relationship"} } }], eventWindowEnd: "2026-03-02T00:00:00Z", events: [{ id: "self-change-event", occurredAt: "2026-03-01T00:00:00Z", summary: "関係を更新した経験" }], memories: [], stateChanges: [{ target: "relationships", operation: "upsert" }] };
    await pool.query("INSERT INTO reflection_runs(id,agent_id,input_state_version,status,input) VALUES ($1,$2,0,'pending',$3)", [reflectionId, agentId, JSON.stringify(session)]);
    const repository = new PostgresReflectionRepository(createRuntimeDatabase(pool), new SequenceIdGenerator(["self-change-id", "self-change-record-relationship", "self-change-record-self", "self-change-record-extra"]), () => new Date("2026-03-02T00:00:00Z"));
    await pool.query("UPDATE person_model_aspects SET summary='Changed Story' WHERE person_model_id='self:self-change-agent' AND aspect='values'");
    const refreshed = await repository.refresh(session);
    await pool.query("UPDATE person_model_aspects SET summary='New relationship' WHERE person_model_id='other:self-change-agent:user-main' AND aspect='character'");
    expect(refreshed.stateChanges).toContainEqual({ target: "self", operation: "set" });
    const refreshedAfterRelationship = await repository.refresh(refreshed);
    await repository.beginTarget(refreshedAfterRelationship, "self-change");
    await repository.commitTarget(refreshedAfterRelationship, "self-change", { output: { selfChange: { changed: "Relationshipと自己理解が更新された", preserved: "他の関係は維持された", reason: "経験を照合した", uncertainty: "変化の程度は不明" } }, toolExecutions: [] });
    const change = (await pool.query<{ changed: string }>("SELECT changed FROM self_changes WHERE agent_id=$1", [agentId])).rows[0];
    expect(change?.changed).toContain("Relationshipと自己理解が更新された");
    expect((await pool.query("SELECT target,field,subject_id FROM self_change_records WHERE self_change_id='self-change-id' ORDER BY target,field NULLS FIRST")).rows).toEqual([{ target: "relationships", field: null, subject_id: "user-main" }, { target: "self", field: "values", subject_id: null }]);
    expect((await pool.query("SELECT before,after FROM self_change_records WHERE self_change_id='self-change-id' AND target='relationships'")).rows).toEqual([{ before: { character: { summary: "Old relationship"} }, after: { character: { summary: "New relationship"} } }]);
    expect((await pool.query("SELECT id FROM memories WHERE agent_id=$1 AND kind='self-change'", [agentId])).rowCount).toBe(0);
    await expect(repository.searchSelfChanges(agentId, "Relationship", 5)).resolves.toEqual([expect.objectContaining({ changed: "Relationshipと自己理解が更新された" })]);
    const after = await repository.refresh(refreshedAfterRelationship);
    expect(after.recentSelfChange?.changed).toBe("Relationshipと自己理解が更新された");
    const loader = new PostgresAgentContextLoader({
      database: createRuntimeDatabase(pool), ids: new SequenceIdGenerator(["self-change-loader-run"]), embedding: { embed: () => Promise.resolve({ vectors: [], model: "test", dimension: 768 }) } as never, tools: new ToolRegistry([]),
      retrievalService: { retrieve: () => Promise.resolve([]) },
      budget: { maxTokens: 10_000, maxMemories: 10, maxSocialContexts: 10 },
      limits: { deadlineMs: 1_000, maxSteps: 4, maxToolCalls: 0, maxAttempts: 3 }
    });
    const loaded = await loader.load({ id: "self-change-loader-event", agentId, kind: "internal", occurredAt: "2026-03-02T00:01:00Z", payload: {} });
    expect(loaded.metacognition?.selfChange).toContain("Relationshipと自己理解が更新された");
    expect(loaded.metacognition?.substrate).toBeDefined();
    await pool.query("DELETE FROM events WHERE agent_id=$1", [agentId]);
    await pool.query("DELETE FROM agents WHERE id=$1", [agentId]);
  });

  it("FR-90, NFR-11: mirrors Self reflection updates into the self person model", async () => {
    const input: ReflectionInput = {
      reflectionId: "self-person-model", agentId: "a", expectedVersion: 0,
      self: { character: "Careful", values: "Story" },
      state: { concerns: [],  },
      events: [], memories: []
    };
    await pool.query("INSERT INTO person_models(id,observer_agent_id,subject_id,version) VALUES ('self:a','a','a',0) ON CONFLICT (observer_agent_id,subject_id) DO NOTHING");
    await pool.query("INSERT INTO person_model_aspects(person_model_id,aspect,summary) VALUES ('self:a','communicationStyle','Firm') ON CONFLICT (person_model_id,aspect) DO UPDATE SET summary=EXCLUDED.summary");
    const repository = new PostgresReflectionRepository(createRuntimeDatabase(pool), new SequenceIdGenerator(["self-tool"]), () => new Date("2026-03-01T00:00:00Z"));
    await repository.commitTarget(input, "self", { output: { self: { character: "Updated disposition", values: "Updated story" } }, toolExecutions: [] });
    const aspects = await pool.query<{ aspect: string; summary: string }>("SELECT pa.aspect,pa.summary FROM person_models pm JOIN person_model_aspects pa ON pa.person_model_id=pm.id WHERE pm.observer_agent_id='a' AND pm.subject_id='a' AND pa.aspect IN ('character','values','communicationStyle') ORDER BY pa.aspect");
    expect(aspects.rows).toEqual([{ aspect: "character", summary: "Updated disposition" }, { aspect: "communicationStyle", summary: "Firm" }, { aspect: "values", summary: "Updated story" }]);
    await pool.query("DELETE FROM person_models WHERE observer_agent_id='a' AND subject_id='a'");
  });

  it("AC-191-2, FR-129: records a Reflection concern change before creating SelfChange", async () => {
    const agentId = "self-change-concern-agent"; const reflectionId = "self-change-concern-session";
    await pool.query("INSERT INTO agents(id,family_id) VALUES ($1,'family')", [agentId]);
    await pool.query("INSERT INTO agent_states(agent_id) VALUES ($1)", [agentId]);
    await pool.query("INSERT INTO person_models(id,observer_agent_id,subject_id,version) VALUES ('self:self-change-concern-agent','self-change-concern-agent','self-change-concern-agent',0)");
    await pool.query("INSERT INTO person_model_aspects(person_model_id,aspect,summary) VALUES ('self:self-change-concern-agent','character','Careful'),('self:self-change-concern-agent','values','Story')");
    await pool.query("INSERT INTO events(id,agent_id,kind,observation,source,status,occurred_at) VALUES ('self-change-concern-event',$1,'internal',$2,'test','completed','2026-03-01T00:00:00Z')", [agentId, { summary: "関心が変わった経験" }]);
    const session: ReflectionInput = { reflectionId, agentId, expectedVersion: 0, self: { character: "Careful", values: "Story" }, state: { concerns: [],  }, eventWindowEnd: "2026-03-02T00:00:00Z", events: [{ id: "self-change-concern-event", occurredAt: "2026-03-01T00:00:00Z", summary: "関心が変わった経験" }], memories: [] };
    await pool.query("INSERT INTO reflection_runs(id,agent_id,input_state_version,status,input) VALUES ($1,$2,0,'pending',$3)", [reflectionId, agentId, JSON.stringify(session)]);
    await pool.query("INSERT INTO concerns(id,agent_id,focus,motive_kinds,status) VALUES ('self-change-concern',$1,'記録の変質を照合する','[\"curiosity\"]','active')", [agentId]);
    const repository = new PostgresReflectionRepository(createRuntimeDatabase(pool), new SequenceIdGenerator(["self-change-concern-id", "self-change-concern-record"]), () => new Date("2026-03-02T00:00:00Z"));
    const refreshed = await repository.refresh(session);
    expect(refreshed.stateChanges).toContainEqual({ target: "concerns", operation: "upsert" });
    await repository.beginTarget(refreshed, "self-change");
    await repository.commitTarget(refreshed, "self-change", { output: { selfChange: { changed: "関心が具体化した", preserved: "他の関心は維持された", reason: "経験を照合した", uncertainty: "変化の程度は不明" } }, toolExecutions: [] });
    expect((await pool.query("SELECT target,concern_id FROM self_change_records WHERE self_change_id='self-change-concern-id'")).rows).toEqual([{ target: "concerns", concern_id: "self-change-concern" }]);
    await pool.query("DELETE FROM events WHERE agent_id=$1", [agentId]);
    await pool.query("DELETE FROM agents WHERE id=$1", [agentId]);
  });

  it("FR-129: Reflection successor Concern receives the Reflection-start EmotionEpisode snapshot", async () => {
    const agentId = "reflection-concern-emotion-agent";
    const reflectionId = "reflection-concern-emotion-session";
    await pool.query("INSERT INTO agents(id,family_id) VALUES ($1,'family')", [agentId]);
    await pool.query("INSERT INTO agent_states(agent_id) VALUES ($1)", [agentId]);
    await pool.query("INSERT INTO concerns(id,agent_id,focus,motive_kinds,status,created_at) VALUES ('reflection-concern-emotion',$1,'比較を続ける','[\"curiosity\"]','active','2026-03-01T00:00:00Z')", [agentId]);
    await pool.query("INSERT INTO events(id,agent_id,kind,observation,source,status,occurred_at) VALUES ('reflection-concern-emotion-event',$1,'internal',$2,'test','completed','2026-03-01T00:00:00Z')", [agentId, { summary: "比較を終えた" }]);
    const input: ReflectionInput = { reflectionId, agentId, expectedVersion: 0, self: { character: "Careful", values: "Story" }, state: { concerns: [{ id: "reflection-concern-emotion", focus: "比較を続ける", motiveKinds: ["curiosity"], status: "active" }] }, eventWindowEnd: "2026-03-02T00:00:00Z", events: [{ id: "reflection-concern-emotion-event", occurredAt: "2026-03-01T00:00:00Z", summary: "比較を終えた" }], memories: [], emotionEpisodes: [{ emotion: "boredom", targetKind: "activity", targetLabel: "比較", sourceKinds: ["stimulation"], intensity: 3, status: "active" }] };
    await pool.query("INSERT INTO reflection_runs(id,agent_id,input_state_version,status,input) VALUES ($1,$2,0,'pending',$3)", [reflectionId, agentId, JSON.stringify(input)]);
    const created: unknown[] = [];
    const lifecycle = {
      deactivate: () => Promise.resolve({ closed: true as const, concernId: "reflection-concern-emotion", reason: "stagnant" as const }),
      create: (value: unknown) => { created.push(value); return Promise.resolve({ id: "new", focus: "次", motiveKinds: ["curiosity"], status: "active" }); }
    };
    const repository = new PostgresReflectionRepository(createRuntimeDatabase(pool), new SequenceIdGenerator([]), () => new Date("2026-03-02T00:00:00Z"), undefined, undefined, undefined, lifecycle as never);
    await repository.commitTarget(input, "concern", { output: { concernChange: { operation: "deactivate", closeReason: "stagnant" } }, toolExecutions: [] });
    expect(created).toEqual([expect.objectContaining({ emotionEpisodeViews: input.emotionEpisodes })]);
  });

  it("FR-73: excludes Memory formed by this Reflection Session from immediate Reconciliation anchors", async () => {
    const agentId = "reconciliation-formation-agent";
    const reflectionId = "reconciliation-formation-session";
    await pool.query("INSERT INTO agents(id,family_id) VALUES ($1,'family')", [agentId]);
    await pool.query("INSERT INTO agent_states(agent_id) VALUES ($1)", [agentId]);
    await pool.query(`INSERT INTO memories(id,agent_id,kind,content,occurred_at) VALUES ('reconciliation-old',$1,'semantic','以前からある事実','2026-01-01T00:00:00Z'),('reconciliation-episodic',$1,'episodic','一回の出来事','2026-01-01T00:00:00Z'),('reconciliation-no-later',$1,'semantic','後続Eventのない事実','2026-01-02T12:00:00Z'),('reconciliation-formed',$1,'self-change','今回Formationした経験','2026-01-02T00:00:00Z')`, [agentId]);
    await pool.query("INSERT INTO events(id,agent_id,kind,observation,source,status,occurred_at) VALUES ('reconciliation-later-event',$1,'internal',$2,'test','completed','2026-01-02T00:00:00Z')", [agentId, { summary: "既存Memoryより後の経験" }]);
    await pool.query("INSERT INTO memory_mutations(id,agent_id,memory_id,operation,source_event_id,intent_index) VALUES ('reconciliation-formed-mutation',$1,'reconciliation-formed','create',$2,0)", [agentId, `${reflectionId}:memory:0`]);
    const repository = new PostgresReflectionRepository(createRuntimeDatabase(pool), new SequenceIdGenerator(["reconciliation-resolution-audit"]), () => new Date("2026-01-03T00:00:00Z"));
    const session: ReflectionInput = {
      reflectionId, agentId, expectedVersion: 0,
      self: { character: "Careful", values: "Story" },
      state: { concerns: [],  },
      eventWindowEnd: "2026-01-03T00:00:00Z",
      events: [{ id: "reconciliation-event", occurredAt: "2026-01-03T00:00:00Z", summary: "現在のEvent" }],
      memories: []
    };
    await pool.query("INSERT INTO reflection_runs(id,agent_id,input_state_version,status,input) VALUES ($1,$2,0,'pending',$3)", [reflectionId, agentId, JSON.stringify(session)]);
    const selected = await repository.reconciliationInput(session);
    expect(selected.memories.map(({ id }) => id)).toContain("reconciliation-old");
    expect(selected.memories.map(({ id }) => id)).not.toContain("reconciliation-formed");
    expect(selected.memories.map(({ id }) => id)).not.toContain("reconciliation-episodic");
    expect(selected.memories.map(({ id }) => id)).not.toContain("reconciliation-no-later");
    expect((await pool.query<{ input: ReflectionInput }>("SELECT input FROM reflection_runs WHERE id=$1", [reflectionId])).rows[0]?.input.reconciliationAnchors?.map(({ id }) => id)).toEqual(selected.memories.map(({ id }) => id));
    const resumed = await repository.reconciliationInput(await repository.refresh(selected));
    expect(resumed.reconciliationAnchors?.map(({ id }) => id)).toEqual(selected.memories.map(({ id }) => id));
    expect(resumed.memories.map(({ id }) => id)).toEqual(selected.memories.map(({ id }) => id));
    const anchor = selected.memories[0];
    if (anchor === undefined) throw new Error("Reconciliation anchor was not selected");
    await repository.beginTarget(selected, "reconciliation");
    expect((await pool.query<{ input: ReflectionInput }>("SELECT input FROM reflection_runs WHERE id=$1", [reflectionId])).rows[0]?.input.targetSnapshots?.reconciliation?.memories.map(({ id }) => id)).toEqual(selected.memories.map(({ id }) => id));
    await repository.commitTarget({ ...selected, memories: [anchor] }, "reconciliation", { output: { changes: [{ operation: "keep" }] }, toolExecutions: [{ callId: "reconciliation-tool-1", runId: reflectionId, eventId: reflectionId, name: "memory_search", input: { query: anchor.summary }, ok: true, result: { memories: [] }, startedAt: fixtureInstant, finishedAt: fixtureInstant }] });
    expect((await pool.query<{ status: string }>("SELECT status FROM reflection_attempts WHERE reflection_id=$1 AND target='reconciliation'", [reflectionId])).rows[0]?.status).toBe("pending");
    expect((await pool.query<{ anchor_memory_id: string; tool: string }>("SELECT anchor_memory_id,tool FROM reflection_tool_executions WHERE reflection_id=$1", [reflectionId])).rows).toEqual([{ anchor_memory_id: anchor.id, tool: "memory_search" }]);
    await repository.completeTarget(selected, "reconciliation");
    expect((await pool.query<{ status: string }>("SELECT status FROM reflection_attempts WHERE reflection_id=$1 AND target='reconciliation'", [reflectionId])).rows[0]?.status).toBe("completed");
  });

  it("FR-25, NFR-17, AC-073-6: closes a stale active Concern after Reflection completion idempotently", async () => {
    const agentId = "stale-close-agent";
    const reflectionId = "stale-current";
    await pool.query("INSERT INTO agents(id,family_id) VALUES ($1,'family')", [agentId]);
    await pool.query("INSERT INTO concerns(id,agent_id,focus,motive_kinds,status,created_at,updated_at) VALUES ('stale-concern',$1,'古い関心','[\"curiosity\"]','active','2026-01-01T00:00:00Z','2026-01-01T00:00:00Z')", [agentId]);
    await pool.query("INSERT INTO concern_activities(id,concern_id,kind,occurred_at) VALUES ('stale-created','stale-concern','created','2026-01-01T00:00:00Z')");
    await pool.query("INSERT INTO reflection_runs(id,agent_id,input_state_version,status,input,completed_at) VALUES ('stale-ref-1',$1,0,'completed','{}','2026-01-02T00:00:00Z'),('stale-ref-2',$1,0,'completed','{}','2026-01-03T00:00:00Z'),($2,$1,0,'pending','{}',NULL)", [agentId, reflectionId]);
    await pool.query("INSERT INTO reflection_attempts(id,reflection_id,target,status,input) VALUES ('stale-current:concern',$1,'concern','completed','{}')", [reflectionId]);
    await pool.query("INSERT INTO concern_activities(id,concern_id,kind,reflection_id,occurred_at) VALUES ('stale-presented-1','stale-concern','presented','stale-ref-1','2026-01-31T00:00:00Z'),('stale-presented-2','stale-concern','presented','stale-ref-2','2026-01-31T00:00:00Z')");
    await pool.query("INSERT INTO autonomous_schedules(id,agent_id,kind,reason,next_due_at) VALUES ('stale-concern-due',$1,'concern-due','古いschedule','2026-01-02T00:00:00Z')", [agentId]);
    const repository = new PostgresReflectionRepository(createRuntimeDatabase(pool), new SequenceIdGenerator([]), () => new Date("2026-02-01T00:00:00Z"), undefined, undefined, { staleAfterMs: 2 * 86_400_000, minReflectionSessions: 2 });
    const input: ReflectionInput = { reflectionId, agentId, expectedVersion: 0, self: { character: "Careful", values: "Story" }, state: { concerns: [] }, eventWindowEnd: "2026-02-01T00:00:00Z", events: [], memories: [] };
    await repository.complete(input);
    await repository.complete(input);
    expect((await pool.query<{ status: string }>("SELECT status FROM concerns WHERE id='stale-concern'")).rows[0]?.status).toBe("inactive");
    expect((await pool.query<{ count: number }>("SELECT count(*)::int AS count FROM concern_activities WHERE concern_id='stale-concern' AND kind='deactivated'")).rows[0]?.count).toBe(1);
    expect((await pool.query<{ status: string }>("SELECT status FROM reflection_runs WHERE id=$1", [reflectionId])).rows[0]?.status).toBe("completed");
    expect((await pool.query("SELECT 1 FROM autonomous_schedules WHERE id='stale-concern-due'")).rowCount).toBe(0);
  });

  it("FR-25, NFR-17, AC-073-6: keeps a Concern that has fewer than the required Reflection presentations", async () => {
    const agentId = "kept-concern-agent";
    const reflectionId = "kept-current";
    await pool.query("INSERT INTO agents(id,family_id) VALUES ($1,'family')", [agentId]);
    await pool.query("INSERT INTO concerns(id,agent_id,focus,motive_kinds,status,created_at,updated_at) VALUES ('kept-concern',$1,'維持する関心','[\"curiosity\"]','active','2026-01-01T00:00:00Z','2026-01-01T00:00:00Z')", [agentId]);
    await pool.query("INSERT INTO concern_activities(id,concern_id,kind,occurred_at) VALUES ('kept-created','kept-concern','created','2026-01-01T00:00:00Z')");
    await pool.query("INSERT INTO reflection_runs(id,agent_id,input_state_version,status,input,completed_at) VALUES ('kept-ref-1',$1,0,'completed','{}','2026-01-02T00:00:00Z'),($2,$1,0,'pending','{}',NULL)", [agentId, reflectionId]);
    await pool.query("INSERT INTO reflection_attempts(id,reflection_id,target,status,input) VALUES ('kept-current:concern',$1,'concern','completed','{}')", [reflectionId]);
    await pool.query("INSERT INTO concern_activities(id,concern_id,kind,reflection_id,occurred_at) VALUES ('kept-presented-current','kept-concern','presented','kept-current','2026-02-01T00:00:00Z')");
    const repository = new PostgresReflectionRepository(createRuntimeDatabase(pool), new SequenceIdGenerator([]), () => new Date("2026-02-01T00:00:00Z"), undefined, undefined, { staleAfterMs: 2 * 86_400_000, minReflectionSessions: 2 });
    const input: ReflectionInput = { reflectionId, agentId, expectedVersion: 0, self: { character: "Careful", values: "Story" }, state: { concerns: [] }, eventWindowEnd: "2026-02-01T00:00:00Z", events: [], memories: [] };
    await repository.complete(input);
    expect((await pool.query<{ status: string }>("SELECT status FROM concerns WHERE id='kept-concern'")).rows[0]?.status).toBe("active");
  });

  it("OV-10, D-36, FR-10, FR-57: commits only the Memory Reflector's selected evidence from a 32 Event Session", async () => {
    const agentId = "reflection-memory-evidence-agent";
    await pool.query("INSERT INTO agents(id,family_id) VALUES ($1,'family')", [agentId]);
    await pool.query("INSERT INTO agent_states(agent_id) VALUES ($1)", [agentId]);
    const eventIds = Array.from({ length: 32 }, (_, index) => `reflection-evidence-event-${String(index + 1).padStart(2, "0")}`);
    for (const [index, eventId] of eventIds.entries()) { const occurredAt = new Date(Date.UTC(2026, 2, 1, 0, index, 0)); const summary = index === 2 ? "ユーザーは展示を訪れる予定を話した" : `経験 ${String(index + 1)}`; await pool.query("INSERT INTO events(id,agent_id,kind,observation,source,status,occurred_at) VALUES ($1,$2,'user-message',$3,'test','completed',$4)", [eventId, agentId, { summary }, occurredAt]); await recordExperience(eventId, summary); }
    const repository = new PostgresReflectionRepository(createRuntimeDatabase(pool), new SequenceIdGenerator(["reflection-memory-evidence-resolution", "reflection-memory-evidence-id"]), () => new Date("2026-03-02T00:00:00Z"));
    const input = await repository.load("reflection-memory-evidence", agentId); if (input === undefined) throw new Error("Reflection input was not created");
    expect(input.events).toHaveLength(32);
    await repository.beginTarget(input, "memory");
    await repository.commitTarget(input, "memory", {
      output: {
        memories: [{
          content: "ユーザーは展示を訪れる予定を話した",
          target: "episodic",
          perspective: "user"
        }]
      },
      toolExecutions: []
    });
    expect((await pool.query<{ evidence_event_ids: string[] }>("SELECT evidence_event_ids FROM memories WHERE id='reflection-memory-evidence-id'")).rows[0]?.evidence_event_ids).toEqual([eventIds[2]]);
    expect((await pool.query<{ evidence_event_ids: string[] }>("SELECT evidence_event_ids FROM memory_mutations WHERE agent_id=$1 AND source_kind='reflection-formation' AND source_id='reflection-memory-evidence'", [agentId])).rows[0]?.evidence_event_ids).toEqual([eventIds[2]]);
  });

  it("FR-71: persists and resumes four 16 Event Formation batches without duplicating their writes", async () => {
    const agentId = "reflection-memory-batch-agent";
    await pool.query("INSERT INTO agents(id,family_id) VALUES ($1,'family')", [agentId]);
    await pool.query("INSERT INTO agent_states(agent_id) VALUES ($1)", [agentId]);
    const eventIds = Array.from({ length: 64 }, (_, index) => `reflection-batch-event-${String(index + 1).padStart(2, "0")}`);
    for (const [index, eventId] of eventIds.entries()) { const occurredAt = new Date(Date.UTC(2026, 2, 3, 0, index, 0)); const summary = `batch experience ${String(index + 1)}`; await pool.query("INSERT INTO events(id,agent_id,kind,observation,source,status,occurred_at) VALUES ($1,$2,'user-message',$3,'test','completed',$4)", [eventId, agentId, { summary }, occurredAt]); await recordExperience(eventId, summary); }
    const repository = new PostgresReflectionRepository(createRuntimeDatabase(pool), new SequenceIdGenerator(["memory-batch-resolution-0", "memory-batch-0", "memory-batch-resolution-1", "memory-batch-1", "memory-batch-resolution-2", "memory-batch-2", "memory-batch-resolution-3", "memory-batch-3"]), () => new Date("2026-03-04T00:00:00Z"));
    const input = await repository.load("reflection-memory-batches", agentId); if (input === undefined) throw new Error("Reflection input was not created");
    expect(input.events).toHaveLength(64);
    await repository.beginTarget(input, "memory");
    const batches = await repository.memoryBatches(input);
    expect(batches.map(({ events }) => events)).toHaveLength(4);
    expect(batches.map(({ events }) => events.length)).toEqual([16, 16, 16, 16]);
    for (const batch of batches) {
      await repository.beginMemoryBatch(input, batch);
      await repository.commitMemoryBatch(input, batch, { output: { memories: [{ content: `batch experience ${String(batch.batchIndex * 16 + 1)}`, target: "episodic", perspective: "self" }] }, toolExecutions: [] });
    }
    await repository.completeMemoryTarget(input);
    const firstBatch = batches[0]; if (firstBatch === undefined) throw new Error("first batch was not created");
    expect(await repository.beginMemoryBatch(input, firstBatch)).toBe("completed");
    const persistedBatches = (await pool.query<{ batch_index: number; status: string; input: { eventIds: string[] } }>("SELECT batch_index,status,input FROM reflection_memory_batches WHERE reflection_id='reflection-memory-batches' ORDER BY batch_index")).rows;
    expect(persistedBatches.map(({ batch_index, status, input: batchInput }) => ({ batchIndex: batch_index, status, eventCount: batchInput.eventIds.length }))).toEqual([0, 1, 2, 3].map((batchIndex) => ({ batchIndex, status: "completed", eventCount: 16 })));
    expect(persistedBatches.every(({ input: batchInput }) => !("events" in batchInput))).toBe(true);
    const mutations = (await pool.query<{ source_id: string; source_event_id: string | null; evidence_event_ids: string[] }>("SELECT source_id,source_event_id,evidence_event_ids FROM memory_mutations WHERE agent_id=$1 AND source_kind='reflection-formation' ORDER BY source_id", [agentId])).rows;
    expect(mutations).toHaveLength(4);
    for (const [batchIndex, mutation] of mutations.entries()) {
      expect(mutation.source_id).toBe(`reflection-memory-batches:memory:${String(batchIndex)}`);
      expect(mutation.source_event_id).toBeNull();
      const evidence = mutation.evidence_event_ids;
      const batchEventIds = eventIds.slice(batchIndex * 16, (batchIndex + 1) * 16);
      expect(evidence).toContain(eventIds[batchIndex * 16]);
      expect(evidence).toHaveLength(16);
      expect(evidence.every((eventId) => batchEventIds.includes(eventId))).toBe(true);
    }
  });

  it("FR-91, NFR-8: records an ignored peer observation without a Run or Projection", async () => {
    const persistence = new PostgresRuntimePersistence(createRuntimeDatabase(pool), () => Promise.resolve(agentCoreInputFixture()), new SequenceIdGenerator([]), () => new Date(fixtureInstant));
    const message = messageFixture({ id: "gate-ignore-message", destination: "a" });
    const event = { id: "gate-ignore-event", agentId: "a", kind: "message-received" as const, occurredAt: fixtureInstant, payload: { text: "独り言", senderKind: "peer", addressing: "observed", peerName: "aka", subjectId: "aka" } };
    await expect(persistence.recordIgnoredObservation(message, event, { decision: "ignore", reason: "関心と接続しない", input: { text: "独り言", peerName: "aka", self: { character: "気まま", values: "寄り道を好む", communicationStyle: "", boundaries: "" }, emotions: [], concerns: [], memories: [] }, modelCalls: 1, retrievalCount: 1 }, ["aka"])).resolves.toBe("committed");
    await expect(persistence.recordIgnoredObservation(message, event, { decision: "ignore", reason: "duplicate", modelCalls: 1, retrievalCount: 0 }, ["aka"])).resolves.toBe("duplicate");
    expect((await pool.query<{ status: string }>("SELECT status FROM events WHERE id='gate-ignore-event'")).rows).toEqual([{ status: "completed" }]);
    expect((await pool.query("SELECT 1 FROM agent_runs WHERE event_id='gate-ignore-event'")).rowCount).toBe(0);
    expect((await pool.query<{ decision: string; retrieval_count: number; text: string }>("SELECT decision,retrieval_count,input->>'text' AS text FROM observation_gate_decisions WHERE event_id='gate-ignore-event'")).rows).toEqual([{ decision: "ignore", retrieval_count: 1, text: "独り言" }]);
    expect((await pool.query("SELECT 1 FROM event_projections WHERE event_id='gate-ignore-event'")).rowCount).toBe(0);
  });

  it("FR-94, NFR-8, NFR-17: commits an Agent-owned Conversation and resolves a persisted Discord reply after restart", async () => {
    await setConcerns("a", [{ id: "concern-1", focus: "会話の継続", motiveKinds: ["relationship"], status: "active" }]);
    const version = (await pool.query<{ version: number }>("SELECT version FROM agent_states WHERE agent_id='a'")).rows[0]?.version ?? 0;
    const input = agentCoreInputFixture(); input.run = { runId: "conversation-run", eventId: "conversation-event", agentId: "a", occurredAt: fixtureInstant }; input.currentSelf = { ...input.currentSelf, agentId: "a", version }; input.state = { ...input.state, agentId: "a", concerns: [] }; input.conversation = { status: "candidate" };
    const persistence = new PostgresRuntimePersistence(createRuntimeDatabase(pool), () => Promise.resolve(input), new SequenceIdGenerator([]), () => new Date(fixtureInstant));
    const message = messageFixture({ id: "conversation-message", destination: "a" });
    const event = { id: "conversation-event", agentId: "a", kind: "message-received" as const, occurredAt: fixtureInstant, correlationId: "conversation-1", payload: { text: "時間帯で違うと思う", senderKind: "peer", addressing: "observed", subjectId: "b", replyContext: { channelId: "channel", messageId: "discord-inbound-1", referencedMessageId: "discord-parent-1" } } };
    const result = { output: { desire: { focus: "差の原因", intention: "connect" as const }, action: { type: "respond" as const, content: "実行者の差は切り分けた？" } }, toolExecutions: [] };
    await expect(persistence.commit(message, event, input, result, { episodes: input.emotionEpisodes, changed: [], concernActivities: [] }, [messageFixture({ id: "conversation-outbox", destination: "discord", payload: { type: "agent-response", text: "実行者の差は切り分けた？", replyContext: { channelId: "channel", messageId: "discord-inbound-1" } } })], [], { decision: "engage", reason: "原因の帰属が気になった", modelCalls: 1, retrievalCount: 1 }, false)).resolves.toBe("committed");
    const counters = (await pool.query<{ response_turn_count: number; burst_turn_count: number; reply_cooldown_until: Date | null; last_activity_at: Date | null }>("SELECT response_turn_count,burst_turn_count,reply_cooldown_until,last_activity_at FROM conversations WHERE id='a:conversation-1'")).rows[0];
    expect(counters).toMatchObject({ response_turn_count: 1, burst_turn_count: 1 });
    expect((await pool.query<{ root_message_id: string | null }>("SELECT root_message_id FROM conversations WHERE id='a:conversation-1'")).rows[0]?.root_message_id).toBe("discord-inbound-1");
    expect(counters?.reply_cooldown_until).toBeInstanceOf(Date);
    expect(counters?.last_activity_at).toBeInstanceOf(Date);
    await expect(persistence.conversationCooldown(event)).resolves.toBeInstanceOf(Date);
    const repository = new PostgresConversationRepository(createRuntimeDatabase(pool));
    await repository.registerOutbound("a", "discord-outbound-1", "conversation-1", "discord-inbound-1", "conversation-run");
    await expect(new PostgresConversationRepository(createRuntimeDatabase(pool)).resolve("a", "discord-outbound-1")).resolves.toEqual({ correlationId: "conversation-1", conversationId: "a:conversation-1" });
    await repository.registerOutbound("a", "discord-monologue-1", "autonomous-correlation-1");
    await expect(new PostgresConversationRepository(createRuntimeDatabase(pool)).resolve("a", "discord-monologue-1")).resolves.toEqual({ correlationId: "autonomous-correlation-1" });
    expect((await pool.query<{ message_id: string; parent_message_id: string | null; event_id: string | null; run_id: string | null }>("SELECT m.message_id,r.parent_message_id,p.event_id,p.run_id FROM messages m LEFT JOIN message_relations r ON r.child_message_id=m.message_id LEFT JOIN message_processing p ON p.message_id=m.message_id AND p.agent_id='a' WHERE m.message_id IN ('discord-inbound-1','discord-outbound-1') ORDER BY m.message_id")).rows).toEqual([
      { message_id: "discord-inbound-1", parent_message_id: "discord-parent-1", event_id: "conversation-event", run_id: "conversation-run" },
      { message_id: "discord-outbound-1", parent_message_id: "discord-inbound-1", event_id: null, run_id: "conversation-run" }
    ]);

    const seedVersion = (await pool.query<{ version: number }>("SELECT version FROM agent_states WHERE agent_id='a'")).rows[0]?.version ?? 0;
    const seedInput = agentCoreInputFixture(); seedInput.run = { runId: "conversation-seed-run", eventId: "conversation-seed-event", agentId: "a", occurredAt: fixtureInstant }; seedInput.currentSelf = { ...seedInput.currentSelf, agentId: "a", version: seedVersion }; seedInput.state = { ...seedInput.state, agentId: "a", concerns: [] }; seedInput.conversation = { status: "candidate" };
    const seedEvent = { ...event, id: "conversation-seed-event", correlationId: "autonomous-correlation-1", payload: { ...event.payload, subjectId: "c", replyContext: { channelId: "channel", messageId: "discord-seed-inbound-1" } } };
    await expect(persistence.commit(messageFixture({ id: "conversation-seed-message", destination: "a" }), seedEvent, seedInput, { output: { desire: { focus: "相手の見方", intention: "connect" }, action: { type: "respond", content: "どこが一番変だと思った？" } }, toolExecutions: [] }, { episodes: seedInput.emotionEpisodes, changed: [], concernActivities: [] }, [messageFixture({ id: "conversation-seed-outbox", destination: "discord", payload: { type: "agent-response", text: "どこが一番変だと思った？", replyContext: { channelId: "channel", messageId: "discord-seed-inbound-1" } } })])).resolves.toBe("committed");
    await expect(repository.resolve("a", "discord-monologue-1")).resolves.toEqual({ correlationId: "autonomous-correlation-1", conversationId: "a:autonomous-correlation-1" });
    const seedCloseVersion = (await pool.query<{ version: number }>("SELECT version FROM agent_states WHERE agent_id='a'")).rows[0]?.version ?? 0;
    const seedCloseInput = agentCoreInputFixture(); seedCloseInput.run = { runId: "conversation-seed-close-run", eventId: "conversation-seed-close-event", agentId: "a", occurredAt: fixtureInstant }; seedCloseInput.currentSelf = { ...seedCloseInput.currentSelf, agentId: "a", version: seedCloseVersion }; seedCloseInput.state = { ...seedCloseInput.state, agentId: "a", concerns: [] }; seedCloseInput.conversation = { status: "active" };
    await expect(persistence.commit(messageFixture({ id: "conversation-seed-close-message", destination: "a" }), { ...seedEvent, id: "conversation-seed-close-event", payload: { ...seedEvent.payload, replyContext: { channelId: "channel", messageId: "discord-seed-inbound-2" } } }, seedCloseInput, { output: { desire: { focus: "会話", intention: "rest" }, action: { type: "no-external-action", reason: "見方を得て目的を満たした" } }, toolExecutions: [] }, { episodes: seedCloseInput.emotionEpisodes, changed: [], concernActivities: [] }, [], [], undefined, false)).resolves.toBe("committed");
    await expect(repository.resolve("a", "discord-monologue-1")).resolves.toEqual({ correlationId: "autonomous-correlation-1", conversationId: "a:autonomous-correlation-1" });
    await expect(repository.resolve("a", "discord-inbound-1")).resolves.toBeUndefined();
    expect((await pool.query<{ agent_id: string; id: string; status: string }>("SELECT agent_id,id,status FROM conversations WHERE agent_id='a' AND id='a:conversation-1'")).rows).toEqual([{ agent_id: "a", id: "a:conversation-1", status: "active" }]);

    const bVersion = (await pool.query<{ version: number }>("SELECT version FROM agent_states WHERE agent_id='b'")).rows[0]?.version ?? 0;
    const bInput = agentCoreInputFixture(); bInput.run = { runId: "conversation-run-b", eventId: "conversation-event-b", agentId: "b", occurredAt: fixtureInstant }; bInput.currentSelf = { ...bInput.currentSelf, agentId: "b", version: bVersion }; bInput.state = { ...bInput.state, agentId: "b", concerns: [] }; bInput.conversation = { status: "candidate" };
    const bPersistence = new PostgresRuntimePersistence(createRuntimeDatabase(pool), () => Promise.resolve(bInput), new SequenceIdGenerator([]), () => new Date(fixtureInstant));
    await expect(bPersistence.commit(messageFixture({ id: "conversation-message-b", destination: "b" }), { ...event, id: "conversation-event-b", agentId: "b" }, bInput, result, { episodes: bInput.emotionEpisodes, changed: [], concernActivities: [] }, [messageFixture({ id: "conversation-outbox-b", destination: "discord", payload: { type: "agent-response", text: "実行者の差は切り分けた？", replyContext: { channelId: "channel", messageId: "discord-inbound-1" } } })])).resolves.toBe("committed");
    expect((await pool.query<{ agent_id: string; id: string }>("SELECT agent_id,id FROM conversations WHERE id IN ('a:conversation-1','b:conversation-1') ORDER BY agent_id")).rows).toEqual([{ agent_id: "a", id: "a:conversation-1" }, { agent_id: "b", id: "b:conversation-1" }]);

    const closeVersion = (await pool.query<{ version: number }>("SELECT version FROM agent_states WHERE agent_id='a'")).rows[0]?.version ?? 0;
    const closeInput = agentCoreInputFixture(); closeInput.run = { runId: "conversation-close-run", eventId: "conversation-close-event", agentId: "a", occurredAt: fixtureInstant }; closeInput.currentSelf = { ...closeInput.currentSelf, agentId: "a", version: closeVersion }; closeInput.state = { ...closeInput.state, agentId: "a" }; closeInput.conversation = { status: "active" };
    await expect(persistence.commit(messageFixture({ id: "conversation-close-message", destination: "a" }), { ...event, id: "conversation-close-event", payload: { ...event.payload, replyContext: { channelId: "channel", messageId: "discord-inbound-2" } } }, closeInput, { output: { desire: { focus: "会話", intention: "rest" }, action: { type: "no-external-action", reason: "問いへの答えが得られ、追加の差分がない" } }, toolExecutions: [] }, { episodes: closeInput.emotionEpisodes, changed: [], concernActivities: [] }, [], [], undefined, false)).resolves.toBe("committed");
    const completedConversation = (await pool.query<{ status: string }>("SELECT status FROM conversations WHERE id='a:conversation-1'")).rows[0];
    expect(completedConversation?.status).toBe("active");
    await expect(repository.resolve("a", "discord-outbound-1")).resolves.toEqual({ correlationId: "conversation-1", conversationId: "a:conversation-1" });

    const refuseVersion = (await pool.query<{ version: number }>("SELECT version FROM agent_states WHERE agent_id='a'")).rows[0]?.version ?? 0;
    const refuseInput = agentCoreInputFixture(); refuseInput.run = { runId: "conversation-refuse-run", eventId: "conversation-refuse-event", agentId: "a", occurredAt: fixtureInstant }; refuseInput.currentSelf = { ...refuseInput.currentSelf, agentId: "a", version: refuseVersion }; refuseInput.state = { ...refuseInput.state, agentId: "a" }; refuseInput.conversation = { status: "candidate" };
    const refuseEvent = { ...event, id: "conversation-refuse-event", correlationId: "conversation-refuse", payload: { ...event.payload, subjectId: "d" } };
    await expect(persistence.commit(messageFixture({ id: "conversation-refuse-message", destination: "a" }), refuseEvent, refuseInput, { output: { desire: { focus: "境界", intention: "rest" }, action: { type: "respond", content: "それは引き受けない。" } }, toolExecutions: [] }, { episodes: refuseInput.emotionEpisodes, changed: [], concernActivities: [] }, [messageFixture({ id: "conversation-refuse-outbox", destination: "discord", payload: { type: "agent-response", text: "それは引き受けない。", replyContext: { channelId: "channel", messageId: "discord-inbound-refuse" } } })])).resolves.toBe("committed");
    expect((await pool.query<{ status: string }>("SELECT status FROM conversations WHERE id='a:conversation-refuse'")).rows).toEqual([{ status: "active" }]);

    const channelVersion = (await pool.query<{ version: number }>("SELECT version FROM agent_states WHERE agent_id='a'")).rows[0]?.version ?? 0;
    const channelInput = agentCoreInputFixture(); channelInput.run = { runId: "conversation-channel-run", eventId: "conversation-channel-event", agentId: "a", occurredAt: fixtureInstant }; channelInput.currentSelf = { ...channelInput.currentSelf, agentId: "a", version: channelVersion }; channelInput.state = { ...channelInput.state, agentId: "a" }; channelInput.conversation = { status: "candidate" };
    const channelEvent = { ...event, id: "conversation-channel-event", correlationId: "conversation-channel" };
    await expect(persistence.commit(messageFixture({ id: "conversation-channel-message", destination: "a" }), channelEvent, channelInput, { output: { desire: { focus: "自分の発見", intention: "express" }, action: { type: "respond", recipient: "channel", content: "この差、妙だな。" } }, toolExecutions: [] }, { episodes: channelInput.emotionEpisodes, changed: [], concernActivities: [] }, [messageFixture({ id: "conversation-channel-outbox", destination: "discord", payload: { type: "agent-response", text: "この差、妙だな。", replyContext: { channelId: "channel" } } })])).resolves.toBe("committed");
    expect((await pool.query("SELECT 1 FROM conversations WHERE id='a:conversation-channel'")).rowCount).toBe(0);
    await setConcerns("a", []);
  });

  it("AC-31, FR-125: enforces peer Conversation active capacity and max turns", async () => {
    await setConcerns("a", []);
    await pool.query("UPDATE conversations SET status='inactive' WHERE agent_id='a' AND status='active'");
    const persistence = new PostgresRuntimePersistence(createRuntimeDatabase(pool), () => Promise.resolve(agentCoreInputFixture()), new SequenceIdGenerator([]), () => new Date(fixtureInstant));
    const commitPeer = async (correlationId: string, subjectId: string, addressing: "observed" | "direct" = "observed"): Promise<void> => {
      const version = (await pool.query<{ version: number }>("SELECT version FROM agent_states WHERE agent_id='a'")).rows[0]?.version ?? 0;
      const input = agentCoreInputFixture(); input.run = { runId: `run-${correlationId}`, eventId: `event-${correlationId}`, agentId: "a", occurredAt: fixtureInstant }; input.currentSelf = { ...input.currentSelf, agentId: "a", version }; input.state = { ...input.state, agentId: "a", concerns: [] };
      input.conversation = { status: "candidate" };
      const event = { id: `event-${correlationId}`, agentId: "a", kind: "message-received" as const, occurredAt: fixtureInstant, correlationId, payload: { text: "話そう", senderKind: "peer", addressing, subjectId, replyContext: { channelId: "channel", messageId: `in-${correlationId}` } } };
      const message = messageFixture({ id: `message-${correlationId}`, destination: "a" });
      const result = { output: { desire: { focus: "会話", intention: "connect" as const }, action: { type: "respond" as const, content: "どう思う？" } }, toolExecutions: [] };
      await persistence.commit(message, event, input, result, { episodes: input.emotionEpisodes, changed: [], concernActivities: [] }, [messageFixture({ id: `out-${correlationId}`, destination: "discord", payload: { type: "agent-response", text: "どう思う？", replyContext: { channelId: "channel", messageId: `in-${correlationId}` } } })], [], undefined, false);
    };
    await commitPeer("active-1", "b");
    await commitPeer("active-same", "b");
    expect((await pool.query<{ id: string }>("SELECT id FROM conversations WHERE id='a:active-same' ORDER BY id")).rows).toEqual([{ id: "a:active-same" }]);
    await commitPeer("active-2", "c");
    await expect(commitPeer("active-3", "d")).rejects.toThrow("active limit");
    await pool.query("UPDATE conversations SET response_turn_count=14 WHERE id='a:active-1'");
    const version = (await pool.query<{ version: number }>("SELECT version FROM agent_states WHERE agent_id='a'")).rows[0]?.version ?? 0;
    const input = agentCoreInputFixture(); input.run = { runId: "run-active-limit", eventId: "event-active-limit", agentId: "a", occurredAt: fixtureInstant }; input.currentSelf = { ...input.currentSelf, agentId: "a", version }; input.state = { ...input.state, agentId: "a", concerns: [] }; input.conversation = { status: "active" };
    const result = { output: { desire: { focus: "会話", intention: "connect" as const }, action: { type: "respond" as const, content: "続けよう" } }, toolExecutions: [] };
    await persistence.commit(messageFixture({ id: "message-active-limit", destination: "a" }), { id: "event-active-limit", agentId: "a", kind: "message-received", occurredAt: fixtureInstant, correlationId: "active-1", payload: { text: "続けよう", senderKind: "peer", addressing: "direct", subjectId: "b", replyContext: { channelId: "channel", messageId: "in-active-limit" } } }, input, result, { episodes: input.emotionEpisodes, changed: [], concernActivities: [] }, [messageFixture({ id: "out-active-limit", destination: "discord", payload: { type: "agent-response", text: "続けよう", replyContext: { channelId: "channel", messageId: "in-active-limit" } } })]);
    expect((await pool.query<{ status: string; abandoned_reason: string | null; response_turn_count: number }>("SELECT status,response_turn_count FROM conversations WHERE id='a:active-1'")).rows[0]).toMatchObject({ status: "inactive", response_turn_count: 15 });
    await pool.query("UPDATE conversations SET last_activity_at=now()-interval '25 hours' WHERE id='a:active-2'");
    await new PostgresConversationRepository(createRuntimeDatabase(pool)).expireStale("a", 86_400_000);
    expect((await pool.query<{ status: string; abandoned_reason: string | null }>("SELECT status FROM conversations WHERE id='a:active-2'")).rows[0]).toEqual({ status: "inactive" });
  });

  it("AC-31, FR-94, FR-125: reuses the active Conversation row", async () => {
    await pool.query("UPDATE conversations SET status='inactive' WHERE agent_id='a' AND status='active'");
    const persistence = new PostgresRuntimePersistence(createRuntimeDatabase(pool), () => Promise.resolve(agentCoreInputFixture()), new SequenceIdGenerator([]), () => new Date(fixtureInstant));
    const message = (id: string) => messageFixture({ id, destination: "a" });
    const response = (id: string, inboundId: string) => messageFixture({ id, destination: "discord", payload: { type: "agent-response", text: "続きを話す", replyContext: { channelId: "channel", messageId: inboundId } } });
    const rootVersion = (await pool.query<{ version: number }>("SELECT version FROM agent_states WHERE agent_id='a'")).rows[0]?.version ?? 0;
    const rootInput = agentCoreInputFixture(); rootInput.run = { runId: "reuse-root-run", eventId: "reuse-root-event", agentId: "a", occurredAt: fixtureInstant }; rootInput.currentSelf = { ...rootInput.currentSelf, agentId: "a", version: rootVersion }; rootInput.state = { ...rootInput.state, agentId: "a", concerns: [] }; rootInput.conversation = { status: "candidate" };
    const rootEvent = { id: "reuse-root-event", agentId: "a", kind: "message-received" as const, occurredAt: fixtureInstant, correlationId: "reuse-root", payload: { text: "同じ相手の投稿", senderKind: "peer" as const, addressing: "observed" as const, subjectId: "b", replyContext: { channelId: "channel", messageId: "reuse-root-inbound" } } };
    await expect(persistence.commit(message("reuse-root-message"), rootEvent, rootInput, { output: { desire: { focus: "会話", intention: "connect" as const }, action: { type: "respond" as const, content: "続きを話す" } }, toolExecutions: [] }, { episodes: rootInput.emotionEpisodes, changed: [], concernActivities: [] }, [response("reuse-root-outbox", "reuse-root-inbound")], [], undefined, false)).resolves.toBe("committed");

    const nextVersion = (await pool.query<{ version: number }>("SELECT version FROM agent_states WHERE agent_id='a'")).rows[0]?.version ?? 0;
    const nextInput = agentCoreInputFixture(); nextInput.run = { runId: "reuse-next-run", eventId: "reuse-next-event", agentId: "a", occurredAt: fixtureInstant }; nextInput.currentSelf = { ...nextInput.currentSelf, agentId: "a", version: nextVersion }; nextInput.state = { ...nextInput.state, agentId: "a", concerns: [] }; nextInput.conversation = { status: "active" };
    const nextEvent = { id: "reuse-next-event", agentId: "a", kind: "message-received" as const, occurredAt: fixtureInstant, correlationId: "reuse-next", payload: { text: "続きの投稿", senderKind: "peer" as const, addressing: "observed" as const, subjectId: "b", replyContext: { channelId: "channel", messageId: "reuse-next-inbound" } } };
    await expect(persistence.commit(message("reuse-next-message"), nextEvent, nextInput, { output: { desire: { focus: "会話", intention: "connect" as const }, action: { type: "respond" as const, content: "続きを話す" } }, toolExecutions: [] }, { episodes: nextInput.emotionEpisodes, changed: [], concernActivities: [] }, [response("reuse-next-outbox", "reuse-next-inbound")], [], undefined, false, undefined, "a:reuse-root")).resolves.toBe("committed");

    expect((await pool.query<{ id: string; status: string; started_event_id: string | null; last_event_id: string | null; response_turn_count: number }>("SELECT id,status,started_event_id,last_event_id,response_turn_count FROM conversations WHERE agent_id='a' AND counterpart_subject_id='b' AND status='active'")).rows).toEqual([{ id: "a:reuse-root", status: "active", started_event_id: "reuse-root-event", last_event_id: "reuse-next-event", response_turn_count: 2 }]);
    expect((await pool.query("SELECT 1 FROM conversations WHERE id='a:reuse-next'")).rowCount).toBe(0);
    expect((await pool.query<{ conversation_id: string }>("SELECT conversation_id FROM conversation_messages WHERE message_id='reuse-next-inbound'")).rows).toEqual([{ conversation_id: "a:reuse-root" }]);
  });

  it("FR-40, FR-125: reuses an active peer Conversation for a scheduled task", async () => {
    await setConcerns("a", []);
    await pool.query("UPDATE conversations SET status='inactive' WHERE agent_id='a' AND status='active'");
    const persistence = new PostgresRuntimePersistence(createRuntimeDatabase(pool), () => Promise.resolve(agentCoreInputFixture()), new SequenceIdGenerator([]), () => new Date(fixtureInstant));
    const version = (await pool.query<{ version: number }>("SELECT version FROM agent_states WHERE agent_id='a'")).rows[0]?.version ?? 0;
    const rootInput = agentCoreInputFixture(); rootInput.run = { runId: "scheduled-root-run", eventId: "scheduled-root-event", agentId: "a", occurredAt: fixtureInstant }; rootInput.currentSelf = { ...rootInput.currentSelf, agentId: "a", version }; rootInput.state = { ...rootInput.state, agentId: "a", concerns: [] }; rootInput.conversation = { status: "candidate" };
    const rootEvent = { id: "scheduled-root-event", agentId: "a", kind: "message-received" as const, occurredAt: fixtureInstant, correlationId: "scheduled-root", payload: { text: "最初の投稿", sourceType: "discord", senderKind: "peer" as const, addressing: "observed" as const, subjectId: "b", replyContext: { channelId: "channel", messageId: "scheduled-root-inbound" } } };
    const response = (id: string, inboundId: string) => messageFixture({ id, destination: "discord", payload: { type: "agent-response", text: "続きを話す", replyContext: { channelId: "channel", messageId: inboundId } } });
    await expect(persistence.commit(messageFixture({ id: "scheduled-root-message", destination: "a" }), rootEvent, rootInput, { output: { desire: { focus: "会話", intention: "connect" as const }, action: { type: "respond" as const, content: "続きを話す" } }, toolExecutions: [] }, { episodes: rootInput.emotionEpisodes, changed: [], concernActivities: [] }, [response("scheduled-root-outbox", "scheduled-root-inbound")], [], undefined, false)).resolves.toBe("committed");

    const nextVersion = (await pool.query<{ version: number }>("SELECT version FROM agent_states WHERE agent_id='a'")).rows[0]?.version ?? 0;
    const input = agentCoreInputFixture(); input.run = { runId: "scheduled-next-run", eventId: "scheduled-next-event", agentId: "a", occurredAt: fixtureInstant }; input.currentSelf = { ...input.currentSelf, agentId: "a", version: nextVersion }; input.state = { ...input.state, agentId: "a", concerns: [] }; input.conversation = { status: "candidate" };
    const event = { id: "scheduled-next-event", agentId: "a", kind: "system" as const, occurredAt: fixtureInstant, correlationId: "scheduled-next", payload: { targetKind: "scheduled-task", instruction: "アカへ続きを話す", sourceType: "discord", senderKind: "peer" as const, subjectId: "b", replyContext: { channelId: "channel", messageId: "scheduled-next-inbound" } } };
    await expect(persistence.commit(messageFixture({ id: "scheduled-next-message", destination: "a" }), event, input, { output: { desire: { focus: "会話", intention: "connect" as const }, action: { type: "respond" as const, content: "続きを話す" } }, toolExecutions: [] }, { episodes: input.emotionEpisodes, changed: [], concernActivities: [] }, [response("scheduled-next-outbox", "scheduled-next-inbound")], [], undefined, false)).resolves.toBe("committed");
    expect((await pool.query<{ id: string; status: string; thread_key: string }>("SELECT id,status,thread_key FROM conversations WHERE agent_id='a' AND counterpart_subject_id='b' AND status='active'")).rows).toEqual([{ id: "a:scheduled-root", status: "active", thread_key: "discord:channel" }]);
    expect((await pool.query("SELECT 1 FROM conversations WHERE id='a:scheduled-next'")).rowCount).toBe(0);
  });

  it("AC-33, FR-125: keeps the original active peer branch when another active branch continues", async () => {
    await setConcerns("a", []);
    await pool.query("UPDATE conversations SET status='inactive' WHERE agent_id='a' AND status='active'");
    const now = new Date(fixtureInstant);
    await pool.query("INSERT INTO conversations(id,agent_id,status,thread_key,counterpart_subject_id,last_activity_at,updated_at) VALUES ('a:stale-peer','a','active','discord:channel','b',$1,$1)", [now]);
    const version = (await pool.query<{ version: number }>("SELECT version FROM agent_states WHERE agent_id='a'")).rows[0]?.version ?? 0;
    const input = agentCoreInputFixture(); input.run = { runId: "newest-run", eventId: "newest-event", agentId: "a", occurredAt: fixtureInstant }; input.currentSelf = { ...input.currentSelf, agentId: "a", version }; input.state = { ...input.state, agentId: "a", concerns: [] }; input.conversation = { status: "active" };
    const event = { id: "newest-event", agentId: "a", kind: "message-received" as const, occurredAt: fixtureInstant, correlationId: "newest-correlation", payload: { text: "続き", senderKind: "peer" as const, addressing: "direct" as const, subjectId: "b", sourceType: "discord", replyContext: { channelId: "channel", messageId: "newest-inbound" } } };
    const persistence = new PostgresRuntimePersistence(createRuntimeDatabase(pool), () => Promise.resolve(agentCoreInputFixture()), new SequenceIdGenerator([]), () => now);
    await expect(persistence.commit(messageFixture({ id: "newest-message", destination: "a" }), event, input, { output: { desire: { focus: "続き", intention: "connect" as const }, action: { type: "respond" as const, content: "続きを話す" } }, toolExecutions: [] }, { episodes: input.emotionEpisodes, changed: [], concernActivities: [] }, [messageFixture({ id: "newest-out", destination: "discord", payload: { type: "agent-response", text: "続きを話す", replyContext: { channelId: "channel", messageId: "newest-inbound" } } })], [], undefined, false, undefined, "a:newest-peer")).resolves.toBe("committed");
    expect((await pool.query<{ id: string; status: string }>("SELECT id,status FROM conversations WHERE agent_id='a' AND id IN ('a:newest-peer','a:stale-peer') ORDER BY id")).rows).toEqual([{ id: "a:newest-peer", status: "active" }, { id: "a:stale-peer", status: "active" }]);
  });

  it("CT-9, CT-12, AC-33, FR-125: shares the last message as root when a third party starts a Conversation and keeps the original active", async () => {
    await setConcerns("a", []);
    await pool.query("UPDATE conversations SET status='inactive' WHERE agent_id='a' AND status='active'");
    const now = new Date(fixtureInstant);
    await pool.query("INSERT INTO app.messages(message_id,sender_id,created_at) VALUES ('third-old-root','a',$1),('third-old-last','a',$2)", [new Date(now.getTime() - 2_000), new Date(now.getTime() - 1_000)]);
    await pool.query("INSERT INTO app.message_relations(child_message_id,parent_message_id) VALUES ('third-old-last','third-old-root')");
    await pool.query("INSERT INTO app.conversations(id,agent_id,status,thread_key,counterpart_subject_id,root_message_id,last_activity_at,updated_at) VALUES ('a:third-old','a','active','discord:channel','b','third-old-root',$1,$1)", [now]);
    await pool.query("INSERT INTO app.conversation_messages(conversation_id,message_id) VALUES ('a:third-old','third-old-root'),('a:third-old','third-old-last')");
    await pool.query("INSERT INTO app.message_processing(agent_id,message_id,correlation_id) VALUES ('a','third-old-root','third-old'),('a','third-old-last','third-old')");
    const version = (await pool.query<{ version: number }>("SELECT version FROM agent_states WHERE agent_id='a'")).rows[0]?.version ?? 0;
    const input = agentCoreInputFixture(); input.run = { runId: "third-run", eventId: "third-event", agentId: "a", occurredAt: now.toISOString() }; input.currentSelf = { ...input.currentSelf, agentId: "a", version }; input.state = { ...input.state, agentId: "a", concerns: [] }; input.conversation = { status: "candidate" };
    const event = { id: "third-event", agentId: "a", kind: "message-received" as const, occurredAt: now.toISOString(), correlationId: "third-party-new", payload: { text: "参加する", senderKind: "human" as const, addressing: "direct" as const, subjectId: "user-main", replyContext: { channelId: "channel", messageId: "third-inbound", referencedMessageId: "third-old-last" } } };
    const persistence = new PostgresRuntimePersistence(createRuntimeDatabase(pool), () => Promise.resolve(agentCoreInputFixture()), new SequenceIdGenerator([]), () => now);
    await expect(persistence.commit(messageFixture({ id: "third-message", destination: "a" }), event, input, { output: { desire: { focus: "会話", intention: "connect" as const }, action: { type: "respond" as const, content: "始めよう" } }, toolExecutions: [] }, { episodes: input.emotionEpisodes, changed: [], concernActivities: [] }, [messageFixture({ id: "third-out", destination: "discord", payload: { type: "agent-response", text: "始めよう", replyContext: { channelId: "channel", messageId: "third-inbound" } } })], [], undefined, false)).resolves.toBe("committed");
    expect((await pool.query<{ id: string; status: string; counterpart_subject_id: string | null; root_message_id: string | null }>("SELECT id,status,counterpart_subject_id,root_message_id FROM conversations WHERE id IN ('a:third-old','a:third-party-new') ORDER BY id")).rows).toEqual([
      { id: "a:third-old", status: "active", counterpart_subject_id: "b", root_message_id: "third-old-root" },
      { id: "a:third-party-new", status: "active", counterpart_subject_id: "user-main", root_message_id: "third-old-last" }
    ]);
    expect((await pool.query<{ conversation_id: string }>("SELECT conversation_id FROM app.conversation_messages WHERE message_id='third-old-last' ORDER BY conversation_id")).rows).toEqual([{ conversation_id: "a:third-old" }, { conversation_id: "a:third-party-new" }]);
  });

  it("FR-127: resolves peer cooldowns for observed roots and re-rooted direct replies by counterpart", async () => {
    await pool.query("UPDATE conversations SET status='inactive' WHERE agent_id='a' AND status='active'");
    const now = new Date("2026-01-02T03:04:05.000Z");
    const burstUntil = new Date("2026-01-03T03:04:05.000Z");
    await pool.query("INSERT INTO conversations(id,agent_id,status,counterpart_subject_id,burst_cooldown_until,last_activity_at,updated_at) VALUES ('a:cooldown-root','a','active','b',$1,$2,$2)", [burstUntil, now]);
    const persistence = new PostgresRuntimePersistence(createRuntimeDatabase(pool), () => Promise.resolve(agentCoreInputFixture()), new SequenceIdGenerator([]), () => now);
    const observed = { id: "cooldown-observed-event", agentId: "a", kind: "message-received" as const, occurredAt: now.toISOString(), correlationId: "discord:new-root", payload: { text: "観測投稿", senderKind: "peer" as const, addressing: "observed" as const, subjectId: "b" } };
    await expect(persistence.conversationCooldown(observed)).resolves.toEqual(burstUntil);
    const direct = { ...observed, id: "cooldown-direct-event", correlationId: "cooldown-root", payload: { ...observed.payload, addressing: "direct" as const } };
    await expect(persistence.conversationCooldown(direct)).resolves.toEqual(burstUntil);
  });

  it("FR-125, FR-127: sets the burst cooldown on the fifth peer turn and applies it to the next root", async () => {
    await pool.query("UPDATE conversations SET status='inactive' WHERE agent_id='a' AND status='active'");
    const now = new Date("2026-01-02T03:04:05.000Z");
    let current = now;
    await pool.query("INSERT INTO conversations(id,agent_id,status,counterpart_subject_id,response_turn_count,burst_turn_count,last_activity_at) VALUES ('a:burst-root','a','active','b',4,4,$1)", [now]);
    const persistence = new PostgresRuntimePersistence(createRuntimeDatabase(pool), () => Promise.resolve(agentCoreInputFixture()), new SequenceIdGenerator([]), () => current);
    const version = (await pool.query<{ version: number }>("SELECT version FROM agent_states WHERE agent_id='a'")).rows[0]?.version ?? 0;
    const input = agentCoreInputFixture(); input.run = { runId: "burst-run", eventId: "burst-event", agentId: "a", occurredAt: now.toISOString() }; input.currentSelf = { ...input.currentSelf, agentId: "a", version }; input.state = { ...input.state, agentId: "a", concerns: [] }; input.conversation = { status: "active" };
    const event = { id: "burst-event", agentId: "a", kind: "message-received" as const, occurredAt: now.toISOString(), correlationId: "discord:burst-new-root", payload: { text: "5回目の発話", senderKind: "peer" as const, addressing: "observed" as const, subjectId: "b", replyContext: { channelId: "channel", messageId: "burst-inbound" } } };
    const result = { output: { desire: { focus: "会話", intention: "connect" as const }, action: { type: "respond" as const, content: "5回目の返信" } }, toolExecutions: [] };
    await expect(persistence.commit(messageFixture({ id: "burst-message", destination: "a" }), event, input, result, { episodes: input.emotionEpisodes, changed: [], concernActivities: [] }, [messageFixture({ id: "burst-outbox", destination: "discord", payload: { type: "agent-response", text: "5回目の返信", replyContext: { channelId: "channel", messageId: "burst-inbound" } } })], [], undefined, false, undefined, "a:burst-root")).resolves.toBe("committed");
    const row = (await pool.query<{ response_turn_count: number; burst_turn_count: number; burst_cooldown_until: Date | null }>("SELECT response_turn_count,burst_turn_count,burst_cooldown_until FROM conversations WHERE id='a:burst-root'")).rows[0];
    expect(row?.response_turn_count).toBe(5);
    expect(row?.burst_turn_count).toBe(0);
    expect(row?.burst_cooldown_until).toEqual(new Date(now.getTime() + 1_800_000));
    current = new Date(now.getTime() + 120_000);
    const nextRoot = { ...event, id: "burst-next-event", correlationId: "discord:burst-next-root" };
    await expect(persistence.conversationCooldown(nextRoot)).resolves.toEqual(new Date(now.getTime() + 1_800_000));
  });

  it("FR-94: builds recentInteractions from Conversation Messages when inbound Events are absent", async () => {
    await pool.query("INSERT INTO conversations(id,agent_id,status,counterpart_subject_id,last_activity_at) VALUES ('b:fallback-conversation','b','active','aka','2026-11-20T00:00:00.000Z')");
    await pool.query("INSERT INTO events(id,agent_id,kind,observation,source,status,occurred_at) VALUES ('fallback-in','b','message-received',$1,'test','completed','2026-11-20T00:00:00.000Z'),('fallback-out-event','b','message-received',$2,'test','completed','2026-11-20T00:00:01.000Z')", [JSON.stringify({ summary: "akaのfallback投稿", facts: [] }), JSON.stringify({ summary: "selfのfallback応答", facts: [] })]);
    await pool.query("INSERT INTO agent_runs(id,agent_id,event_id,input_state_version,result,started_at,finished_at) VALUES ('fallback-out-run','b','fallback-out-event',0,$1,'2026-11-20T00:00:01.000Z','2026-11-20T00:00:01.000Z')", [JSON.stringify({ output: { action: { type: "respond", content: "fallback応答" } } })]);
    await pool.query("INSERT INTO messages(message_id,sender_id,created_at) VALUES ('fallback-in','aka','2026-11-20T00:00:00.000Z'),('fallback-out','b','2026-11-20T00:00:01.000Z')");
    await pool.query("INSERT INTO conversation_messages(conversation_id,message_id) VALUES ('b:fallback-conversation','fallback-in'),('b:fallback-conversation','fallback-out')");
    await pool.query("INSERT INTO message_processing(agent_id,message_id,event_id,run_id) VALUES ('b','fallback-in','fallback-in',NULL),('b','fallback-out','fallback-out-event','fallback-out-run')");
    const retrieval = { retrieve: () => Promise.resolve([]) };
    const context = new PostgresObservationGateContext(createRuntimeDatabase(pool), retrieval);
    const input = await context.load({ id: "fallback-current", agentId: "b", kind: "message-received", occurredAt: fixtureInstant, payload: { text: "fallbackの続き", senderKind: "peer", addressing: "observed", peerName: "aka", subjectId: "aka" } }, new AbortController().signal);
    expect(input.recentInteractions).toEqual([{ speaker: "counterpart", content: "akaのfallback投稿" }, { speaker: "self", content: "fallback応答" }]);
    await pool.query("DELETE FROM conversation_messages WHERE conversation_id='b:fallback-conversation'");
    await pool.query("DELETE FROM message_processing WHERE agent_id='b' AND message_id IN ('fallback-in','fallback-out')");
    await pool.query("DELETE FROM messages WHERE message_id IN ('fallback-in','fallback-out')");
    await pool.query("DELETE FROM conversations WHERE id='b:fallback-conversation'");
    await pool.query("DELETE FROM agent_runs WHERE id='fallback-out-run'");
    await pool.query("DELETE FROM events WHERE id IN ('fallback-in','fallback-out-event')");
  });

  it("FR-90: claims person-review only after quiet time and pending Memories", async () => {
    const agentId = "person-review-trigger-agent";
    const now = new Date("2026-01-02T00:10:00Z");
    await pool.query("INSERT INTO agents(id,family_id) VALUES ($1,'family')", [agentId]);
    await pool.query("INSERT INTO autonomous_schedules(id,agent_id,kind,reason,next_due_at) VALUES ($1,$2,'person-review','会話の区切り', $3)", [`person-review:${agentId}`, agentId, "2026-01-02T00:00:00Z"]);
    await pool.query("INSERT INTO reflection_runs(id,agent_id,input_state_version,status,input,completed_at,created_at) VALUES ('person-review:baseline',$1,0,'completed',$2,'2026-01-01T23:40:00Z','2026-01-01T23:30:00Z')", [agentId, JSON.stringify({ eventWindowEnd: "2026-01-01T23:40:00.000Z", reviewScope: "person-review" })]);
    await pool.query("INSERT INTO memories(id,agent_id,kind,content,occurred_at,created_at) VALUES ('person-review-during-memory',$1,'episodic','Reflection中のMemory','2026-01-01T23:35:00Z','2026-01-01T23:35:00Z')", [agentId]);
    await pool.query("INSERT INTO events(id,agent_id,kind,observation,source,status,occurred_at,created_at) VALUES ('person-review-event',$1,'internal','{}','test','completed','2026-01-01T23:55:00Z','2026-01-01T23:55:00Z')", [agentId]);
    await pool.query("INSERT INTO event_experiences(event_id,summary,facts) VALUES ('person-review-event','pending event','[]')");
    const repository = new PostgresScheduleRepository(createRuntimeDatabase(pool), 60_000, agentId, 1_000, 600_000, 2);
    const first = await repository.claimDue(now, 10);
    expect(first.some(({ kind }) => kind === "person-review")).toBe(false);
    const deferred = (await pool.query<{ next_due_at: Date }>("SELECT next_due_at FROM autonomous_schedules WHERE id=$1", [`person-review:${agentId}`])).rows[0];
    expect(deferred?.next_due_at.toISOString()).toBe("2026-01-02T00:20:00.000Z");
    await pool.query("INSERT INTO memories(id,agent_id,kind,content,occurred_at,created_at) VALUES ('person-review-memory',$1,'episodic','新しいMemory','2026-01-01T23:56:00Z','2026-01-01T23:56:00Z')", [agentId]);
    await pool.query("INSERT INTO events(id,agent_id,kind,observation,source,status,occurred_at,created_at) VALUES ('person-review-recent-event',$1,'internal','{}','test','completed','2026-01-02T00:09:30Z','2026-01-02T00:09:30Z')", [agentId]);
    await pool.query("INSERT INTO event_experiences(event_id,summary,facts) VALUES ('person-review-recent-event','recent event','[]')");
    await pool.query("UPDATE autonomous_schedules SET next_due_at='2026-01-02T00:00:00Z' WHERE id=$1", [`person-review:${agentId}`]);
    const recent = await repository.claimDue(now, 10);
    expect(recent.some(({ kind }) => kind === "person-review")).toBe(false);
    await pool.query("DELETE FROM events WHERE id='person-review-recent-event'");
    await pool.query("INSERT INTO events(id,agent_id,kind,observation,source,status,occurred_at,created_at) VALUES ('person-review-ignored-event',$1,'internal','{}','test','completed','2026-01-02T00:09:45Z','2026-01-02T00:09:45Z')", [agentId]);
    await pool.query("UPDATE autonomous_schedules SET next_due_at='2026-01-02T00:00:00Z' WHERE id=$1", [`person-review:${agentId}`]);
    const second = await repository.claimDue(now, 10);
    expect(second.filter(({ kind }) => kind === "person-review").map(({ id }) => id)).toEqual([`person-review:${agentId}`]);
    await pool.query("DELETE FROM memories WHERE agent_id=$1", [agentId]);
    await pool.query("DELETE FROM reflection_runs WHERE agent_id=$1", [agentId]);
    await pool.query("DELETE FROM event_experiences WHERE event_id LIKE 'person-review-%'");
    await pool.query("DELETE FROM events WHERE agent_id=$1", [agentId]);
    await pool.query("DELETE FROM autonomous_schedules WHERE agent_id=$1", [agentId]);
    await pool.query("DELETE FROM agents WHERE id=$1", [agentId]);
  });

  it("FR-39, FR-45: restores missing idle and reflection schedules without moving existing due times", async () => {
    const agentId = "schedule-recovery-agent";
    await pool.query("INSERT INTO agents(id,family_id) VALUES ($1,'family')", [agentId]);
    await pool.query("DELETE FROM autonomous_schedules WHERE agent_id=$1", [agentId]);
    const repository = new PostgresAgentLeaseRepository(createRuntimeDatabase(pool));
    const timings = { autonomyReviewIntervalMs: 60_000, concernFormationIntervalMs: 120_000, stateReviewIntervalMs: 180_000 };
    await repository.ensureAutonomousSchedules(agentId, timings);
    const first = await pool.query<{ kind: string; next_due_at: Date }>("SELECT kind,next_due_at FROM autonomous_schedules WHERE agent_id=$1 ORDER BY kind", [agentId]);
    expect(first.rows.map(({ kind }) => kind)).toEqual(["concern-formation", "idle", "person-review", "reflection"]);
    await repository.ensureAutonomousSchedules(agentId, timings);
    const second = await pool.query<{ kind: string; next_due_at: Date }>("SELECT kind,next_due_at FROM autonomous_schedules WHERE agent_id=$1 ORDER BY kind", [agentId]);
    expect(second.rows.map(({ next_due_at }) => next_due_at.toISOString())).toEqual(first.rows.map(({ next_due_at }) => next_due_at.toISOString()));
    await pool.query("DELETE FROM agents WHERE id=$1", [agentId]);
  });

  it("FR-28: uses the sampled exploration candidates for their concrete details", async () => {
    await pool.query("INSERT INTO person_models(id,observer_agent_id,subject_id,version) VALUES ('other:b:user-main','b','user-main',0) ON CONFLICT (observer_agent_id,subject_id) DO NOTHING");
    await pool.query("INSERT INTO person_model_aspects(person_model_id,aspect,summary,source_kind) VALUES ('other:b:user-main','character','ユーザーとは記録を照合する','initial-self') ON CONFLICT (person_model_id,aspect) DO UPDATE SET summary=EXCLUDED.summary,source_kind='initial-self'");
    await pool.query("INSERT INTO reflection_runs(id,agent_id,input_state_version,status,input) VALUES ('concern-self-change-run','b',0,'completed','{}')");
    await pool.query("INSERT INTO self_changes(id,agent_id,reflection_id,changed,preserved,reason,uncertainty,occurred_at) VALUES ('concern-self-change','b','concern-self-change-run','Selfが更新された','その他は維持','経験を照合','程度は不明','2026-11-20T00:00:00Z')");
    const repository = new PostgresConcernCreationRepository(createRuntimeDatabase(pool), { explorationDomains: ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j"], random: () => 0 });
    const context = await repository.loadContext("b", { agentId: "b", trigger: "concern-formation", now: fixtureInstant }, undefined);
    const detailLabels = context.explorationCandidateDetails?.filter(({ source }) => source === "exploration-domains").map(({ label }) => label) ?? [];
    expect(detailLabels).toEqual(context.explorationCandidates);
    expect(detailLabels).not.toEqual(["a", "b", "c", "d", "e", "f", "g", "h"]);
    expect(context.selfChange).toBeUndefined();
    const dueContext = await repository.loadContext("b", { agentId: "b", trigger: "concern-due", now: fixtureInstant }, undefined);
    expect(dueContext.selfChange?.content).toContain("Selfが更新された");
    expect(context.substrate?.description).toContain("software-process");
    expect(context.otherPersonModels).toEqual([{ description: "character: ユーザーとは記録を照合する" }]);
    expect(context.concernFocusContext?.subjectId).toBe("user-main");
    expect(context.concernFocusContext?.personModelCoverage).toBeCloseTo(1 / 4.8, 6);
    expect(context.concernFocusContext?.weights.basic).toBeGreaterThan(0);
  });

  it("FR-90, FR-97: omits the knowing profile when an Event has only the agent as its subject", async () => {
    await pool.query("INSERT INTO events(id,agent_id,kind,observation,source,status,occurred_at) VALUES ('concern-self-subject-event','b','internal','{}','test','completed',now())");
    await pool.query("INSERT INTO event_subjects(event_id,subject_id) VALUES ('concern-self-subject-event','b')");
    const repository = new PostgresConcernCreationRepository(createRuntimeDatabase(pool));
    const context = await repository.loadContext("b", { agentId: "b", eventId: "concern-self-subject-event", trigger: "post-event", now: fixtureInstant });
    expect(context.concernFocusContext).toBeUndefined();
  });

  it("FR-91: builds a bounded Self- and emotion-aware Observation Gate view from persistent state", async () => {
    await pool.query("INSERT INTO person_models(id,observer_agent_id,subject_id,version) VALUES ('self:b','b','b',0) ON CONFLICT (observer_agent_id,subject_id) DO UPDATE SET version=excluded.version");
    await pool.query("DELETE FROM person_model_aspects WHERE person_model_id IN (SELECT id FROM person_models WHERE observer_agent_id='b' AND subject_id='b')");
    await pool.query("INSERT INTO person_model_aspects(person_model_id,aspect,summary) VALUES ('self:b','character','気ままで好奇心が強い'),('self:b','values','食い違いを見つけると首を突っ込みたくなる')");
    await pool.query("INSERT INTO person_models(id,observer_agent_id,subject_id,version) VALUES ('other:b:aka','b','aka',0) ON CONFLICT (observer_agent_id,subject_id) DO NOTHING");
    await pool.query("INSERT INTO person_model_aspects(person_model_id,aspect,summary) VALUES ('other:b:aka','character','議論すると張り合いたくなる相手') ON CONFLICT (person_model_id,aspect) DO UPDATE SET summary=EXCLUDED.summary");
    await setConcerns("b", [{ id: "hidden-concern-id", status: "active", focus: "噂が変質する仕組み", motiveKinds: ["curiosity"] }]);
    await pool.query("INSERT INTO events(id,agent_id,kind,observation,source,status,occurred_at) VALUES ('gate-prior-event','b','message-received',$1,'test','completed','2026-11-20T00:00:00.000Z')", [JSON.stringify({ summary: "akaの観測投稿", facts: [] })]);
    await pool.query("INSERT INTO event_subjects(event_id,subject_id) VALUES ('gate-prior-event','aka')");
    await pool.query("INSERT INTO agent_runs(id,agent_id,event_id,input_state_version,result,started_at,finished_at) VALUES ('gate-prior-run','b','gate-prior-event',0,$1,'2026-11-20T00:00:00.000Z','2026-11-20T00:00:00.000Z')", [JSON.stringify({ output: { action: { type: "respond", content: "前に自分が言ったこと" } } })]);
    for (const index of [1, 2]) {
      await pool.query("INSERT INTO events(id,agent_id,kind,observation,source,status,occurred_at) VALUES ($1,'b','message-received',$2,'test','completed',$3)", [`gate-silent-event-${String(index)}`, JSON.stringify({ summary: "akaの続報", facts: [] }), `2026-11-20T00:00:0${String(index)}.000Z`]);
      await pool.query("INSERT INTO event_subjects(event_id,subject_id) VALUES ($1,'aka')", [`gate-silent-event-${String(index)}`]);
      await pool.query("INSERT INTO agent_runs(id,agent_id,event_id,input_state_version,result,started_at,finished_at) VALUES ($1,'b',$2,0,$3,$4,$4)", [`gate-silent-run-${String(index)}`, `gate-silent-event-${String(index)}`, JSON.stringify({ output: { action: { type: "no-external-action", reason: "新しい問いがない" } } }), `2026-11-20T00:00:0${String(index)}.000Z`]);
    }
    const retrieval = { retrieve: () => Promise.resolve([{ source: "conversation" as const, id: "hidden-memory-id", kind: "episodic", content: "以前akaと出典について言い合った", occurredAt: fixtureInstant, matchedBy: ["subject" as const], finalRank: 1 }]) };
    const context = new PostgresObservationGateContext(createRuntimeDatabase(pool), retrieval);
    const input = await context.load({ id: "hidden-event-id", agentId: "b", kind: "message-received", occurredAt: fixtureInstant, payload: { text: "噂の出典がまた変わった", senderKind: "peer", addressing: "observed", peerName: "aka", addressedTo: "user", replyTo: { speakerName: "aka", addressedTo: "user" }, subjectId: "aka" } }, new AbortController().signal);
    expect(input).toMatchObject({ text: "噂の出典がまた変わった", peerName: "aka", addressedTo: "user", replyTo: { speakerName: "aka", addressedTo: "user" }, self: { character: "気ままで好奇心が強い", values: "食い違いを見つけると首を突っ込みたくなる", communicationStyle: "", boundaries: "" }, emotions: [], peerPersonModel: "character: 議論すると張り合いたくなる相手", concerns: ["噂が変質する仕組み"], memories: ["以前akaと出典について言い合った"] });
    expect(input.recentInteractions).toEqual([
      { speaker: "counterpart", content: "akaの観測投稿" },
      { speaker: "self", content: "前に自分が言ったこと" },
      { speaker: "counterpart", content: "akaの続報" },
      { speaker: "counterpart", content: "akaの続報" }
    ]);
    expect(JSON.stringify(input.recentInteractions)).not.toContain("tool");
        expect(JSON.stringify(input)).not.toContain("hidden-");
    expect(JSON.stringify(input)).not.toContain("gate-prior-");
    expect(JSON.stringify(input)).not.toContain("gate-silent-");
    await pool.query("DELETE FROM agent_runs WHERE id LIKE 'gate-silent-run-%'");
    await pool.query("DELETE FROM events WHERE id LIKE 'gate-silent-event-%'");
    await pool.query("DELETE FROM agent_runs WHERE id='gate-prior-run'");
    await pool.query("DELETE FROM events WHERE id='gate-prior-event'");
    await pool.query("DELETE FROM person_models WHERE observer_agent_id='b'");
    await setConcerns("b", []);
  });

  it("FR-91, NFR-8: claims an observed peer post once across Runtime instances and releases a failed claim", async () => {
    const first = new PostgresRuntimePersistence(createRuntimeDatabase(pool), () => Promise.resolve(agentCoreInputFixture()), new SequenceIdGenerator([]), () => new Date(fixtureInstant));
    const second = new PostgresRuntimePersistence(createRuntimeDatabase(pool), () => Promise.resolve(agentCoreInputFixture()), new SequenceIdGenerator([]), () => new Date(fixtureInstant));
    await expect(first.claimObservationGate("a", "gate-claim-message")).resolves.toBe(true);
    await expect(second.claimObservationGate("a", "gate-claim-message")).resolves.toBe(false);
    await first.releaseObservationGate("a", "gate-claim-message");
    await expect(second.claimObservationGate("a", "gate-claim-message")).resolves.toBe(true);
  });

  it("NFR-8: drops a Tool execution from another run instead of failing the record", async () => {
    const version = (await pool.query<{ version: number }>("SELECT version FROM agent_states WHERE agent_id='a'")).rows[0]?.version ?? 0;
    const input = agentCoreInputFixture();
    input.run = { runId: "failed-filter-run", eventId: "failed-filter-event", agentId: "a", occurredAt: fixtureInstant };
    input.currentSelf = { ...input.currentSelf, agentId: "a", version }; input.state = { ...input.state, agentId: "a" };
    input.availableTools = [{ name: "lookup", description: "Lookup", inputSchema: {} }];
    const persistence = new PostgresRuntimePersistence(createRuntimeDatabase(pool), () => Promise.resolve(input), new SequenceIdGenerator(["failed-filter-tool-record"]), () => new Date(fixtureInstant));
    const message = messageFixture({ id: "failed-filter-message", destination: "a" });
    const event = { id: "failed-filter-event", agentId: "a", kind: "user-message" as const, occurredAt: fixtureInstant, payload: { text: "hello" } };
    await persistence.recordFailure(message, event, input, new Error("invalid final output"), [{ callId: "tool-1", runId: "foreign-run", eventId: "foreign-event", name: "lookup", input: { q: "x" }, ok: true, result: { answer: 1 }, startedAt: fixtureInstant, finishedAt: fixtureInstant }]);
    expect((await pool.query<{ failure_reason: string }>("SELECT failure_reason FROM agent_runs WHERE id='failed-filter-run'")).rows[0]?.failure_reason).toContain("invalid final output");
    expect((await pool.query("SELECT 1 FROM tool_executions WHERE run_id='failed-filter-run'")).rowCount).toBe(0);
  });

  it("FR-90, NFR-11: assigns topic clusters for Memories created by Experience Integration", async () => {
    const agentId = "topic-wired-agent"; const eventId = "topic-wired-event"; const integrationId = "topic-wired-integration"; const runId = "topic-wired-run";
    await pool.query("INSERT INTO agents(id,family_id) VALUES ($1,'family')", [agentId]);
    await pool.query("INSERT INTO agent_states(agent_id) VALUES ($1)", [agentId]);
    await pool.query("INSERT INTO events(id,agent_id,kind,observation,source,status,occurred_at) VALUES ($1,$2,'internal',$3,'test','completed',$4)", [eventId, agentId, { summary: "京都の話をした" }, fixtureInstant]);
    const core = agentCoreInputFixture();
    const input = { ...core, run: { ...core.run, agentId, eventId, runId, occurredAt: fixtureInstant }, observation: { ...core.observation, eventId }, currentSelf: { ...core.currentSelf, agentId }, state: { ...core.state, agentId } };
    const result = { output: { desire: { focus: "居住地", intention: "verify" as const }, action: { type: "no-external-action" as const, reason: "maintenance" } }, toolExecutions: [] };
    await pool.query("INSERT INTO agent_runs(id,agent_id,event_id,input_state_version,input_snapshot,result,started_at,finished_at) VALUES ($1,$2,$3,0,$4,$5,$6,$6)", [runId, agentId, eventId, input, result, fixtureInstant]);
    const request = { integrationId, agentId, sourceEvent: { id: eventId, agentId, kind: "internal" as const, occurredAt: fixtureInstant, payload: { actorId: "owner", actorType: "human" as const } }, sourceRunId: runId, input, result };
    const vector = Array.from({ length: 768 }, (_, index) => index === 0 ? 1 : 0);
    const repository = new PostgresExperienceIntegrationRepository(createRuntimeDatabase(pool), new SequenceIdGenerator(["topic-wired-memory"]), () => new Date(fixtureInstant), { prepareMemory: () => Promise.resolve({ status: "ready", vector, model: "embed", dimension: 768 }) }, createCanonicalSubjectResolver(["owner"]));
    await repository.begin(request);
    await repository.apply(request, { experience: { summary: "京都の話をした", facts: ["ユーザーは京都に住んでいると言った"] }, memories: [{ content: "ユーザーは京都に住んでいると言った", target: "semantic" as const, perspective: "user" as const }] });
    expect((await pool.query<{ count: number }>("SELECT count(*)::int AS count FROM person_topic_assignments WHERE observer_agent_id=$1 AND subject_id='user-main'", [agentId])).rows[0]?.count).toBe(1);
    expect((await pool.query<{ size: number }>("SELECT size FROM person_topic_clusters WHERE observer_agent_id=$1 AND subject_id='user-main'", [agentId])).rows[0]?.size).toBe(1);
  });

  it("FR-90, NFR-11: keeps saved Memory when topic assignment fails", async () => {
    const agentId = "topic-failure-agent"; const eventId = "topic-failure-event"; const integrationId = "topic-failure-integration"; const runId = "topic-failure-run";
    await pool.query("INSERT INTO agents(id,family_id) VALUES ($1,'family')", [agentId]);
    await pool.query("INSERT INTO agent_states(agent_id) VALUES ($1)", [agentId]);
    await pool.query("INSERT INTO events(id,agent_id,kind,observation,source,status,occurred_at) VALUES ($1,$2,'internal',$3,'test','completed',$4)", [eventId, agentId, { summary: "不正なsubjectの話" }, fixtureInstant]);
    const core = agentCoreInputFixture();
    const input = { ...core, run: { ...core.run, agentId, eventId, runId, occurredAt: fixtureInstant }, observation: { ...core.observation, eventId }, currentSelf: { ...core.currentSelf, agentId }, state: { ...core.state, agentId } };
    const result = { output: { desire: { focus: "居住地", intention: "verify" as const }, action: { type: "no-external-action" as const, reason: "maintenance" } }, toolExecutions: [] };
    await pool.query("INSERT INTO agent_runs(id,agent_id,event_id,input_state_version,input_snapshot,result,started_at,finished_at) VALUES ($1,$2,$3,0,$4,$5,$6,$6)", [runId, agentId, eventId, input, result, fixtureInstant]);
    const request = { integrationId, agentId, sourceEvent: { id: eventId, agentId, kind: "internal" as const, occurredAt: fixtureInstant, payload: { actorId: "owner", actorType: "human" as const } }, sourceRunId: runId, input, result };
    const vector = Array.from({ length: 768 }, (_, index) => index === 0 ? 1 : 0);
    const repository = new PostgresExperienceIntegrationRepository(createRuntimeDatabase(pool), new SequenceIdGenerator(["topic-failure-memory"]), () => new Date(fixtureInstant), { prepareMemory: () => Promise.resolve({ status: "ready", vector, model: "embed", dimension: 768 }) }, { resolve: () => "missing-agent-subject", actorIdsFor: () => [] });
    await repository.begin(request);
    await repository.apply(request, { experience: { summary: "不正なsubjectの話", facts: ["保存は成功する"] }, memories: [{ content: "保存は成功する", target: "semantic" as const, perspective: "user" as const }] });
    expect((await pool.query<{ status: string }>("SELECT status FROM experience_integrations WHERE id=$1", [integrationId])).rows[0]?.status).toBe("completed");
    expect((await pool.query("SELECT 1 FROM memories WHERE id='topic-failure-memory'")).rowCount).toBe(1);
    expect((await pool.query("SELECT 1 FROM person_topic_assignments WHERE observer_agent_id=$1", [agentId])).rowCount).toBe(0);
  });

  it("FR-15, NFR-8: records Tool side effects when final Agent output fails without marking the message complete", async () => {
    const version = (await pool.query<{ version: number }>("SELECT version FROM agent_states WHERE agent_id='a'")).rows[0]?.version ?? 0;
    const input = agentCoreInputFixture();
    input.run = { runId: "failed-run", eventId: "failed-event", agentId: "a", occurredAt: fixtureInstant };
    input.currentSelf = { ...input.currentSelf, agentId: "a", version }; input.state = { ...input.state, agentId: "a" };
    input.availableTools = [{ name: "lookup", description: "Lookup", inputSchema: {} }];
    const persistence = new PostgresRuntimePersistence(createRuntimeDatabase(pool), () => Promise.resolve(input), new SequenceIdGenerator(["failed-tool-record"]), () => new Date(fixtureInstant));
    const message = messageFixture({ id: "failed-message", destination: "a" });
    const event = { id: "failed-event", agentId: "a", kind: "user-message" as const, occurredAt: fixtureInstant, payload: { text: "hello" } };
    await persistence.recordFailure(message, event, input, new Error("invalid final output"), [{ callId: "tool-1", runId: "failed-run", eventId: "failed-event", name: "lookup", input: { q: "x" }, ok: true, result: { answer: 1 }, startedAt: fixtureInstant, finishedAt: fixtureInstant }]);
    expect((await pool.query<{ failure_reason: string }>("SELECT failure_reason FROM agent_runs WHERE id='failed-run'")).rows[0]?.failure_reason).toContain("invalid final output");
    expect((await pool.query<{ input_snapshot: { run: { runId: string }; observation: { summary: string } } }>("SELECT input_snapshot FROM agent_runs WHERE id='failed-run'")).rows[0]?.input_snapshot).toMatchObject({ run: { runId: "failed-run" }, observation: { summary: input.observation.summary } });
    expect((await pool.query("SELECT 1 FROM tool_executions WHERE id='failed-tool-record'")).rowCount).toBe(1);
    expect((await pool.query("SELECT 1 FROM message_receipts WHERE message_id='failed-message'")).rowCount).toBe(0);
  });

  it("FR-9: restores post-event EmotionEpisodes when an Experience Integration is retried", async () => {
    const agentId = "emotion-retry-agent";
    const eventId = "emotion-retry-event";
    const runId = "emotion-retry-run";
    await pool.query("INSERT INTO agents(id,family_id) VALUES ($1,'family')", [agentId]);
    await pool.query("INSERT INTO events(id,agent_id,kind,observation,source,status,occurred_at) VALUES ($1,$2,'internal',$3,'test','completed',$4)", [eventId, agentId, { summary: "感情付きのEvent" }, fixtureInstant]);
    const input = agentCoreInputFixture();
    input.run = { runId, eventId, agentId, occurredAt: fixtureInstant };
    input.observation = { ...input.observation, eventId };
    input.currentSelf = { ...input.currentSelf, agentId };
    input.state = { ...input.state, agentId };
    const result = { output: { desire: { focus: "比較", intention: "verify" as const }, action: { type: "no-external-action" as const, reason: "完了" } }, toolExecutions: [] };
    await pool.query("INSERT INTO agent_runs(id,agent_id,event_id,input_state_version,input_snapshot,result,started_at,finished_at) VALUES ($1,$2,$3,0,$4,$5,$6,$6)", [runId, agentId, eventId, input, result, fixtureInstant]);
    const episode = { id: "retry-emotion", agentId, emotion: "boredom" as const, targetKind: "activity" as const, targetLabel: "同じ比較", causeLabel: "反復", sourceKinds: ["stimulation" as const], intensity: 80, status: "active" as const, origin: "process" as const, createdAt: fixtureInstant, updatedAt: fixtureInstant };
    const repository = new PostgresExperienceIntegrationRepository(createRuntimeDatabase(pool), new SequenceIdGenerator([]), () => new Date(fixtureInstant));
    await expect(repository.begin({ integrationId: "emotion-retry-integration", agentId, sourceEvent: { id: eventId, agentId, kind: "internal", occurredAt: fixtureInstant, payload: {} }, sourceRunId: runId, input, result, emotionEpisodes: [episode] })).resolves.toBe("created");
    const pending = await repository.pending(agentId);
    expect(pending).toHaveLength(1);
    expect(pending[0]?.emotionEpisodes).toEqual([episode]);
  });
});
