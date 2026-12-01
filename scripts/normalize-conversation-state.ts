/**
 * Normalizes legacy Conversation rows to the current peer-conversation limits.
 *
 * Dry run:
 *   node --env-file=.env --import tsx scripts/normalize-conversation-state.ts
 * Apply:
 *   node --env-file=.env --import tsx scripts/normalize-conversation-state.ts --apply
 */
import { Pool } from "pg";

import { planConversationNormalization, type ConversationNormalizationInput } from "../src/operations/conversation-normalization.js";

type Row = {
  id: string; agent_id: string; status: "active" | "completed" | "abandoned"; counterpart_subject_id: string | null;
  last_activity_at: Date | null; updated_at: Date; outbound_turn_count: number; burst_turn_count: number;
  total_messages: string; outbound_messages: string; last_message_at: Date | null; inbound_counterpart_subject_id: string | null;
  burst_cooldown_until: Date | null; abandoned_reason: string | null; completed_at: Date | null;
};

async function main(): Promise<void> {
  const apply = process.argv.includes("--apply");
  const url = process.env.POSTGRES_URL?.replace("postgresql+psycopg://", "postgresql://");
  if (url === undefined || url === "") throw new Error("POSTGRES_URL is required");
  const pool = new Pool({ connectionString: url });
  try {
    const rows = (await pool.query<Row>(`SELECT c.id,c.agent_id,c.status,c.counterpart_subject_id,c.last_activity_at,c.updated_at,
      c.outbound_turn_count,c.burst_turn_count,
      (SELECT count(*) FROM app.conversation_messages m WHERE m.conversation_id=c.id)::text AS total_messages,
      (SELECT count(*) FROM app.conversation_messages m WHERE m.conversation_id=c.id AND m.direction='outbound')::text AS outbound_messages,
      (SELECT max(m.created_at) FROM app.conversation_messages m WHERE m.conversation_id=c.id) AS last_message_at,
      (SELECT es.subject_id FROM app.conversation_messages m JOIN app.event_subjects es ON es.event_id=m.event_id
        WHERE m.conversation_id=c.id AND m.direction='inbound' ORDER BY m.created_at DESC LIMIT 1) AS inbound_counterpart_subject_id,
      c.burst_cooldown_until,c.abandoned_reason,c.completed_at
      FROM app.conversations c ORDER BY c.agent_id,c.id`)).rows;
    const input: ConversationNormalizationInput[] = rows.map((row) => ({
      id: row.id, agentId: row.agent_id, status: row.status, counterpartSubjectId: row.counterpart_subject_id,
      lastActivityAt: row.last_activity_at, updatedAt: row.updated_at, outboundTurnCount: row.outbound_turn_count,
      outboundMessages: Number(row.outbound_messages), burstTurnCount: row.burst_turn_count, totalMessages: Number(row.total_messages),
      lastMessageAt: row.last_message_at, inboundCounterpartSubjectId: row.inbound_counterpart_subject_id,
      burstCooldownUntil: row.burst_cooldown_until, abandonedReason: row.abandoned_reason, completedAt: row.completed_at
    }));
    const decisions = planConversationNormalization(input, new Date());
    const changed = decisions.filter((decision) => decision.changed);
    const counts = changed.reduce<Record<string, number>>((acc, decision) => {
      const key = decision.reason ?? "counter";
      acc[key] = (acc[key] ?? 0) + 1;
      return acc;
    }, {});
    process.stdout.write(`conversation normalization targets: ${String(changed.length)} ${JSON.stringify(counts)}\n`);
    for (const decision of changed.slice(0, 20)) process.stdout.write(`${decision.id}\t${decision.reason ?? "counter"}\t${decision.status}\n`);
    if (!apply) { process.stdout.write("dry run\n"); return; }
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      for (const decision of changed) {
        await client.query(`UPDATE app.conversations SET outbound_turn_count=$2,burst_turn_count=$3,last_activity_at=$4,
          counterpart_subject_id=$5,burst_cooldown_until=$6,status=$7,abandoned_reason=$8,completed_at=$9,updated_at=now()
          WHERE id=$1`, [decision.id, decision.outboundTurnCount, decision.burstTurnCount, decision.lastActivityAt,
          decision.counterpartSubjectId, decision.burstCooldownUntil, decision.status, decision.abandonedReason, decision.completedAt]);
      }
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
    process.stdout.write(`applied ${String(changed.length)}\n`);
  } finally {
    await pool.end();
  }
}

await main();
