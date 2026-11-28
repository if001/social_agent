import { Pool } from "pg";

import { migrateConcernsToSingleActive } from "../src/application/concern-single-active-migration.js";
import { createRuntimeDatabase } from "../src/infrastructure/persistence/runtime-database.js";

function options(args: readonly string[]): { apply: boolean; allowRuntimeUrl: boolean; agentId?: string } {
  let apply = false; let allowRuntimeUrl = false; let agentId: string | undefined;
  for (let index = 0; index < args.length; index += 1) {
    const value = args[index];
    if (value === "--") continue;
    if (value === "--apply") { apply = true; continue; }
    if (value === "--allow-runtime-url") { allowRuntimeUrl = true; continue; }
    if (value === "--agent-id") { const candidate = args[index + 1]; if (candidate === undefined || candidate.trim() === "") throw new Error("--agent-id requires a value"); agentId = candidate; index += 1; continue; }
    throw new Error("Usage: pnpm concern:migrate:single-active [--agent-id <id>] [--apply] [--allow-runtime-url]");
  }
  return { apply, allowRuntimeUrl, ...(agentId === undefined ? {} : { agentId }) };
}

function connectionString(allowRuntimeUrl: boolean): string {
  const value = process.env.TEST_ADMIN_POSTGRES_URL ?? process.env.ADMIN_POSTGRES_URL ?? (allowRuntimeUrl ? process.env.POSTGRES_URL : undefined);
  if (value === undefined || value.trim() === "") throw new Error(allowRuntimeUrl ? "TEST_ADMIN_POSTGRES_URL, ADMIN_POSTGRES_URL or POSTGRES_URL is required" : "ADMIN_POSTGRES_URL is required");
  return value.replace("postgresql+psycopg://", "postgresql://");
}

async function main(): Promise<void> {
  const input = options(process.argv.slice(2));
  const pool = new Pool({ connectionString: connectionString(input.allowRuntimeUrl) });
  try {
    const database = createRuntimeDatabase(pool);
    const summary = await migrateConcernsToSingleActive(database, input);
    process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
  } finally { await pool.end(); }
}

void main().catch((error: unknown) => { process.stderr.write(`${error instanceof Error ? error.message : "Concern single-active migration failed"}\n`); process.exitCode = 1; });
