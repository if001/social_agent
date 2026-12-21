import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { BackgroundExperienceFile } from "../../src/domain/contracts.js";
import { PostgresRetrievalService } from "../../src/infrastructure/persistence/postgres-retrieval-service.js";
import { PostgresAgentContextToolRepository } from "../../src/infrastructure/persistence/postgres-agent-context-tool-repository.js";
import { createRuntimeDatabase } from "../../src/infrastructure/persistence/runtime-database.js";
import { replaceBackgroundExperiences } from "../../src/operations/background-experiences.js";
import { createAgentContextTools } from "../../src/infrastructure/tools/agent-context-tools.js";
import { FakeEmbeddingProvider } from "../../src/infrastructure/embedding/ollama-embedding.js";
import { initializeAgent } from "../../src/operations/operations.js";
import { loadBackgroundExperienceFile } from "../../src/config/background-experience.js";
import { createIntegrationDatabase, integrationDatabaseConfigured } from "../support/integration-database.js";

const describeDatabase = integrationDatabaseConfigured() ? describe : describe.skip;

const file = (experiences: BackgroundExperienceFile["experiences"]): BackgroundExperienceFile => ({
  version: 1,
  agentId: "a",
  profile: { nature: "AI", createdBy: "if001", origin: "if001によって作成された", purpose: "対話から学ぶ", experienceScope: ["複数ユーザーとの対話", "Web探索"], values: ["誠実さ"], recurringTopics: ["対話"], communicationHabits: ["結論から話す"] },
  experiences
});

const experience = (id: string, occurredAt: string, phase: "最初期" | "初期" | "中期" | "最近", overrides: Partial<BackgroundExperienceFile["experiences"][number]> = {}) => ({
  id, occurredAt, phase, place: "対話環境", participants: ["ユーザーA"], relationship: "対話相手", action: "会話から発見を得た", feeling: "落ち着いた", outcome: "新しい見方を得た", lesson: "対話で考えが動く", importance: "普通", tags: ["対話", "発見"], ...overrides
});

