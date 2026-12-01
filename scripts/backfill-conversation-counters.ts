/**
 * Backfills Conversation counter / counterpart columns added by migration 0070.
 *
 * Dry run:
 *   node --env-file=.env --import tsx scripts/backfill-conversation-counters.ts
 * Apply:
 *   node --env-file=.env --import tsx scripts/backfill-conversation-counters.ts --apply
 */
import { Pool } from "pg";

async function main(): Promise<void> {
  const apply = process.argv.includes("--apply");
  const url = process.env.POSTGRES_URL;
  if (url === undefined || url === "") throw new Error("POSTGRES_URL is required");
  const pool = new Pool({ connectionString: url });
  try {
    const targets = await pool.query<{ count: string }>(`SELECT count(*)::text AS count FROM app.conversations c WHERE c.last_activity_at IS NULL OR c.outbound_turn_count = 0 OR c.burst_turn_count = 0 OR c.counterpart_subject_id IS NULL`);
    process.stdout.write(`conversation backfill targets: ${targets.rows[0]?.count ?? "0"}\n`);
    if (!apply) { process.stdout.write("dry run\n"); return; }
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(`UPDATE app.conversations AS c SET
        outbound_turn_count = COALESCE((SELECT count(*) FROM app.conversation_messages AS m WHERE m.conversation_id = c.id AND m.direction = 'outbound'), 0),
        burst_turn_count = COALESCE((SELECT count(*) FROM app.conversation_messages AS m WHERE m.conversation_id = c.id), 0),
        last_activity_at = COALESCE(c.last_activity_at, c.updated_at)`);
      await client.query(`UPDATE app.conversations AS c SET counterpart_subject_id = (
        SELECT es.subject_id
        FROM app.conversation_messages AS m
        JOIN app.event_subjects AS es ON es.event_id = m.event_id
        WHERE m.conversation_id = c.id AND m.direction = 'inbound'
        ORDER BY (es.subject_id LIKE 'agent:%') DESC, m.created_at DESC
        LIMIT 1
      ) WHERE c.counterpart_subject_id IS NULL`);
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
    process.stdout.write("applied\n");
  } finally {
    await pool.end();
  }
}

await main();
