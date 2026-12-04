/**
 * Clears Agent runtime data while preserving agent identity and agent_states.
 *
 * Kept:
 *   app.agent_families
 *   app.agents
 *   app.agent_states
 *   app.agent_lock_keys
 *
 * Cleared:
 *   - Events / Runs / Tool executions / Receipts / Outbox
 *   - Conversations / Messages / Goals / Observation Gate / Route decisions
 *   - Concerns / Activities / Reevaluation batches / Signals
 *   - Memories / Memory mutations / Background experiences
 *   - Event Experiences / Projections / Subjects / Experience Integrations
 *   - Reflection runs and their children
 *   - Schedules / Scheduled tasks / G3 tasks / Predictions
 *   - Web snapshots and resources
 *   - Runtime correlations and rate windows
 *
 * Dry run:
 *   node --env-file=.env.ao --import tsx scripts/reset-agent-data.ts
 * Apply:
 *   node --env-file=.env.ao --import tsx scripts/reset-agent-data.ts --apply
 *
 * IMPORTANT:
 *   - Stop bots and schedulers before applying.
 *   - Take a database backup first.
 *   - Uses DELETE, because the runtime app_user has CRUD but not TRUNCATE.
 *   - agent_states.self_story / relationships / mood are NOT reset by this script.
 *     Use reset-self-story.ts / reset-relationships.ts if those should also be reset.
 */
import { Pool } from "pg";

const tables = [
  "app.reflection_tool_executions",
  "app.reflection_resolutions",
  "app.reflection_memory_batches",
  "app.reflection_attempts",
  "app.reflection_runs",
  "app.concern_reevaluation_batch_memories",
  "app.concern_reevaluation_batches",
  "app.concern_reevaluation_signal_sources",
  "app.concern_reevaluation_signals",
  "app.concern_web_evidence",
  "app.concern_activities",
  "app.concerns",
  "app.conversation_goal_compositions",
  "app.observation_gate_decisions",
  "app.conversation_route_decisions",
  "app.conversation_messages",
  "app.conversations",
  "app.prediction_records",
  "app.g3_tasks",
  "app.scheduled_tasks",
  "app.autonomous_schedules",
  "app.outbox_messages",
  "app.message_receipts",
  "app.state_changes",
  "app.tool_executions",
  "app.experience_integrations",
  "app.event_experiences",
  "app.event_projections",
  "app.event_subjects",
  "app.agent_runs",
  "app.events",
  "app.memory_web_evidence",
  "app.memory_subjects",
  "app.memory_mutations",
  "app.memories",
  "app.background_experiences",
  "app.web_snapshots",
  "app.web_resources",
  "app.runtime_correlations",
  "app.runtime_rate_windows"
] as const;
const preserved = ["app.agent_states", "app.agents", "app.agent_families"] as const;

async function main(): Promise<void> {
  const apply = process.argv.includes("--apply");
  const url = process.env.POSTGRES_URL?.replace("postgresql+psycopg://", "postgresql://");
  if (url === undefined || url === "") throw new Error("POSTGRES_URL is required");
  const pool = new Pool({ connectionString: url });
  try {
    const before = new Map<string, number>();
    for (const table of tables) {
      const row = (await pool.query<{ n: string }>(`SELECT count(*)::text AS n FROM ${table}`)).rows[0];
      before.set(table, Number(row?.n ?? 0));
    }
    const preservedBefore = new Map<string, number>();
    for (const table of preserved) {
      const row = (await pool.query<{ n: string }>(`SELECT count(*)::text AS n FROM ${table}`)).rows[0];
      preservedBefore.set(table, Number(row?.n ?? 0));
    }
    process.stdout.write("reset targets:\n");
    for (const table of tables) process.stdout.write(`  ${table.padEnd(50)} ${String(before.get(table) ?? 0)}\n`);
    process.stdout.write("preserved:\n");
    for (const table of preserved) process.stdout.write(`  ${table.padEnd(50)} ${String(preservedBefore.get(table) ?? 0)}\n`);
    if (!apply) {
      process.stdout.write("\ndry run (pass --apply to delete)\n");
      return;
    }
    const missing = (await pool.query<{ table: string; allowed: boolean }>(`SELECT table_name AS table, has_table_privilege(current_user, format('app.%I', table_name), 'DELETE') AS allowed FROM information_schema.tables WHERE table_schema='app' AND table_name = ANY($1::text[])`, [tables.map((table) => table.replace("app.", ""))])).rows.filter(({ allowed }) => !allowed);
    if (missing.length > 0) throw new Error(`DELETE permission is missing: ${missing.map(({ table }) => table).join(", ")}`);
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      for (const table of tables) await client.query(`DELETE FROM ${table}`);
      const preservedAfter = new Map<string, number>();
      for (const table of preserved) {
        const row = (await client.query<{ n: string }>(`SELECT count(*)::text AS n FROM ${table}`)).rows[0];
        preservedAfter.set(table, Number(row?.n ?? 0));
      }
      for (const table of preserved) {
        if (preservedAfter.get(table) !== preservedBefore.get(table)) throw new Error(`Preserved table changed: ${table}`);
      }
      await client.query("COMMIT");
      process.stdout.write(`\napplied: ${String(tables.length)} tables cleared; preserved tables unchanged\n`);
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
