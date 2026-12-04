/**
 * Backfills reused Conversation Goal Compositions for continuations written
 * before continuation audits were persisted.
 *
 * Dry run:
 *   node --env-file=.env --import tsx scripts/backfill-conversation-goal-compositions.ts
 * Apply:
 *   node --env-file=.env --import tsx scripts/backfill-conversation-goal-compositions.ts --apply
 */
import { Pool } from "pg";

type Candidate = {
  event_id: string;
  agent_id: string;
  goal: string;
  mode: string;
};

async function main(): Promise<void> {
  const apply = process.argv.includes("--apply");
  const url = process.env.POSTGRES_URL?.replace("postgresql+psycopg://", "postgresql://");
  if (url === undefined || url === "") throw new Error("POSTGRES_URL is required");
  const pool = new Pool({ connectionString: url });
  try {
    // A continuation reuses the Goal from Agent Core's persisted input snapshot.
    // Only outbound replies are considered: an inbound root has no Goal.
    const candidates = (await pool.query<Candidate>(`SELECT DISTINCT ON (r.event_id)
        r.event_id,r.agent_id,
        r.input_snapshot #>> '{conversation,goal}' AS goal,
        r.input_snapshot #>> '{conversation,mode}' AS mode
      FROM app.agent_runs r
      JOIN app.conversation_messages cm
        ON cm.run_id=r.id AND cm.agent_id=r.agent_id AND cm.direction='outbound'
      WHERE r.input_snapshot #>> '{conversation,status}'='active'
        AND r.input_snapshot #>> '{conversation,goal}' IS NOT NULL
        AND r.input_snapshot #>> '{conversation,mode}' IN ('inquiry','share','play','know-peer')
        AND NOT EXISTS (
          SELECT 1 FROM app.conversation_goal_compositions c WHERE c.event_id=r.event_id
        )
      ORDER BY r.event_id,cm.created_at DESC`)).rows;

    process.stdout.write(`reused Goal Composition backfill targets: ${String(candidates.length)}\n`);
    for (const candidate of candidates.slice(0, 20)) {
      process.stdout.write(`${candidate.event_id}\t${candidate.agent_id}\t${candidate.mode}\t${candidate.goal}\n`);
    }
    if (!apply) { process.stdout.write("dry run\n"); return; }
    if (candidates.length === 0) return;

    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      for (const candidate of candidates) {
        await client.query(`INSERT INTO app.conversation_goal_compositions(
          event_id,agent_id,source,reason,goal,mode,model_calls,retrieval_count
        ) VALUES ($1,$2,'reused','active ConversationのGoalを再利用（backfill）',$3,$4,0,0)
        ON CONFLICT (event_id) DO NOTHING`, [candidate.event_id, candidate.agent_id, candidate.goal, candidate.mode]);
      }
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
    process.stdout.write(`applied ${String(candidates.length)}\n`);
  } finally {
    await pool.end();
  }
}

await main();
