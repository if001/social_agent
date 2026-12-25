import type { Pool } from "pg";
import { describe, expect, it, vi } from "vitest";

import { FakeEmbeddingProvider } from "../../src/infrastructure/embedding/ollama-embedding.js";
import { PostgresRetrievalService } from "../../src/infrastructure/persistence/postgres-retrieval-service.js";

const row = (overrides: Record<string, unknown>) => ({
  source: "conversation",
  id: "m1",
  kind: "episodic",
  content: "東京で友人と話した",
  importance: "普通",
  occurred_at: new Date("2026-01-01T00:00:00.000Z"),
  vector_rank: null,
  keyword_rank: null,
  subject_rank: null,
  recency_rank: "1",
  ...overrides
});

describe("FR-55, NFR-14: common RetrievalService", () => {
  it("FR-74: retrieves Event projections with agent, time, kind, subject, keyword, and vector filters", async () => {
    const query = vi.fn().mockResolvedValue({ rows: [{ event_id: "event-1", kind: "internal", content: "展示の予定を確認した", occurred_at: new Date("2026-01-02T00:00:00.000Z"), vector_rank: "1", keyword_rank: "2", subject_rank: "1" }] });
    const service = new PostgresRetrievalService({ query } as unknown as Pool, new FakeEmbeddingProvider({ 展示: [1, 0] }, 2));
    const events = await service.retrieveEvents({ agentId: "agent-a", query: "展示", subjectIds: ["subject-a"], kinds: ["internal"], occurredAfter: "2026-01-01T00:00:00.000Z", occurredBefore: "2026-01-03T00:00:00.000Z", limit: 99 });
    expect(events).toEqual([{ id: "event-1", kind: "internal", content: "展示の予定を確認した", occurredAt: "2026-01-02T00:00:00.000Z", matchedBy: ["vector", "keyword", "subject", "recency"] }]);
    const sql = query.mock.calls[0]?.[0] as string;
    const params = query.mock.calls[0]?.[1] as unknown[];
    expect(sql).toContain("FROM event_projections ep JOIN event_experiences x ON x.event_id=ep.event_id JOIN events e ON e.id=ep.event_id");
    expect(sql).toContain("e.agent_id=$1");
    expect(sql).toContain("e.kind=ANY($5::text[])");
    expect(sql).toContain("e.occurred_at >= $6");
    expect(sql).toContain("e.occurred_at <= $7");
    expect(sql).toContain("subject_hits");
    expect(sql).toContain("vector_rank");
    expect(params).toEqual(["agent-a", "[1,0]", ["展示"], ["subject-a"], ["internal"], "2026-01-01T00:00:00.000Z", "2026-01-03T00:00:00.000Z", 16]);
  });

  it("FR-55: reports vector, keyword, subject and recency signals for both stores", async () => {
    const query = vi.fn().mockResolvedValue({ rows: [
      row({ source: "conversation", id: "m1", vector_rank: "1", keyword_rank: "2", subject_rank: "1" }),
      row({ source: "background", id: "b1", vector_rank: "2", keyword_rank: "1", subject_rank: null })
    ] });
    const service = new PostgresRetrievalService({ query } as unknown as Pool, new FakeEmbeddingProvider({ 東京: [1, 0] }, 2));
    const items = await service.retrieve({ agentId: "a", query: "東京", scope: "all", limit: 5 });
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({ source: "conversation", matchedBy: ["vector", "keyword", "subject", "recency"] });
    expect(items[1]).toMatchObject({ source: "background", matchedBy: ["vector", "keyword", "recency"] });
  });

  it("FR-90: adds a bounded prior version for current conversation memories when history is requested", async () => {
    const query = vi.fn()
      .mockResolvedValueOnce({ rows: [row({ version: 1, updated_at: new Date("2026-02-01T00:00:00.000Z") })] })
      .mockResolvedValueOnce({ rows: [{ memory_id: "m1", version: 0, kind: "episodic", content: "東京で友人と話した旧版", occurred_at: new Date("2026-01-01T00:00:00.000Z"), changed_at: new Date("2026-01-02T00:00:00.000Z") }] });
    const service = new PostgresRetrievalService({ query } as unknown as Pool);
    const items = await service.retrieve({ agentId: "a", query: "東京", scope: "conversation", limit: 5, includeHistory: true, historyLimit: 2 });
    expect(items).toContainEqual(expect.objectContaining({ id: "m1", version: 1 }));
    expect(items).toContainEqual(expect.objectContaining({ id: "m1", version: 0, historical: true, content: "東京で友人と話した旧版" }));
    expect(query.mock.calls[1]?.[1]).toEqual(["a", ["m1"], 2]);
  });

  it("FR-55: scopes background by kind and applies subject filtering parameters", async () => {
    const query = vi.fn().mockResolvedValue({ rows: [row({})] });
    const service = new PostgresRetrievalService({ query } as unknown as Pool);
    await service.retrieve({ agentId: "a", query: "東京", scope: "all", kinds: ["episodic"], subjectIds: ["owner"], subjectFilter: true, limit: 3 });
    const params = query.mock.calls[0]?.[1] as unknown[];
    expect(params[4]).toEqual(["episodic"]);
    expect(params[6]).toBe(false);
    expect(params[8]).toBe(true);
    expect(params[10]).toBe(false);
    await service.retrieve({ agentId: "a", query: "東京", scope: "all", subjectIds: ["owner"], subjectFilter: true, exactSubject: true, limit: 3 });
    const exactParams = query.mock.calls[1]?.[1] as unknown[];
    expect(exactParams[10]).toBe(true);
    await service.retrieve({ agentId: "a", query: "東京", scope: "background", limit: 3 });
    const backgroundParams = query.mock.calls[2]?.[1] as unknown[];
    expect(backgroundParams[5]).toBe(false);
    expect(backgroundParams[6]).toBe(true);
  });
});
