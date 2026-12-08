import { afterAll, describe, expect, it, vi } from "vitest";

import { AgentRuntime } from "../../src/application/agent-runtime.js";
import { PostgresRuntimePersistence } from "../../src/infrastructure/persistence/postgres-runtime-persistence.js";
import { createRuntimeDatabase } from "../../src/infrastructure/persistence/runtime-database.js";
import { SequenceIdGenerator } from "../../src/infrastructure/system.js";
import { agentCoreInputFixture, fixtureInstant } from "../../src/testing/contract-fixtures.js";
import { createIntegrationDatabase, integrationDatabaseConfigured } from "../support/integration-database.js";

const describeDatabase = integrationDatabaseConfigured() ? describe : describe.skip;

describeDatabase("peer conversation branch guard", () => {
  const database = createIntegrationDatabase();
  afterAll(async () => { await database.close(); });

  it("does not reply to a parent outside the active peer conversation", async () => {
    await database.prepare();
    const pool = database.pool;
    await pool.query("DELETE FROM app.outbox_messages WHERE agent_id='branch-a'");
    await pool.query("DELETE FROM app.conversation_messages WHERE agent_id='branch-a'");
    await pool.query("DELETE FROM app.conversations WHERE agent_id='branch-a'");
    await pool.query("INSERT INTO app.agent_families(id,name,shared_disposition,base_instruction) VALUES ('branch-family','Branch','Curious','Observe') ON CONFLICT DO NOTHING");
    await pool.query("INSERT INTO app.agents(id,family_id,identity,initial_disposition) VALUES ('branch-a','branch-family','Branch','Curious') ON CONFLICT DO NOTHING");
    await pool.query("INSERT INTO app.agent_states(agent_id,disposition,self_story,commitments,relationships,mood,version) VALUES ('branch-a','Curious','Story','[]','[]','calm',1) ON CONFLICT (agent_id) DO UPDATE SET version=1");
    await pool.query("INSERT INTO app.conversations(id,agent_id,goal,mode,status,thread_key,counterpart_subject_id,last_activity_at,updated_at) VALUES ('branch-a:active-peer','branch-a','active branch','inquiry','active','discord:channel','agent:b',$1,$1)", [fixtureInstant]);
    await pool.query("INSERT INTO app.conversation_messages(agent_id,external_message_id,parent_known,conversation_id,direction,created_at) VALUES ('branch-a','4',true,'branch-a:active-peer','inbound',$1)", [fixtureInstant]);

    const input = agentCoreInputFixture();
    input.run = { runId: "branch-run", eventId: "branch-event", agentId: "branch-a", occurredAt: fixtureInstant };
    input.currentSelf = { ...input.currentSelf, agentId: "branch-a", version: 1 };
    input.state = { ...input.state, agentId: "branch-a", concerns: [] };
    const persistence = new PostgresRuntimePersistence(createRuntimeDatabase(pool), () => Promise.resolve(input), new SequenceIdGenerator([]), () => new Date(fixtureInstant));
    const run = vi.fn().mockResolvedValue({ output: { desire: { focus: "返信", intention: "express" }, action: { type: "respond", content: "返信" } }, toolExecutions: [] });
    const runtime = new AgentRuntime({ destination: "branch-a", defaultOutputDestination: "terminal", queue: { publish: () => Promise.resolve(), subscribe: () => Promise.resolve() }, harness: { run }, persistence, ids: new SequenceIdGenerator(["branch-event", "branch-outbox"]), now: () => new Date(fixtureInstant), peerConversationMaxActive: 1 });

    const action = await runtime.process({ id: "branch-message", agentId: "branch-a", kind: "message-received", occurredAt: fixtureInstant, payload: { text: "8番への返信", senderKind: "peer", addressing: "observed", peerName: "b", subjectId: "agent:b", sourceType: "discord", sourceId: "channel", replyContext: { channelId: "channel", messageId: "8", referencedMessageId: "8" } } }, new AbortController().signal);

    expect(action).toMatchObject({ type: "no-external-action" });
    expect(run).not.toHaveBeenCalled();
    expect((await pool.query("SELECT 1 FROM app.conversations WHERE agent_id='branch-a' AND id<>'branch-a:active-peer'")).rowCount).toBe(0);
    expect((await pool.query("SELECT 1 FROM app.outbox_messages WHERE agent_id='branch-a'")).rowCount).toBe(0);
  });

  it("does not count user-bot conversations toward PEER_CONVERSATION_MAX_ACTIVE", async () => {
    await database.prepare();
    const pool = database.pool;
    await pool.query("INSERT INTO app.agent_families(id,name,shared_disposition,base_instruction) VALUES ('count-family','Count','Curious','Observe') ON CONFLICT DO NOTHING");
    await pool.query("INSERT INTO app.agents(id,family_id,identity,initial_disposition) VALUES ('count-a','count-family','Count','Curious') ON CONFLICT DO NOTHING");
    await pool.query("INSERT INTO app.agent_states(agent_id,disposition,self_story,commitments,relationships,mood,version) VALUES ('count-a','Curious','Story','[]','[]','calm',1) ON CONFLICT (agent_id) DO UPDATE SET version=1");
    await pool.query("DELETE FROM app.conversations WHERE agent_id='count-a'");
    await pool.query("INSERT INTO app.conversations(id,agent_id,goal,mode,status,thread_key,counterpart_subject_id,last_activity_at,updated_at) VALUES ('count-a:user-1','count-a','user 1','inquiry','active','discord:c1','user-main',$1,$1),('count-a:user-2','count-a','user 2','inquiry','active','discord:c2','user-main',$1,$1),('count-a:user-3','count-a','user 3','inquiry','active','discord:c3','user-main',$1,$1)", [fixtureInstant]);
    const persistence = new PostgresRuntimePersistence(createRuntimeDatabase(pool), () => Promise.resolve(agentCoreInputFixture()), new SequenceIdGenerator([]), () => new Date(fixtureInstant));
    await expect(persistence.activePeerConversationCount("count-a")).resolves.toBe(0);
    await pool.query("INSERT INTO app.conversations(id,agent_id,goal,mode,status,thread_key,counterpart_subject_id,last_activity_at,updated_at) VALUES ('count-a:peer-1','count-a','peer','inquiry','active','discord:c1','agent:b',$1,$1)", [fixtureInstant]);
    await expect(persistence.activePeerConversationCount("count-a")).resolves.toBe(1);
    await pool.query("DELETE FROM app.conversations WHERE agent_id='count-a'");
  });
});
