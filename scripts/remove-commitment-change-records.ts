/**
 * Deletes legacy self_change_records whose field is commitments.
 * Run before migration 0093 removes commitments from the field check.
 * Dry run by default. Pass --apply to delete.
 */
import { Pool } from "pg";
import { eq } from "drizzle-orm";

import { createRuntimeDatabase } from "../src/infrastructure/persistence/runtime-database.js";
import { selfChangeRecords } from "../src/infrastructure/persistence/schema.js";

async function main(): Promise<void> {
  const apply = process.argv.includes("--apply");
  const url = (process.env.POSTGRES_URL ?? process.env.TEST_POSTGRES_URL)?.replace("postgresql+psycopg://", "postgresql://");
  if (url === undefined || url === "") throw new Error("POSTGRES_URL or TEST_POSTGRES_URL is required");
  const pool = new Pool({ connectionString: url });
  try {
    const db = createRuntimeDatabase(pool).db;
    const candidates = await db.select({ id: selfChangeRecords.id }).from(selfChangeRecords).where(eq(selfChangeRecords.field, "commitments"));
    process.stdout.write(`${JSON.stringify({ apply, candidateCount: candidates.length, sampleIds: candidates.slice(0, 20).map(({ id }) => id) })}\n`);
    if (!apply || candidates.length === 0) return;
    const deleted = await db.delete(selfChangeRecords).where(eq(selfChangeRecords.field, "commitments")).returning({ id: selfChangeRecords.id });
    process.stdout.write(`${JSON.stringify({ deletedCount: deleted.length })}\n`);
  } finally {
    await pool.end();
  }
}

void main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : "Commitment change record cleanup failed"}\n`);
  process.exitCode = 1;
});
