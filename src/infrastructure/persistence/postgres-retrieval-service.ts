import type { Pool, QueryResultRow } from "pg";

import type { EmbeddingProvider, EventRetrievalInput, EventRetrievalService, RetrievedEvent, RetrievalInput, RetrievalService } from "../../application/ports.js";
import { memoryKeywords } from "../../application/memory-query.js";
import type { RetrievedItem, RetrievalSignal } from "../../domain/contracts.js";

type Row = QueryResultRow & {
  source: "conversation" | "background";
  id: string;
  kind: string;
  content: string;
  occurred_at: Date;
  vector_rank: string | null;
  keyword_rank: string | null;
  subject_rank: string | null;
  recency_rank: string;
  version: number | null;
  updated_at: Date | null;
};
type HistoryRow = QueryResultRow & { memory_id: string; version: number; kind: string; content: string; occurred_at: Date; changed_at: Date };

const CONVERSATION_KINDS = ["episodic", "semantic", "self-related", "common-ground"] as const;
const rank = (value: string | null): number | undefined => value === null ? undefined : Number(value);

export class PostgresRetrievalService implements RetrievalService, EventRetrievalService {
  constructor(
    private readonly pool: Pool,
    private readonly embeddingProvider?: EmbeddingProvider
  ) {}

  async retrieve(input: RetrievalInput): Promise<readonly RetrievedItem[]> {
    const limit = Math.min(Math.max(input.limit, 1), 100);
    const scope = input.scope ?? "all";
    const includeConversation = scope !== "background";
    const includeBackground = scope !== "conversation" && (input.kinds === undefined || input.kinds.includes("background"));
    const queryText = input.query.trim();
    const keywords = (input.keywords ?? memoryKeywords([queryText])).map((value) => value.toLocaleLowerCase("ja"));
    const conversationKinds = (input.kinds ?? CONVERSATION_KINDS).filter((kind) => kind !== "background");
    if (conversationKinds.length === 0 && !includeBackground) return [];
    let embedding: readonly number[] = input.embedding ?? [];
    if (embedding.length === 0 && this.embeddingProvider !== undefined && queryText.length > 0) {
      try {
        embedding = (await this.embeddingProvider.embed([queryText], new AbortController().signal))[0] ?? [];
      } catch {
        embedding = [];
      }
    }
    const vectorValue = embedding.length > 0 ? `[${embedding.join(",")}]` : null;
    const subjectIds = input.subjectIds ?? [];
    const subjectFilter = input.subjectFilter ?? false;
    const exactSubject = input.exactSubject ?? false;
    const occurredAfter = input.occurredAfter ?? null;
    const result = await this.pool.query<Row>(`WITH base AS (
      SELECT 'conversation'::text AS source,m.id,m.kind,m.content,m.occurred_at,m.embedding,CASE WHEN m.embedding IS NULL THEN NULL ELSE 'ready' END AS embedding_status,
        m.version,m.updated_at,
        (SELECT count(*)::int FROM memory_subjects ms WHERE ms.memory_id=m.id AND ms.subject_id=ANY($4::text[])) AS subject_hits
      FROM memories m
      WHERE m.agent_id=$1 AND $6::boolean AND m.kind=ANY($5::text[]) AND ($10::timestamptz IS NULL OR m.occurred_at >= $10) AND (NOT $11::boolean OR (SELECT count(*) FROM memory_subjects msz WHERE msz.memory_id=m.id)=1)
      UNION ALL
      SELECT 'background'::text,b.id,'background'::text,concat_ws(' ',b.place,b.action,b.feeling,b.outcome,b.lesson),b.occurred_at,b.embedding,b.embedding_status,NULL::integer,b.updated_at,0
      FROM background_experiences b
      WHERE b.agent_id=$1 AND $7::boolean AND ($10::timestamptz IS NULL OR b.occurred_at >= $10)
    ), scored AS (
      SELECT base.*,
        CASE WHEN $2::text IS NULL OR embedding IS NULL OR embedding_status<>'ready' THEN NULL ELSE 1-(embedding <=> $2::vector) END AS vector_similarity,
        (SELECT count(*)::int FROM unnest($3::text[]) keyword WHERE length(keyword)>=2 AND position(keyword in lower(content))>0) AS keyword_hits
      FROM base
    ), ranked AS (
      SELECT scored.*,
        CASE WHEN vector_similarity IS NULL THEN NULL ELSE row_number() OVER (ORDER BY vector_similarity DESC NULLS LAST,occurred_at DESC,id) END AS vector_rank,
        CASE WHEN keyword_hits=0 THEN NULL ELSE row_number() OVER (ORDER BY keyword_hits DESC,occurred_at DESC,id) END AS keyword_rank,
        CASE WHEN subject_hits=0 THEN NULL ELSE row_number() OVER (ORDER BY subject_hits DESC,occurred_at DESC,id) END AS subject_rank,
        row_number() OVER (ORDER BY occurred_at DESC,id) AS recency_rank
      FROM scored
    ) SELECT ranked.* FROM ranked WHERE (NOT $9::boolean OR subject_hits>0) ORDER BY
      COALESCE(1.0/(60+vector_rank),0)+COALESCE(1.0/(60+keyword_rank),0)+COALESCE(1.0/(60+subject_rank),0)+0.25/(60+recency_rank) DESC,
      occurred_at DESC,id ASC LIMIT $8`, [input.agentId, vectorValue, keywords, subjectIds, conversationKinds, includeConversation, includeBackground, limit, subjectFilter, occurredAfter, exactSubject]);
    const current = result.rows.map((row, index) => {
      const matchedBy: RetrievalSignal[] = [];
      if (rank(row.vector_rank) !== undefined) matchedBy.push("vector");
      if (rank(row.keyword_rank) !== undefined) matchedBy.push("keyword");
      if (rank(row.subject_rank) !== undefined) matchedBy.push("subject");
      matchedBy.push("recency");
      return {
        source: row.source,
        id: row.id,
        kind: row.kind,
        content: row.content,
        occurredAt: row.occurred_at.toISOString(),
        matchedBy,
        finalRank: index + 1,
        ...(row.version === null || row.version === undefined ? {} : { version: row.version }),
        ...(row.updated_at === null || row.updated_at === undefined ? {} : { changedAt: row.updated_at.toISOString() })
      };
    });
    if (input.includeHistory !== true) return current;
    const historyLimit = Math.min(Math.max(input.historyLimit ?? 2, 0), 5);
    const conversationIds = [...new Set(current.filter(({ source }) => source === "conversation").map(({ id }) => id))];
    if (historyLimit === 0 || conversationIds.length === 0) return current;
    const historyRows = await this.pool.query<HistoryRow>(`WITH ranked AS (
      SELECT r.memory_id,r.version,r.kind,r.content,r.occurred_at,r.changed_at,
        row_number() OVER (PARTITION BY r.memory_id ORDER BY r.version DESC) AS version_rank
      FROM app.memory_revisions r JOIN app.memories m ON m.id=r.memory_id AND m.agent_id=r.agent_id
      WHERE r.agent_id=$1 AND r.memory_id=ANY($2::text[]) AND r.version < m.version
    ) SELECT memory_id,version,kind,content,occurred_at,changed_at FROM ranked WHERE version_rank=1
      ORDER BY array_position($2::text[],memory_id),version DESC LIMIT $3`, [input.agentId, conversationIds, historyLimit]);
    const currentById = new Map(current.map((item) => [item.id, item]));
    return [...current, ...historyRows.rows.map((row, index) => {
      const source = currentById.get(row.memory_id);
      return {
        source: "conversation" as const,
        id: row.memory_id,
        kind: row.kind,
        content: row.content,
        occurredAt: row.occurred_at.toISOString(),
        matchedBy: source?.matchedBy ?? ["recency" as const],
        finalRank: current.length + index + 1,
        version: row.version,
        changedAt: row.changed_at.toISOString(),
        historical: true
      };
    })];
  }

