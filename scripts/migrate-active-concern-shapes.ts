import { Pool } from "pg";

import { ConcernMotiveKindsSchema, CurrentConcernFocusSchema } from "../src/domain/contracts.js";
import { OllamaEmbeddingProvider } from "../src/infrastructure/embedding/ollama-embedding.js";
import { createOllamaLegacyConcernMigrationModel } from "../src/infrastructure/agent/concern-normalization-model.js";
import { PostgresConcernEmbeddingLifecycle } from "../src/infrastructure/persistence/postgres-concern-embedding.js";
import { PostgresMemoryEmbeddingLifecycle } from "../src/infrastructure/persistence/postgres-memory-embedding.js";
import { createRuntimeDatabase } from "../src/infrastructure/persistence/runtime-database.js";
import { concerns } from "../src/infrastructure/persistence/schema.js";
import { and, eq, ne } from "drizzle-orm";

type Phase = "prepare" | "apply" | "repair";
type Options = { readonly phase: Phase; readonly agentId: string; readonly apply: boolean; readonly limit?: number; readonly afterId?: string };
type LegacyConcernRow = { readonly id: string; readonly description: string; readonly why_it_matters: string };
type StagedConcern = { readonly concern_id: string; readonly focus: string; readonly motive_kinds: unknown };

const stagingTable = "app.concern_shape_migration_staging";
const required = (name: string): string => {
  const value = process.env[name];
  if (value === undefined || value.trim() === "") throw new Error(`${name} is required`);
  return value;
};
const databaseUrl = () => required("ADMIN_POSTGRES_URL").replace("postgresql+psycopg://", "postgresql://");

function options(args: readonly string[]): Options {
  let phase: Phase | undefined; let agentId: string | undefined; let apply = false; let limit: number | undefined; let afterId: string | undefined;
  for (let index = 0; index < args.length; index += 1) {
    const value = args[index]; if (value === "--") continue;
    if (value === "--phase") { const candidate = args[index + 1]; if (candidate !== "prepare" && candidate !== "apply" && candidate !== "repair") throw new Error("--phase must be prepare, apply or repair"); phase = candidate; index += 1; continue; }
    if (value === "--agent-id") { const candidate = args[index + 1]; if (candidate === undefined || candidate.trim() === "") throw new Error("--agent-id requires a value"); agentId = candidate; index += 1; continue; }
    if (value === "--limit") { const candidate = Number.parseInt(args[index + 1] ?? "", 10); if (!Number.isInteger(candidate) || candidate <= 0 || candidate > 20) throw new Error("--limit must be an integer between 1 and 20"); limit = candidate; index += 1; continue; }
    if (value === "--after-id") { const candidate = args[index + 1]; if (candidate === undefined || candidate.trim() === "") throw new Error("--after-id requires a value"); afterId = candidate; index += 1; continue; }
    if (value === "--apply") { apply = true; continue; }
    throw new Error("Usage: pnpm concern:active:migrate -- --phase <prepare|apply|repair> --agent-id <shiro|aka> [--limit <1..20> --after-id <id>] [--apply]");
  }
  if (phase === undefined || agentId === undefined) throw new Error("--phase and --agent-id are required");
  return { phase, agentId, apply, ...(limit === undefined ? {} : { limit }), ...(afterId === undefined ? {} : { afterId }) };
}

async function ensureStaging(pool: Pool): Promise<void> {
  await pool.query(`CREATE TABLE IF NOT EXISTS ${stagingTable} (concern_id text PRIMARY KEY, agent_id text NOT NULL, focus text NOT NULL, motive_kinds jsonb NOT NULL, prepared_at timestamptz NOT NULL DEFAULT now())`);
}

async function mapConcurrent<T, R>(values: readonly T[], limit: number, work: (value: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(values.length); let next = 0;
  const worker = async (): Promise<void> => {
    for (;;) {
      const index = next; next += 1;
      if (index >= values.length) return;
      const value = values[index];
      if (value === undefined) return;
      results[index] = await work(value);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, values.length) }, () => worker()));
  return results;
}