describeDatabase("Background Experience persistence and retrieval", () => {
  let database: ReturnType<typeof createIntegrationDatabase>;
  let pool: Pool;

  beforeAll(async () => {
    database = createIntegrationDatabase(); pool = database.pool;
    await database.prepare();
    await pool.query("INSERT INTO agent_families(id,name) VALUES ('family','Family')");
    await pool.query("INSERT INTO agents(id,family_id) VALUES ('a','family'),('b','family'),('aka','family'),('shiro','family')");
    for (const agentId of ["a", "b"]) await pool.query("INSERT INTO agent_states(agent_id) VALUES ($1)", [agentId]);
  });
  afterAll(async () => {
    await database.close();
  });

  it("FR-53, FR-54, FR-86, NFR-19: replaces only background experiences and preserves conversation memory", async () => {
    await pool.query("INSERT INTO memories(id,agent_id,kind,content,occurred_at,created_at) VALUES ('m1','a','episodic','東京で友人と話した',now(),now())");
    await expect(replaceBackgroundExperiences(pool, file([
      experience("e1", "2018-04-01T00:00:00+09:00", "初期", { tags: ["散歩", "発見"], importance: "高い" }),
      experience("e2", "2020-04-01T00:00:00+09:00", "中期", { place: "横浜", tags: ["仕事", "学び"] })
    ]), "a")).resolves.toBe(2);
    expect((await pool.query("SELECT count(*)::int AS count FROM background_experiences WHERE agent_id='a'")).rows[0]).toEqual({ count: 2 });
    expect((await pool.query("SELECT count(*)::int AS count FROM memories WHERE agent_id='a'")).rows[0]).toEqual({ count: 1 });
    await expect(replaceBackgroundExperiences(pool, file([experience("e3", "2021-04-01T00:00:00+09:00", "中期", { tags: ["仕事"] })]), "a")).resolves.toBe(1);
    expect((await pool.query("SELECT count(*)::int AS count FROM background_experiences WHERE agent_id='a'")).rows[0]).toEqual({ count: 1 });
    expect((await pool.query("SELECT count(*)::int AS count FROM memories WHERE agent_id='a'")).rows[0]).toEqual({ count: 1 });
    await expect(replaceBackgroundExperiences(pool, file([experience("e4", "2022-04-01T00:00:00+09:00", "最近", { tags: ["仕事"] })]), "b")).rejects.toThrow(/target agent/);
    expect((await pool.query("SELECT count(*)::int AS count FROM background_experiences WHERE agent_id='a'")).rows[0]).toEqual({ count: 1 });
  });

  it("FR-55, AC-14, NFR-14: retrieves conversation memory and background experience with the common ranking", async () => {
    await replaceBackgroundExperiences(pool, file([experience("e1", "2020-04-01T00:00:00+09:00", "中期", { tags: ["散歩", "発見"], action: "東京の街を歩いた" })]), "a");
    const service = new PostgresRetrievalService(pool);
    const all = await service.retrieve({ agentId: "a", query: "東京", scope: "all", limit: 5 });
    expect(all.map(({ source }) => source)).toEqual(expect.arrayContaining(["conversation", "background"]));
    expect(all.find(({ source }) => source === "background")?.matchedBy).toContain("keyword");
    expect((await service.retrieve({ agentId: "a", query: "東京", scope: "background", limit: 5 })).every(({ source }) => source === "background")).toBe(true);
    expect((await service.retrieve({ agentId: "a", query: "東京", scope: "conversation", limit: 5 })).every(({ source }) => source === "conversation")).toBe(true);
    expect(await service.retrieve({ agentId: "b", query: "東京", scope: "all", limit: 5 })).toEqual([]);

    const tool = createAgentContextTools(new PostgresAgentContextToolRepository(createRuntimeDatabase(pool), service)).find(({ name }) => name === "retrieval_search");
    const result = await tool?.execute({ query: "東京", scope: "all", limit: 5 }, { agentId: "a", runId: "run", idempotencyKey: "retrieval" }, new AbortController().signal);
    expect(result?.ok).toBe(true);
    if (result?.ok !== true || typeof result.value !== "object" || result.value === null || !("items" in result.value)) throw new Error("Expected retrieval items");
    expect((result.value as { items: { source: string }[] }).items.map(({ source }) => source)).toEqual(expect.arrayContaining(["conversation", "background"]));
  });

  it("FR-90: exposes a current Memory and its prior version together with provenance", async () => {
    await pool.query("INSERT INTO memories(id,agent_id,kind,content,occurred_at,created_at,version) VALUES ('history-memory','a','semantic','東京の最新メモ',now(),now(),1)");
    await pool.query("INSERT INTO memory_revisions(id,agent_id,memory_id,version,kind,content,perspective,occurred_at,operation,source_kind,changed_at) VALUES ('history-memory-v0','a','history-memory',0,'semantic','東京の古いメモ','self',now(),'create','memory-update',now())");
    const service = new PostgresRetrievalService(pool);
    const items = await service.retrieve({ agentId: "a", query: "東京", scope: "conversation", limit: 5, includeHistory: true, historyLimit: 2 });
    expect(items).toContainEqual(expect.objectContaining({ id: "history-memory", version: 1, content: "東京の最新メモ" }));
    expect(items).toContainEqual(expect.objectContaining({ id: "history-memory", version: 0, historical: true, content: "東京の古いメモ" }));
    await pool.query("DELETE FROM memories WHERE id='history-memory'");
  });

  it("FR-53, NFR-19: re-initialization replaces background experiences but preserves conversation memory", async () => {
    const config = {
      version: 1 as const,
      family: { id: "family", name: "Family" },
      agent: { id: "a" },
      personModels: [{ subjectId: "a", aspects: { character: { summary: "Curious\nCalm" as const }, values: { summary: "Growing\nContinuous" as const } } }],
      initialState: { concerns: [] }
    };
    const timings = { autonomyReviewIntervalMs: 86_400_000, stateReviewIntervalMs: 86_400_000 };
    const before = (await pool.query<{ count: number }>("SELECT count(*)::int AS count FROM memories WHERE agent_id='a'")).rows[0];
    await initializeAgent(pool, config, timings, { backgroundExperience: file([experience("i1", "2019-04-01T00:00:00+09:00", "初期", { action: "初期化前の経験" })]) });
    await initializeAgent(pool, config, timings, { backgroundExperience: file([experience("i2", "2021-04-01T00:00:00+09:00", "中期", { action: "再初期化後の経験" })]) });
    expect((await pool.query("SELECT count(*)::int AS count FROM memories WHERE agent_id='a'")).rows[0]).toEqual(before);
    const background = await pool.query<{ id: string }>("SELECT id FROM background_experiences WHERE agent_id='a'");
    expect(background.rows).toEqual([{ id: "i2" }]);
  });

  it("FR-55, AC-14: ranks vector, subject and recency for conversation memory", async () => {
    const vector = Array.from({ length: 768 }, (_, index) => index === 0 ? 1 : 0);
    const opposite = Array.from({ length: 768 }, (_, index) => index === 1 ? 1 : 0);
    await pool.query("INSERT INTO memories(id,agent_id,kind,content,occurred_at,embedding,embedding_model) VALUES ('vec','a','semantic','vector target','2024-01-01',$1::vector,'fake'),('old','a','episodic','old memory','2020-01-01',$2::vector,'fake'),('subject','a','semantic','subject fact','2022-01-01',NULL,NULL)", [`[${vector.join(",")}]`, `[${opposite.join(",")}]`]);
    await pool.query("INSERT INTO memory_subjects(memory_id,subject_id) VALUES ('vec','owner'),('subject','owner')");
    const service = new PostgresRetrievalService(pool, new FakeEmbeddingProvider({ "vector query": vector }, 768));
    const vectorRanked = await service.retrieve({ agentId: "a", query: "vector query", scope: "conversation", limit: 5 });
    expect(vectorRanked[0]).toMatchObject({ id: "vec" });
    expect(vectorRanked[0]?.matchedBy).toContain("vector");
    const subjectRanked = await service.retrieve({ agentId: "a", query: "", scope: "conversation", subjectIds: ["owner"], subjectFilter: true, limit: 5 });
    expect(subjectRanked.map(({ id }) => id)).toEqual(expect.arrayContaining(["vec", "subject"]));
    expect(subjectRanked.find(({ id }) => id === "subject")?.matchedBy).toContain("subject");
    await pool.query("INSERT INTO memories(id,agent_id,kind,content,occurred_at) VALUES ('mixed','a','semantic','mixed fact','2023-01-01')");
    await pool.query("INSERT INTO memory_subjects(memory_id,subject_id) VALUES ('mixed','owner'),('mixed','other')");
    const exact = await service.retrieve({ agentId: "a", query: "", scope: "conversation", subjectIds: ["owner"], subjectFilter: true, exactSubject: true, limit: 5 });
    expect(exact.map(({ id }) => id)).not.toContain("mixed");
    expect(exact.map(({ id }) => id)).toEqual(expect.arrayContaining(["vec", "subject"]));
    const recent = await service.retrieve({ agentId: "a", query: "", scope: "conversation", limit: 5 });
    expect(recent.findIndex(({ id }) => id === "vec")).toBeLessThan(recent.findIndex(({ id }) => id === "subject"));
    expect(recent.findIndex(({ id }) => id === "subject")).toBeLessThan(recent.findIndex(({ id }) => id === "old"));
  });

  it("FR-53, FR-54, NFR-19: seeds the generated aka and shiro YAML with 100 experiences each", async () => {
    for (const agentId of ["aka", "shiro"]) {
      const generated = await loadBackgroundExperienceFile(`config/background-experiences/${agentId}.yaml`);
      await expect(replaceBackgroundExperiences(pool, generated, agentId)).resolves.toBe(100);
      expect((await pool.query<{ count: number }>("SELECT count(*)::int AS count FROM background_experiences WHERE agent_id=$1", [agentId])).rows[0]).toEqual({ count: 100 });
    }
  });
});
