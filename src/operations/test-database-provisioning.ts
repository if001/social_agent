const testDatabaseName = /^[A-Za-z0-9_]+_test$/u;

export function assertNewTestDatabaseName(value: string): void {
  if (!testDatabaseName.test(value)) throw new Error("Test database name must contain only letters, numbers, underscores, and end in _test");
}

export function withDatabase(url: string, database: string): string {
  assertNewTestDatabaseName(database);
  const parsed = new URL(url.replace("postgresql+psycopg://", "postgresql://"));
  parsed.pathname = `/${database}`;
  return parsed.toString();
}

/**
 * Database infrastructure required before Drizzle can create application tables.
 * `ext.vector` is not an application schema object: it is the PostgreSQL
 * extension that backs Drizzle's `vector(768)` column type.
 */
export function testDatabaseInfrastructureStatements(): readonly string[] {
  return [
    "CREATE SCHEMA IF NOT EXISTS ext",
    "CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA ext"
  ];
}

export function replaceTestDatabaseEnvironment(contents: string, database: string): string {
  const names = new Set(["TEST_POSTGRES_URL", "TEST_ADMIN_POSTGRES_URL"]);
  let seen = 0;
  const lines = contents.split(/\r?\n/u);
  while (lines.at(-1) === "") lines.pop();
  const replaced = lines.map((line) => {
    const separator = line.indexOf("=");
    if (separator < 1) return line;
    const name = line.slice(0, separator);
    if (!names.has(name)) return line;
    seen += 1;
    return `${name}=${withDatabase(line.slice(separator + 1), database)}`;
  });
  if (seen !== names.size) throw new Error(".env.db.test must define TEST_POSTGRES_URL and TEST_ADMIN_POSTGRES_URL");
  const withoutName = replaced.filter((line) => !line.startsWith("TEST_DATABASE_NAME="));
  return `${[...withoutName, `TEST_DATABASE_NAME=${database}`].join("\n")}\n`;
}
