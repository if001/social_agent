import { Pool } from "pg";

import { migrateRunResultConcernShape } from "../src/application/concern-shape-migration.js";

type Options = { readonly agentId?: string; readonly apply: boolean };
function options(values: readonly string[]): Options {
  let agentId: string | undefined; let apply = false;
  for (let index = 0; index < values.length; index += 1) {
    const value = values[index]; if (value === "--") continue;
    if (value === "--apply") { apply = true; continue; }
    if (value === "--agent-id") { const candidate = values[index + 1]; if (candidate === undefined || candidate.trim() === "") throw new Error("--agent-id requires a value"); agentId = candidate; index += 1; continue; }
    throw new Error("Usage: pnpm concern:shape:migrate [--agent-id <id>] [--apply]");
  }
  return { ...(agentId === undefined ? {} : { agentId }), apply };
}

async function main(): Promise<void> {
  const input = options(process.argv.slice(2));
  const connectionString = (process.env.POSTGRES_URL ?? "").replace("postgresql+psycopg://", "postgresql://");
  if (connectionString === "") throw new Error("POSTGRES_URL is required");
  const pool = new Pool({ connectionString });
  try {
    const rows = await pool.query<{ id: string; result: unknown }>("SELECT id,result FROM app.agent_runs WHERE ($1::text IS NULL OR agent_id=$1) ORDER BY started_at,id", [input.agentId ?? null]);
    const updates = rows.rows.map((row) => ({ id: row.id, result: migrateRunResultConcernShape(row.result) })).filter(({ result }, index) => JSON.stringify(result) !== JSON.stringify(rows.rows[index]?.result));
    process.stdout.write(`Agent runs: ${String(rows.rows.length)}; desire updates: ${String(updates.length)}.\n`);
    if (!input.apply) { process.stdout.write("Dry run only. Re-run with --apply to write.\n"); return; }
    const client = await pool.connect();
    try { await client.query("BEGIN"); for (const row of updates) await client.query("UPDATE app.agent_runs SET result=$2::jsonb WHERE id=$1", [row.id, JSON.stringify(row.result)]); await client.query("COMMIT"); }
    catch (error) { await client.query("ROLLBACK"); throw error; } finally { client.release(); }
    process.stdout.write("Concern / Desire JSON migration applied.\n");
  } finally { await pool.end(); }
}
void main();
