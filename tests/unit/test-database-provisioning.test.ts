import { describe, expect, it } from "vitest";

import { assertNewTestDatabaseName, replaceTestDatabaseEnvironment, testDatabaseInfrastructureStatements, withDatabase } from "../../src/operations/test-database-provisioning.js";

describe("test database provisioning", () => {
  it("NFR-11: accepts only a new database name ending in _test", () => {
    expect(() => { assertNewTestDatabaseName("appdb_clean_test"); }).not.toThrow();
    expect(() => { assertNewTestDatabaseName("appdb_clean"); }).toThrow("_test");
  });

  it("NFR-11: rewrites only test database endpoints", () => {
    const environment = "TEST_POSTGRES_URL=postgresql://runtime:secret@host/old_test\nTEST_ADMIN_POSTGRES_URL=postgresql://admin:secret@host/old_test\nUNCHANGED=yes\n";
    expect(replaceTestDatabaseEnvironment(environment, "appdb_clean_test")).toBe("TEST_POSTGRES_URL=postgresql://runtime:secret@host/appdb_clean_test\nTEST_ADMIN_POSTGRES_URL=postgresql://admin:secret@host/appdb_clean_test\nUNCHANGED=yes\nTEST_DATABASE_NAME=appdb_clean_test\n");
    expect(withDatabase("postgresql+psycopg://runtime:secret@host/old_test", "appdb_clean_test")).toContain("/appdb_clean_test");
  });

  it("NFR-11: provisions only required PostgreSQL infrastructure before Drizzle", () => {
    expect(testDatabaseInfrastructureStatements()).toEqual([
      "CREATE SCHEMA IF NOT EXISTS ext",
      "CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA ext"
    ]);
  });
});