async function prepare(pool: Pool, input: Options): Promise<void> {
  const columns = await pool.query<{ column_name: string }>("SELECT column_name FROM information_schema.columns WHERE table_schema='app' AND table_name='concerns'");
  const names = new Set(columns.rows.map(({ column_name }) => column_name));
  if (!names.has("description") || !names.has("why_it_matters")) throw new Error("prepare must run before pnpm db:migrate removes description and why_it_matters");
  const rows = await pool.query<LegacyConcernRow>("SELECT id,description,why_it_matters FROM app.concerns WHERE agent_id=$1 AND status='active' AND deleted_at IS NULL AND ($2::text IS NULL OR id>$2) ORDER BY id LIMIT $3", [input.agentId, input.afterId ?? null, input.limit ?? 20]);
  const model = createOllamaLegacyConcernMigrationModel({ baseUrl: required("OLLAMA_BASE_URL"), apiKey: required("OLLAMA_API_KEY"), model: required("OLLAMA_CHAT_MODEL"), think: "low" });
  const staged = await mapConcurrent(rows.rows, 3, async (row) => {
    const decision = await model.migrate({ description: row.description, whyItMatters: row.why_it_matters }, AbortSignal.timeout(120_000));
    return { concernId: row.id, focus: CurrentConcernFocusSchema.parse(decision.focus), motiveKinds: ConcernMotiveKindsSchema.parse(decision.motiveKinds) };
  });
  process.stdout.write(`${JSON.stringify({ phase: "prepare", agentId: input.agentId, activeCount: rows.rows.length, staged }, null, 2)}\n`);
  if (!input.apply) return;
  await ensureStaging(pool);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    for (const row of staged) await client.query(`INSERT INTO ${stagingTable}(concern_id,agent_id,focus,motive_kinds,prepared_at) VALUES ($1,$2,$3,$4::jsonb,now()) ON CONFLICT (concern_id) DO UPDATE SET agent_id=EXCLUDED.agent_id,focus=EXCLUDED.focus,motive_kinds=EXCLUDED.motive_kinds,prepared_at=EXCLUDED.prepared_at`, [row.concernId, input.agentId, row.focus, JSON.stringify(row.motiveKinds)]);
    await client.query("COMMIT");
  } catch (error) { await client.query("ROLLBACK"); throw error; } finally { client.release(); }
}

async function apply(pool: Pool, input: Options): Promise<void> {
  const columns = await pool.query<{ column_name: string }>("SELECT column_name FROM information_schema.columns WHERE table_schema='app' AND table_name='concerns'");
  const names = new Set(columns.rows.map(({ column_name }) => column_name));
  if (!names.has("focus") || !names.has("motive_kinds")) throw new Error("apply must run after pnpm db:migrate creates focus and motive_kinds");
  const staged = await pool.query<StagedConcern>(`SELECT concern_id,focus,motive_kinds FROM ${stagingTable} WHERE agent_id=$1 ORDER BY concern_id`, [input.agentId]);
  const active = await pool.query<{ id: string }>("SELECT id FROM app.concerns WHERE agent_id=$1 AND status='active' AND deleted_at IS NULL ORDER BY id", [input.agentId]);
  const stagedIds = new Set(staged.rows.map(({ concern_id }) => concern_id));
  const missing = active.rows.map(({ id }) => id).filter((id) => !stagedIds.has(id));
  if (missing.length > 0 || staged.rows.length !== active.rows.length) throw new Error(`staging does not exactly cover active Concerns; missing=${missing.join(",") || "none"}`);
  const values = staged.rows.map((row) => ({ concernId: row.concern_id, focus: CurrentConcernFocusSchema.parse(row.focus), motiveKinds: ConcernMotiveKindsSchema.parse(row.motive_kinds) }));
  process.stdout.write(`${JSON.stringify({ phase: "apply", agentId: input.agentId, activeCount: active.rows.length, concerns: values }, null, 2)}\n`);
  if (!input.apply) return;
  const database = createRuntimeDatabase(pool);
  await database.transaction(async (transaction) => {
    for (const value of values) await transaction.update(concerns).set({ focus: value.focus, motiveKinds: value.motiveKinds, embedding: null, embeddingModel: null, embeddingDimension: null, embeddingStatus: "pending", embeddingError: null, embeddingLastAttemptAt: null, updatedAt: new Date() }).where(and(eq(concerns.id, value.concernId), eq(concerns.agentId, input.agentId), eq(concerns.status, "active")));
    await transaction.update(concerns).set({ focus: "", motiveKinds: [], embedding: null, embeddingModel: null, embeddingDimension: null, embeddingStatus: "pending", embeddingError: null, embeddingLastAttemptAt: null, updatedAt: new Date() }).where(and(eq(concerns.agentId, input.agentId), ne(concerns.status, "active")));
  });
  const embedding = new PostgresMemoryEmbeddingLifecycle(database, new OllamaEmbeddingProvider({ baseUrl: required("OLLAMA_EMBEDDING_BASE_URL"), model: required("OLLAMA_EMBEDDING_MODEL"), dimension: Number.parseInt(required("OLLAMA_EMBEDDING_DIMENSION"), 10) }), required("OLLAMA_EMBEDDING_MODEL"));
  const embedded = await new PostgresConcernEmbeddingLifecycle(database, embedding).embedConcernIds(input.agentId, values.map(({ concernId }) => concernId));
  await pool.query(`DELETE FROM ${stagingTable} WHERE agent_id=$1`, [input.agentId]);
  const remaining = await pool.query<{ count: number }>(`SELECT count(*)::int AS count FROM ${stagingTable}`);
  if ((remaining.rows[0]?.count ?? 0) === 0) await pool.query(`DROP TABLE ${stagingTable}`);
  process.stdout.write(`${JSON.stringify({ phase: "apply", agentId: input.agentId, embedding: embedded })}\n`);
}