  async retrieveEvents(input: EventRetrievalInput): Promise<readonly RetrievedEvent[]> {
    const keywords = memoryKeywords([input.query]).map((value) => value.toLocaleLowerCase("ja"));
    let embedding: readonly number[] = [];
    if (this.embeddingProvider !== undefined && input.query.trim() !== "") {
      try { embedding = (await this.embeddingProvider.embed([input.query], new AbortController().signal))[0] ?? []; } catch { embedding = []; }
    }
    const vector = embedding.length === 0 ? null : `[${embedding.join(",")}]`;
    const rows = await this.pool.query<{ event_id: string; kind: string; content: string; occurred_at: Date; vector_rank: string | null; keyword_rank: string | null; subject_rank: string | null }>(`WITH scored AS (
      SELECT ep.event_id,e.kind,e.occurred_at,x.summary || CASE WHEN jsonb_array_length(x.facts)=0 THEN '' ELSE E'\n' || (SELECT string_agg(value,E'\n') FROM jsonb_array_elements_text(x.facts)) END AS content,
        CASE WHEN $2::text IS NULL OR ep.embedding IS NULL OR ep.embedding_status<>'ready' THEN NULL ELSE 1-(ep.embedding <=> $2::vector) END AS similarity,
        (SELECT count(*)::int FROM unnest($3::text[]) keyword WHERE length(keyword)>=2 AND position(keyword IN lower(x.summary || ' ' || x.facts::text))>0) AS keyword_hits,
        (SELECT count(*)::int FROM event_subjects es WHERE es.event_id=e.id AND es.subject_id=ANY($4::text[])) AS subject_hits
      FROM event_projections ep JOIN event_experiences x ON x.event_id=ep.event_id JOIN events e ON e.id=ep.event_id
      WHERE e.agent_id=$1 AND ($5::text[] IS NULL OR e.kind=ANY($5::text[])) AND ($6::timestamptz IS NULL OR e.occurred_at >= $6) AND ($7::timestamptz IS NULL OR e.occurred_at <= $7)
    ), ranked AS (SELECT *,
      CASE WHEN similarity IS NULL THEN NULL ELSE row_number() OVER (ORDER BY similarity DESC NULLS LAST,occurred_at DESC,event_id) END AS vector_rank,
      CASE WHEN keyword_hits=0 THEN NULL ELSE row_number() OVER (ORDER BY keyword_hits DESC,occurred_at DESC,event_id) END AS keyword_rank,
      CASE WHEN subject_hits=0 THEN NULL ELSE row_number() OVER (ORDER BY subject_hits DESC,occurred_at DESC,event_id) END AS subject_rank,
      row_number() OVER (ORDER BY occurred_at DESC,event_id) AS recency_rank FROM scored)
      SELECT event_id,kind,content,occurred_at,vector_rank,keyword_rank,subject_rank FROM ranked ORDER BY
        COALESCE(1.0/(60+vector_rank),0)+COALESCE(1.0/(60+keyword_rank),0)+COALESCE(1.0/(60+subject_rank),0)+0.25/(60+recency_rank) DESC,occurred_at DESC,event_id LIMIT $8`, [input.agentId, vector, keywords, input.subjectIds ?? [], input.kinds ?? null, input.occurredAfter ?? null, input.occurredBefore ?? null, Math.min(Math.max(input.limit, 1), 16)]);
    return rows.rows.map((row) => ({ id: row.event_id, kind: row.kind, content: row.content, occurredAt: row.occurred_at.toISOString(), matchedBy: [rank(row.vector_rank) === undefined ? undefined : "vector", rank(row.keyword_rank) === undefined ? undefined : "keyword", rank(row.subject_rank) === undefined ? undefined : "subject", "recency"].filter((signal): signal is "vector" | "keyword" | "subject" | "recency" => signal !== undefined) }));
  }
}
