import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

import { Pool } from "pg";

import { assertNewTestDatabaseName, replaceTestDatabaseEnvironment, testDatabaseInfrastructureStatements, withDatabase } from "../src/operations/test-database-provisioning.js";

function quoteIdentifier(value: string): string { return `"${value.replaceAll('"', '""')}"`; }
function usage(): never { throw new Error("Usage: pnpm db:provision:test -- --database <new_name_test> --apply"); }

function options(args: readonly string[]): { readonly database: string } {
  let database: string | undefined;
  for (let index = 0; index < args.length; index += 1) {
    const value = args[index];
    if (value === "--") continue;
    if (value === "--database") { database = args[index + 1]; index += 1; continue; }
    if (value === "--apply") continue;
    usage();
  }
  if (database === undefined || args.filter((value) => value === "--apply").length !== 1) usage();
  assertNewTestDatabaseName(database);
  return { database };
}

async function main(): Promise<void> {
  const input = options(process.argv.slice(2));
  const adminUrl = process.env.TEST_ADMIN_POSTGRES_URL;
  if (adminUrl === undefined || adminUrl.trim() === "") throw new Error("TEST_ADMIN_POSTGRES_URL is required");
  const controlUrl = new URL(adminUrl.replace("postgresql+psycopg://", "postgresql://"));
  controlUrl.pathname = "/postgres";
  const pool = new Pool({ connectionString: controlUrl.toString() });
  try {
    const existing = await pool.query<{ exists: boolean }>("SELECT EXISTS(SELECT 1 FROM pg_database WHERE datname=$1) AS exists", [input.database]);
    if (existing.rows[0]?.exists === true) throw new Error(`Refusing to replace existing test database: ${input.database}`);
    await pool.query(`CREATE DATABASE ${quoteIdentifier(input.database)}`);
  } finally {
    await pool.end();
  }
  const testPool = new Pool({ connectionString: withDatabase(adminUrl, input.database) });
  try {
    for (const statement of testDatabaseInfrastructureStatements()) await testPool.query(statement);
  } finally {
    await testPool.end();
  }
  const environmentPath = resolve(process.cwd(), ".env.db.test");
  await writeFile(environmentPath, replaceTestDatabaseEnvironment(await readFile(environmentPath, "utf8"), input.database), "utf8");
  process.stdout.write(`Created ${input.database} and updated .env.db.test. Run: pnpm db:migrate:test && pnpm db:grant:test-runtime\n`);
}

void main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : "Test database provisioning failed"}\n`);
  process.exitCode = 1;
});
