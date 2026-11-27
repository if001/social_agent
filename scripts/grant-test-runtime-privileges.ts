import { Pool } from "pg";

import { assertNewTestDatabaseName } from "../src/operations/test-database-provisioning.js";

const normalizeUrl = (value: string) => value.replace("postgresql+psycopg://", "postgresql://");
const quoteIdentifier = (value: string) => `"${value.replaceAll('"', '""')}"`;

function testDatabaseName(connectionString: string): string {
  const database = new URL(normalizeUrl(connectionString)).pathname.replace(/^\//u, "");
  assertNewTestDatabaseName(database);
  return database;
}

async function main(): Promise<void> {
  const adminUrl = process.env.TEST_ADMIN_POSTGRES_URL;
  const runtimeUrl = process.env.TEST_POSTGRES_URL;
  if (adminUrl === undefined || runtimeUrl === undefined) throw new Error("TEST_ADMIN_POSTGRES_URL and TEST_POSTGRES_URL are required");
  const adminDatabase = testDatabaseName(adminUrl);
  const runtimeDatabase = testDatabaseName(runtimeUrl);
  if (adminDatabase !== runtimeDatabase) throw new Error("Test admin and runtime URLs must target the same database");

  const admin = new Pool({ connectionString: normalizeUrl(adminUrl) });
  const runtime = new Pool({ connectionString: normalizeUrl(runtimeUrl) });
  try {
    const role = (await runtime.query<{ role: string }>("SELECT current_user AS role")).rows[0]?.role;
    if (role === undefined || role === "") throw new Error("Could not determine runtime database role");
    const target = quoteIdentifier(role);
    await admin.query(`GRANT USAGE ON SCHEMA app, ext TO ${target}`);
    await admin.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA app TO ${target}`);
    await admin.query(`GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA app TO ${target}`);
    process.stdout.write(`Granted test runtime privileges on ${runtimeDatabase}.\n`);
  } finally {
    await Promise.all([admin.end(), runtime.end()]);
  }
}

void main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : "Test runtime grant failed"}\n`);
  process.exitCode = 1;
});
