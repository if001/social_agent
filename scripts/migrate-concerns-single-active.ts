import { Pool } from "pg";
import { and, count, eq, inArray, isNull } from "drizzle-orm";

import { createRuntimeDatabase } from "../src/infrastructure/persistence/runtime-database.js";
import { concernActivities, concerns } from "../src/infrastructure/persistence/schema.js";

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
    const activeWhere = and(eq(concerns.status, "active"), isNull(concerns.deletedAt), input.agentId === undefined ? undefined : eq(concerns.agentId, input.agentId));
    const active = await database.db.select({ count: count() }).from(concerns).where(activeWhere);
    const legacyActivities = await database.db.select({ count: count() }).from(concernActivities).where(inArray(concernActivities.kind, ["status-changed", "removed", "closed"]));
    const summary = { activeConcerns: active[0]?.count ?? 0, legacyActivities: legacyActivities[0]?.count ?? 0, apply: input.apply, agentId: input.agentId ?? "all" };
    if (!input.apply) { process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`); return; }
    await database.transaction(async (tx) => {
      await tx.update(concerns).set({ status: "inactive", updatedAt: new Date() }).where(activeWhere);
      await tx.update(concernActivities).set({ kind: "deactivated" }).where(inArray(concernActivities.kind, ["status-changed", "removed", "closed"]));
    });
    process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
  } finally { await pool.end(); }
}

void main().catch((error: unknown) => { process.stderr.write(`${error instanceof Error ? error.message : "Concern single-active migration failed"}\n`); process.exitCode = 1; });
