/**
 * Removes legacy `progressed` Concern activities.
 *
 * `progressed` is no longer a Concern lifecycle activity. It is not replaced
 * with `deactivated`, because that would falsely indicate a closed Concern.
 *
 * Dry run:
 *   node --env-file=.env --import tsx scripts/remove-progressed-concern-activities.ts
 * Apply:
 *   node --env-file=.env --import tsx scripts/remove-progressed-concern-activities.ts --apply
 */
import { Pool } from "pg";

type Row = { readonly id: string; readonly agent_id: string; readonly occurred_at: Date };

async function main(): Promise<void> {
  const apply = process.argv.includes("--apply");
  const url = process.env.POSTGRES_URL?.replace("postgresql+psycopg://", "postgresql://");
  if (url === undefined || url === "") throw new Error("POSTGRES_URL is required");
  const pool = new Pool({ connectionString: url });
  try {
    const rows = (await pool.query<Row>("SELECT ca.id,c.agent_id,ca.occurred_at FROM app.concern_activities ca JOIN app.concerns c ON c.id=ca.concern_id WHERE ca.kind='progressed' ORDER BY c.agent_id,ca.occurred_at,ca.id")).rows;
    const byAgent = rows.reduce<Record<string, number>>((counts, row) => {
      counts[row.agent_id] = (counts[row.agent_id] ?? 0) + 1;
      return counts;
    }, {});
    process.stdout.write(`progressed activities: ${String(rows.length)} ${JSON.stringify(byAgent)}\n`);
    for (const row of rows.slice(0, 20)) process.stdout.write(`${row.id}\t${row.agent_id}\t${row.occurred_at.toISOString()}\n`);
    if (!apply) { process.stdout.write("dry run\n"); return; }
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const deleted = await client.query("DELETE FROM app.concern_activities WHERE kind='progressed'");
      await client.query("COMMIT");
      process.stdout.write(`deleted ${String(deleted.rowCount ?? 0)}\n`);
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  } finally {
    await pool.end();
  }
}

await main();
