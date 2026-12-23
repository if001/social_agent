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

  it("CT-8, AC-33, FR-125: blocks a participant from branching at an earlier Conversation message", async () => {
    await database.prepare();
    const pool = database.pool;
    await pool.query("DELETE FROM app.outbox_messages WHERE agent_id='branch-a'");
    await pool.query("DELETE FROM app.conversation_messages WHERE conversation_id IN (SELECT id FROM app.conversations WHERE agent_id='branch-a')");
    await pool.query("DELETE FROM app.message_processing WHERE agent_id='branch-a'");
    await pool.query("DELETE FROM app.messages WHERE message_id IN ('4','5')");
    await pool.query("DELETE FROM app.conversations WHERE agent_id='branch-a'");
    await pool.query("INSERT INTO app.agent_families(id,name) VALUES ('branch-family','Branch') ON CONFLICT DO NOTHING");
    await pool.query("INSERT INTO app.agents(id,family_id) VALUES ('branch-a','branch-family') ON CONFLICT DO NOTHING");
    await pool.query("INSERT INTO app.agent_states(agent_id,version) VALUES ('branch-a',1) ON CONFLICT (agent_id) DO UPDATE SET version=1");
    await pool.query("INSERT INTO app.conversations(id,agent_id,status,thread_key,counterpart_subject_id,last_activity_at,updated_at) VALUES ('branch-a:active-peer','branch-a','active','discord:channel','b',$1,$1)", [fixtureInstant]);
    await pool.query("INSERT INTO app.messages(message_id,sender_id,created_at) VALUES ('4','b',$1),('5','b',$2) ON CONFLICT DO NOTHING", [fixtureInstant, new Date(new Date(fixtureInstant).getTime() + 1_000)]);
    await pool.query("INSERT INTO app.conversation_messages(conversation_id,message_id) VALUES ('branch-a:active-peer','4'),('branch-a:active-peer','5') ON CONFLICT DO NOTHING");

    const input = agentCoreInputFixture();
    input.run = { runId: "branch-run", eventId: "branch-event", agentId: "branch-a", occurredAt: fixtureInstant };
    input.currentSelf = { ...input.currentSelf, agentId: "branch-a", version: 1 };
    input.state = { ...input.state, agentId: "branch-a", concerns: [] };
    const persistence = new PostgresRuntimePersistence(createRuntimeDatabase(pool), () => Promise.resolve(input), new SequenceIdGenerator([]), () => new Date(fixtureInstant));
    const run = vi.fn().mockResolvedValue({ output: { desire: { focus: "返信", intention: "express" }, action: { type: "respond", content: "返信" } }, toolExecutions: [] });
    const runtime = new AgentRuntime({ destination: "branch-a", defaultOutputDestination: "terminal", queue: { publish: () => Promise.resolve(), subscribe: () => Promise.resolve() }, harness: { run }, persistence, ids: new SequenceIdGenerator(["branch-event", "branch-outbox"]), now: () => new Date(fixtureInstant), peerConversationMaxActive: 1 });

    const action = await runtime.process({ id: "branch-message", agentId: "branch-a", kind: "message-received", occurredAt: fixtureInstant, payload: { text: "8番への返信", senderKind: "peer", addressing: "observed", peerName: "b", subjectId: "b", sourceType: "discord", sourceId: "channel", replyContext: { channelId: "channel", messageId: "8", referencedMessageId: "4" } } }, new AbortController().signal);

    expect(action).toMatchObject({ type: "no-external-action" });
    expect(run).not.toHaveBeenCalled();
    expect((await pool.query("SELECT 1 FROM app.conversations WHERE agent_id='branch-a' AND id<>'branch-a:active-peer'")).rowCount).toBe(0);
    expect((await pool.query("SELECT 1 FROM app.outbox_messages WHERE agent_id='branch-a'")).rowCount).toBe(0);
  });

  it("AC-31, FR-125: does not count user-bot conversations toward PEER_CONVERSATION_MAX_ACTIVE", async () => {
    await database.prepare();
    const pool = database.pool;
    await pool.query("INSERT INTO app.agent_families(id,name) VALUES ('count-family','Count') ON CONFLICT DO NOTHING");
    await pool.query("INSERT INTO app.agents(id,family_id) VALUES ('count-a','count-family') ON CONFLICT DO NOTHING");
    await pool.query("INSERT INTO app.agent_states(agent_id,version) VALUES ('count-a',1) ON CONFLICT (agent_id) DO UPDATE SET version=1");
    await pool.query("DELETE FROM app.conversations WHERE agent_id='count-a'");
    await pool.query("INSERT INTO app.conversations(id,agent_id,status,thread_key,counterpart_subject_id,last_activity_at,updated_at) VALUES ('count-a:user-1','count-a','active','discord:c1','user-main',$1,$1),('count-a:user-2','count-a','active','discord:c2','user-main',$1,$1),('count-a:user-3','count-a','active','discord:c3','user-main',$1,$1)", [fixtureInstant]);
    const persistence = new PostgresRuntimePersistence(createRuntimeDatabase(pool), () => Promise.resolve(agentCoreInputFixture()), new SequenceIdGenerator([]), () => new Date(fixtureInstant));
    await expect(persistence.activePeerConversationCount("count-a")).resolves.toBe(0);
    await pool.query("INSERT INTO app.conversations(id,agent_id,status,thread_key,counterpart_subject_id,last_activity_at,updated_at) VALUES ('count-a:peer-1','count-a','active','discord:c1','b',$1,$1)", [fixtureInstant]);
    await expect(persistence.activePeerConversationCount("count-a")).resolves.toBe(1);
    await pool.query("DELETE FROM app.conversations WHERE agent_id='count-a'");
  });

  it("CT-10, AC-33, FR-125: blocks the CT-11h branch when the same pair already exists in the branch family", async () => {
    await database.prepare();
    const pool = database.pool;
    const now = new Date(fixtureInstant);
    const at = (offsetMs: number) => new Date(now.getTime() + offsetMs);
    await pool.query("INSERT INTO app.agent_families(id,name) VALUES ('lineage-family','Lineage')");
    await pool.query("INSERT INTO app.agents(id,family_id) VALUES ('lineage-b','lineage-family')");
    await pool.query("INSERT INTO app.agent_states(agent_id,version) VALUES ('lineage-b',1)");
    await pool.query("INSERT INTO app.messages(message_id,sender_id,created_at) VALUES ('lineage-a1','lineage-a',$1),('lineage-b1','lineage-b',$2),('lineage-a2','lineage-a',$3),('lineage-b2','lineage-b',$4),('lineage-u1','user-main',$5),('lineage-b3','lineage-b',$6)", [at(-5000), at(-4000), at(-3000), at(-2000), at(-1000), at(0)]);
    await pool.query("INSERT INTO app.message_relations(child_message_id,parent_message_id) VALUES ('lineage-b1','lineage-a1'),('lineage-a2','lineage-b1'),('lineage-b2','lineage-a2'),('lineage-u1','lineage-b2'),('lineage-b3','lineage-u1')");
    await pool.query("INSERT INTO app.conversations(id,agent_id,status,thread_key,counterpart_subject_id,root_message_id,last_activity_at,updated_at) VALUES ('lineage-b:ab','lineage-b','active','discord:channel','lineage-a','lineage-a1',$1,$1),('lineage-b:user','lineage-b','active','discord:channel','user-main','lineage-b2',$1,$1)", [now]);
    await pool.query("INSERT INTO app.conversation_messages(conversation_id,message_id) VALUES ('lineage-b:ab','lineage-a1'),('lineage-b:ab','lineage-b1'),('lineage-b:ab','lineage-a2'),('lineage-b:ab','lineage-b2'),('lineage-b:user','lineage-b2'),('lineage-b:user','lineage-u1'),('lineage-b:user','lineage-b3')");

    const input = agentCoreInputFixture();
    input.run = { runId: "lineage-run", eventId: "lineage-event", agentId: "lineage-b", occurredAt: fixtureInstant };
    input.currentSelf = { ...input.currentSelf, agentId: "lineage-b", version: 1 };
    input.state = { ...input.state, agentId: "lineage-b", concerns: [] };
    const persistence = new PostgresRuntimePersistence(createRuntimeDatabase(pool), () => Promise.resolve(input), new SequenceIdGenerator([]), () => now);
    const run = vi.fn().mockResolvedValue({ output: { desire: { focus: "返信", intention: "express" }, action: { type: "respond", content: "返信" } }, toolExecutions: [] });
    const runtime = new AgentRuntime({ destination: "lineage-b", defaultOutputDestination: "terminal", queue: { publish: () => Promise.resolve(), subscribe: () => Promise.resolve() }, harness: { run }, persistence, ids: new SequenceIdGenerator(["lineage-event", "lineage-outbox"]), now: () => now, peerConversationMaxActive: 3 });

    const action = await runtime.process({ id: "lineage-message", agentId: "lineage-b", kind: "message-received", occurredAt: fixtureInstant, payload: { text: "同じpairへ戻る返信", senderKind: "peer", addressing: "direct", peerName: "lineage-a", subjectId: "lineage-a", sourceType: "discord", sourceId: "channel", replyContext: { channelId: "channel", messageId: "lineage-message", referencedMessageId: "lineage-b3" } } }, new AbortController().signal);

    expect(action).toMatchObject({ type: "no-external-action" });
    expect(run).not.toHaveBeenCalled();
    expect((await pool.query<{ id: string }>("SELECT id FROM app.conversations WHERE agent_id='lineage-b' ORDER BY id")).rows).toEqual([{ id: "lineage-b:ab" }, { id: "lineage-b:user" }]);
    expect((await pool.query("SELECT 1 FROM app.outbox_messages WHERE agent_id='lineage-b'")).rowCount).toBe(0);
  });
});
