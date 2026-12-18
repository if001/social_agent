import { Pool } from "pg";

const normalizeUrl = (value: string) => value.replace("postgresql+psycopg://", "postgresql://");

type Counts = {
  readonly moodStateChanges: number;
  readonly legacyAssessments: number;
  readonly moodInputSnapshots: number;
  readonly moodReflectionInputs: number;
  readonly moodReflectionAttempts: number;
};

async function countLegacy(pool: Pool): Promise<Counts> {
  const result = await pool.query<Counts>(`SELECT
    (SELECT count(*)::int FROM app.state_changes WHERE target='mood') AS "moodStateChanges",
    (SELECT count(*)::int FROM app.agent_runs WHERE result#>'{assessment,feeling}' IS NOT NULL) AS "legacyAssessments",
    (SELECT count(*)::int FROM app.agent_runs WHERE input_snapshot#>'{state,mood}' IS NOT NULL) AS "moodInputSnapshots",
    (SELECT count(*)::int FROM app.reflection_runs WHERE input#>'{state,mood}' IS NOT NULL) AS "moodReflectionInputs",
    (SELECT count(*)::int FROM app.reflection_attempts WHERE input#>'{state,mood}' IS NOT NULL) AS "moodReflectionAttempts"`);
  return result.rows[0]!;
}

async function apply(pool: Pool): Promise<void> {
  await pool.query("BEGIN");
  try {
    await pool.query("DELETE FROM app.state_changes WHERE target='mood'");
    await pool.query("UPDATE app.agent_runs SET result = result #- '{assessment}' WHERE result#>'{assessment,feeling}' IS NOT NULL");
    await pool.query("UPDATE app.agent_runs SET input_snapshot = jsonb_set(input_snapshot, '{state}', (input_snapshot->'state') - 'mood') WHERE input_snapshot#>'{state,mood}' IS NOT NULL");
    await pool.query("UPDATE app.reflection_runs SET input = jsonb_set(input, '{state}', (input->'state') - 'mood') WHERE input#>'{state,mood}' IS NOT NULL");
    await pool.query("UPDATE app.reflection_attempts SET input = jsonb_set(input, '{state}', (input->'state') - 'mood') WHERE input#>'{state,mood}' IS NOT NULL");
    await pool.query("COMMIT");
  } catch (error) {
    await pool.query("ROLLBACK");
    throw error;
  }
}

async function main(): Promise<void> {
  const applyFlag = process.argv.includes("--apply");
  const adminUrl = process.env.TEST_ADMIN_POSTGRES_URL ?? process.env.ADMIN_POSTGRES_URL;
  if (adminUrl === undefined) throw new Error("Admin PostgreSQL URL is required");
  const pool = new Pool({ connectionString: normalizeUrl(adminUrl), options: "-c search_path=app,public,ext" });
  try {
    const counts = await countLegacy(pool);
    process.stdout.write(`${applyFlag ? "Applying" : "Dry run"}: ${JSON.stringify(counts)}\n`);
    if (applyFlag) await apply(pool);
  } finally {
    await pool.end();
  }
}

if (process.argv[1] !== undefined && import.meta.url === `file://${process.argv[1]}`) void main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : "Legacy emotion data cleanup failed"}\n`);
  process.exitCode = 1;
});