/** Repairs rows created by an old process while the schema migration was in progress. */
async function repair(pool: Pool, input: Options): Promise<void> {
  const rows = await pool.query<{ id: string; focus: string }>("SELECT id,focus FROM app.concerns WHERE agent_id=$1 AND status='active' AND deleted_at IS NULL AND motive_kinds='[]'::jsonb AND ($2::text IS NULL OR id>$2) ORDER BY id LIMIT $3", [input.agentId, input.afterId ?? null, input.limit ?? 20]);
  const model = createOllamaLegacyConcernMigrationModel({ baseUrl: required("OLLAMA_BASE_URL"), apiKey: required("OLLAMA_API_KEY"), model: required("OLLAMA_CHAT_MODEL"), think: "low" });
  const values = await mapConcurrent(rows.rows, 3, async (row) => {
    const decision = await model.migrate({ description: row.focus, whyItMatters: "" }, AbortSignal.timeout(120_000));
    return { concernId: row.id, focus: CurrentConcernFocusSchema.parse(decision.focus), motiveKinds: ConcernMotiveKindsSchema.parse(decision.motiveKinds) };
  });
  process.stdout.write(`${JSON.stringify({ phase: "repair", agentId: input.agentId, activeCount: values.length, concerns: values }, null, 2)}\n`);
  if (!input.apply || values.length === 0) return;
  const database = createRuntimeDatabase(pool);
  await database.transaction(async (transaction) => {
    for (const value of values) await transaction.update(concerns).set({ focus: value.focus, motiveKinds: value.motiveKinds, embedding: null, embeddingModel: null, embeddingDimension: null, embeddingStatus: "pending", embeddingError: null, embeddingLastAttemptAt: null, updatedAt: new Date() }).where(and(eq(concerns.id, value.concernId), eq(concerns.agentId, input.agentId), eq(concerns.status, "active")));
  });
  const embedding = new PostgresMemoryEmbeddingLifecycle(database, new OllamaEmbeddingProvider({ baseUrl: required("OLLAMA_EMBEDDING_BASE_URL"), model: required("OLLAMA_EMBEDDING_MODEL"), dimension: Number.parseInt(required("OLLAMA_EMBEDDING_DIMENSION"), 10) }), required("OLLAMA_EMBEDDING_MODEL"));
  const embedded = await new PostgresConcernEmbeddingLifecycle(database, embedding).embedConcernIds(input.agentId, values.map(({ concernId }) => concernId));
  process.stdout.write(`${JSON.stringify({ phase: "repair", agentId: input.agentId, embedding: embedded })}\n`);
}

async function main(): Promise<void> {
  const input = options(process.argv.slice(2)); const pool = new Pool({ connectionString: databaseUrl(), options: "-c search_path=app,public,ext" });
  try { if (input.phase === "prepare") await prepare(pool, input); else if (input.phase === "apply") await apply(pool, input); else await repair(pool, input); } finally { await pool.end(); }
}
void main().catch((error: unknown) => { process.stderr.write(`${error instanceof Error ? error.message : "Concern migration failed"}\n`); process.exitCode = 1; });
