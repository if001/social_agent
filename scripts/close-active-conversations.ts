/**
 * Closes active Conversations without deleting their messages.
 *
 * Default scope is peer Conversations only. `--all` also closes human
 * Conversations. Dry run is the default.
 *
 * Dry run:
 *   node --env-file=.env --import tsx scripts/close-active-conversations.ts
 * Apply:
 *   node --env-file=.env --import tsx scripts/close-active-conversations.ts --apply
 * All active Conversations:
 *   node --env-file=.env --import tsx scripts/close-active-conversations.ts --apply --all
 */
import { Pool } from "pg";

type Row = {
  id: string;
  agent_id: string;
  counterpart_subject_id: string | null;
  goal: string;
  outbound_turn_count: number;
};

async function main(): Promise<void> {
  const apply = process.argv.includes("--apply");
  const all = process.argv.includes("--all");
  const url = process.env.POSTGRES_URL?.replace("postgresql+psycopg://", "postgresql://");
  if (url === undefined || url === "") throw new Error("POSTGRES_URL is required");
  const pool = new Pool({ connectionString: url });
  try {
    const rows = (await pool.query<Row>(`SELECT id,agent_id,counterpart_subject_id,goal,outbound_turn_count
      FROM app.conversations
      WHERE status='active' ${all ? "" : "AND counterpart_subject_id IS NOT NULL AND counterpart_subject_id <> 'user-main'"}
      ORDER BY agent_id,created_at,id`)).rows;
    process.stdout.write(`active Conversation close targets: ${String(rows.length)}${all ? " (all)" : " (peer only)"}\n`);
    for (const row of rows.slice(0, 20)) {
      process.stdout.write(`${row.id}\t${row.agent_id}\t${row.counterpart_subject_id ?? "—"}\t${String(row.outbound_turn_count)}\t${row.goal}\n`);
    }
    if (!apply) { process.stdout.write("dry run\n"); return; }
    if (rows.length === 0) return;

    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const closed = await client.query(`UPDATE app.conversations
        SET status='abandoned',abandoned_reason='manual',completed_at=now(),updated_at=now()
        WHERE status='active' ${all ? "" : "AND counterpart_subject_id IS NOT NULL AND counterpart_subject_id <> 'user-main'"}
        RETURNING id`);
      await client.query("COMMIT");
      process.stdout.write(`closed ${String(closed.rowCount ?? 0)}\n`);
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
