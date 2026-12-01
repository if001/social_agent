/**
 * Measures recent external bot responses without changing the database.
 * Usage: node --env-file=.env --import tsx scripts/measure-output-style.ts [limit]
 */
import { Pool } from "pg";

const limit = Math.max(1, Math.min(200, Number(process.argv[2] ?? "50") || 50));
const sinceIndex = process.argv.findIndex((value) => value === "--since");
const sinceRaw = process.argv.find((value) => value.startsWith("--since="))?.slice("--since=".length) ?? (sinceIndex === -1 ? undefined : process.argv[sinceIndex + 1]);
const since = sinceRaw === undefined ? undefined : new Date(sinceRaw);
if (since !== undefined && Number.isNaN(since.getTime())) throw new Error("--since must be an ISO timestamp");
const url = process.env.POSTGRES_URL?.replace("postgresql+psycopg://", "postgresql://");
if (url === undefined || url === "") throw new Error("POSTGRES_URL is required");
const pool = new Pool({ connectionString: url });
try {
  const rows = (await pool.query<{ agent_id: string; created_at: Date; text: string }>(`SELECT agent_id,created_at,envelope->'payload'->>'text' AS text
    FROM app.outbox_messages
    WHERE envelope->'payload'->>'type'='agent-response' AND envelope->'payload'->>'text' IS NOT NULL
      AND ($2::timestamptz IS NULL OR created_at >= $2::timestamptz)
    ORDER BY created_at DESC LIMIT $1`, [limit, since ?? null])).rows;
  const sentences = (text: string): string[] => text.split(/[。！？!?]+/u).filter((sentence) => sentence.trim() !== "");
  const metrics = rows.map(({ agent_id, created_at, text }) => {
    const count = sentences(text).length;
    return { agent: agent_id, createdAt: created_at, characters: text.length, sentences: count, lines: text.split("\n").length, averageSentence: count === 0 ? text.length : Math.round(text.length / count) };
  });
  const average = (values: number[]): number => values.length === 0 ? 0 : Math.round(values.reduce((a, b) => a + b, 0) / values.length);
  const result = {
    sampleSize: metrics.length,
    since: since?.toISOString() ?? null,
    latestCreatedAt: metrics[0]?.createdAt.toISOString() ?? null,
    oldestCreatedAt: metrics.at(-1)?.createdAt.toISOString() ?? null,
    characters: { average: average(metrics.map((m) => m.characters)), max: Math.max(0, ...metrics.map((m) => m.characters)), over120: metrics.filter((m) => m.characters > 120).length, over200: metrics.filter((m) => m.characters > 200).length },
    sentences: { average: average(metrics.map((m) => m.sentences)), averageCharacters: average(metrics.map((m) => m.averageSentence)) },
    lines: { average: average(metrics.map((m) => m.lines)), multiline: metrics.filter((m) => m.lines > 1).length },
    byAgent: Object.fromEntries([...new Set(metrics.map((m) => m.agent))].map((agent) => { const own = metrics.filter((m) => m.agent === agent); return [agent, { count: own.length, averageCharacters: average(own.map((m) => m.characters)), averageSentences: average(own.map((m) => m.sentences)) }]; }))
  };
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
} finally { await pool.end(); }
