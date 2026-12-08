import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { QueryResultRow } from "pg";

import { DebugUiRepository, type SqlQuery } from "../../src/debug-ui/repository.js";
import { createIntegrationDatabase, integrationDatabaseConfigured } from "../support/integration-database.js";

const describeDatabase = integrationDatabaseConfigured() ? describe : describe.skip;

describeDatabase("Debug UI repository", () => {
  const database = createIntegrationDatabase();
  const query: SqlQuery = async <T extends QueryResultRow>(sql: string, values: readonly unknown[] = []) => {
    const rows: unknown[] = (await database.pool.query(sql, [...values])).rows;
    return rows.map((row) => row as T);
  };
  const repository = new DebugUiRepository(query);

  beforeAll(async () => {
    await database.prepare();
    const role = (await database.pool.query<{ current_user: string }>("SELECT current_user")).rows[0]?.current_user;
    if (role !== undefined) await database.admin.query(`GRANT SELECT ON TABLE app.conversation_route_decisions TO ${JSON.stringify(role).replaceAll('"', '"')}`);
    const occurredAt = new Date("2026-11-28T00:00:00.000Z");
    await database.pool.query("INSERT INTO agent_families(id,name,shared_disposition,base_instruction) VALUES ('family','Family','Curious','Observe')");
    await database.pool.query("INSERT INTO agents(id,family_id,identity,initial_disposition) VALUES ('debug-agent','family','Debug','Curious')");
    await database.pool.query("INSERT INTO agent_states(agent_id,disposition,self_story,commitments,relationships,mood,version) VALUES ('debug-agent','Curious','Story','[]','[]','calm',1)");
    await database.pool.query("INSERT INTO events(id,agent_id,kind,observation,source,status,occurred_at) VALUES ('debug-event','debug-agent','user-message','{}','test','completed',$1)", [occurredAt]);
    await database.pool.query("INSERT INTO agent_runs(id,agent_id,event_id,input_state_version,started_at,finished_at) VALUES ('debug-run','debug-agent','debug-event',1,$1,$1)", [occurredAt]);
  });

  afterAll(async () => { await database.close(); });

  it("FR-94, NFR-12: attaches each Conversation Goal to the response message, not the inbound root", async () => {
    const at = new Date("2026-12-03T13:00:00.000Z");
    await database.pool.query("INSERT INTO conversations(id,agent_id,goal,mode,status,counterpart_subject_id,started_event_id,last_event_id,last_activity_at) VALUES ('debug-agent:goal-conversation','debug-agent','current goal','inquiry','active','agent:peer',NULL,NULL,$1)", [at]);
    await database.pool.query("INSERT INTO events(id,agent_id,kind,observation,source,status,occurred_at) VALUES ('goal-root','debug-agent','message-received','{\"summary\":\"root\"}','test','completed',$1),('goal-reply-1','debug-agent','message-received','{\"summary\":\"reply\"}','test','completed',$1)", [at]);
    await database.pool.query("INSERT INTO agent_runs(id,agent_id,event_id,input_state_version,started_at,finished_at) VALUES ('goal-run-1','debug-agent','goal-root',1,$1,$1),('goal-run-2','debug-agent','goal-reply-1',1,$1,$1)", [at]);
    await database.pool.query("INSERT INTO conversation_messages(agent_id,external_message_id,parent_known,conversation_id,direction,event_id,run_id,created_at) VALUES ('debug-agent','goal-message-root',true,'debug-agent:goal-conversation','inbound','goal-root',NULL,$1),('debug-agent','goal-message-reply-1',true,'debug-agent:goal-conversation','outbound','goal-root','goal-run-1',$1),('debug-agent','goal-message-reply-2',true,'debug-agent:goal-conversation','outbound','goal-reply-1','goal-run-2',$1)", [at]);
    await database.pool.query("INSERT INTO conversation_goal_compositions(event_id,agent_id,source,reason,goal,mode,model_calls,retrieval_count) VALUES ('goal-root','debug-agent','observed','root goal','goal for reply 1','inquiry',1,0),('goal-reply-1','debug-agent','observed','reply goal','goal for reply 2','inquiry',1,0)");
    const overview = await repository.getOverview("debug-agent");
    const messages = overview?.conversationMessages ?? [];
    expect(messages.find((message) => message.messageId === "goal-message-root")?.goal).toBeNull();
    expect(messages.find((message) => message.messageId === "goal-message-reply-1")?.goal).toBe("goal for reply 1");
    expect(messages.find((message) => message.messageId === "goal-message-reply-2")?.goal).toBe("goal for reply 2");
  });

  it("FR-94, NFR-12: aggregates SQL metrics for the selected Agent", async () => {
    const metrics = await repository.getMetrics("debug-agent", 30);
    expect(metrics?.windowDays).toBe(30);
    expect(metrics?.concern).toMatchObject({ active: 0, total: 0 });
    expect(metrics?.conversation).toMatchObject({ total: 1, active: 1, peer: 1, user: 0, activePeer: 1, activeUser: 0 });
    expect(metrics?.memory.total).toBe(0);
    expect(metrics?.autonomy.idle).toBe(0);
    expect(metrics?.autonomy).toMatchObject({ engage: 0, ignore: 0, engageRespond: 0, engageNoAction: 0 });
  });

  it("FR-116, NFR-11: reads overview and Event trace against the current database schema", async () => {
    const overview = await repository.getOverview("debug-agent");
    const trace = await repository.getEventTrace("debug-agent", "debug-event");
    expect(overview?.agent.id).toBe("debug-agent");
    expect(trace?.event.id).toBe("debug-event");
    expect(trace?.run?.id).toBe("debug-run");
  });
});
