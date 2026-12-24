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

  it("CT-11h, AC-33, FR-125: allows a branch back to an ancestor pair through a different pair", async () => {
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

    expect(action).toMatchObject({ type: "respond" });
    expect(run).toHaveBeenCalledTimes(1);
    const created = (await pool.query<{ root_message_id: string | null; counterpart_subject_id: string | null; status: string }>("SELECT root_message_id,counterpart_subject_id,status FROM app.conversations WHERE agent_id='lineage-b' AND root_message_id='lineage-b3'")).rows;
    expect(created).toEqual([{ root_message_id: "lineage-b3", counterpart_subject_id: "lineage-a", status: "active" }]);
    expect((await pool.query("SELECT 1 FROM app.conversations WHERE id IN ('lineage-b:ab','lineage-b:user')")).rowCount).toBe(2);
  });

  it("CT-10, AC-33, FR-125: uses the last sender for the branch pair and blocks when this Agent is not a participant", async () => {
    await database.prepare();
    const pool = database.pool;
    const now = new Date(fixtureInstant);
    const at = (offsetMs: number) => new Date(now.getTime() + offsetMs);
    await pool.query("INSERT INTO app.agent_families(id,name) VALUES ('sender-family','Sender')");
    await pool.query("INSERT INTO app.agents(id,family_id) VALUES ('sender-a','sender-family')");
    await pool.query("INSERT INTO app.agent_states(agent_id,version) VALUES ('sender-a',1)");
    await pool.query("INSERT INTO app.messages(message_id,sender_id,created_at) VALUES ('sender-root','sender-a',$1),('sender-last','sender-b',$2)", [at(-2000), at(-1000)]);
    await pool.query("INSERT INTO app.conversations(id,agent_id,status,thread_key,counterpart_subject_id,root_message_id,last_activity_at,updated_at) VALUES ('sender-a:peer','sender-a','active','discord:channel','sender-b','sender-root',$1,$1)", [now]);
    await pool.query("INSERT INTO app.conversation_messages(conversation_id,message_id) VALUES ('sender-a:peer','sender-root'),('sender-a:peer','sender-last')");

    const input = agentCoreInputFixture();
    input.run = { runId: "sender-run", eventId: "sender-event", agentId: "sender-a", occurredAt: fixtureInstant };
    input.currentSelf = { ...input.currentSelf, agentId: "sender-a", version: 1 };
    input.state = { ...input.state, agentId: "sender-a", concerns: [] };
    const persistence = new PostgresRuntimePersistence(createRuntimeDatabase(pool), () => Promise.resolve(input), new SequenceIdGenerator([]), () => now);
    const run = vi.fn().mockResolvedValue({ output: { desire: { focus: "返信", intention: "express" }, action: { type: "respond", content: "返信" } }, toolExecutions: [] });
    const runtime = new AgentRuntime({ destination: "sender-a", defaultOutputDestination: "terminal", queue: { publish: () => Promise.resolve(), subscribe: () => Promise.resolve() }, harness: { run }, persistence, ids: new SequenceIdGenerator(["sender-event", "sender-outbox"]), now: () => now, peerConversationMaxActive: 3 });

    const action = await runtime.process({ id: "sender-message", agentId: "sender-a", kind: "message-received", occurredAt: fixtureInstant, payload: { text: "別のpairの返信", senderKind: "human", addressing: "direct", subjectId: "user-main", sourceType: "discord", sourceId: "channel", replyContext: { channelId: "channel", messageId: "sender-message", referencedMessageId: "sender-last" } } }, new AbortController().signal);

    expect(action).toMatchObject({ type: "no-external-action" });
    expect(run).not.toHaveBeenCalled();
    expect((await pool.query<{ id: string }>("SELECT id FROM app.conversations WHERE agent_id='sender-a' ORDER BY id")).rows).toEqual([{ id: "sender-a:peer" }]);
    expect((await pool.query("SELECT 1 FROM app.outbox_messages WHERE agent_id='sender-a'")).rowCount).toBe(0);
  });

  it("CT-10, AC-33, FR-125: allows a third-party branch when a separate Conversation has the same pair", async () => {
    await database.prepare();
    const pool = database.pool;
    const now = new Date(fixtureInstant);
    const at = (offsetMs: number) => new Date(now.getTime() + offsetMs);
    await pool.query("INSERT INTO app.agent_families(id,name) VALUES ('allow-family','Allow')");
    await pool.query("INSERT INTO app.agents(id,family_id) VALUES ('allow-a','allow-family')");
    await pool.query("INSERT INTO app.agent_states(agent_id,version) VALUES ('allow-a',1)");
    await pool.query("INSERT INTO app.messages(message_id,sender_id,created_at) VALUES ('allow-source-root','user-main',$1),('allow-source-last','allow-a',$2),('allow-independent-root','allow-a',$1),('allow-independent-last','allow-b',$2)", [at(-2000), at(-1000)]);
    await pool.query("INSERT INTO app.conversations(id,agent_id,status,thread_key,counterpart_subject_id,root_message_id,last_activity_at,updated_at) VALUES ('allow-a:user','allow-a','active','discord:channel','user-main','allow-source-root',$1,$1),('allow-a:independent','allow-a','active','discord:channel','allow-b','allow-independent-root',$1,$1)", [now]);
    await pool.query("INSERT INTO app.conversation_messages(conversation_id,message_id) VALUES ('allow-a:user','allow-source-root'),('allow-a:user','allow-source-last'),('allow-a:independent','allow-independent-root'),('allow-a:independent','allow-independent-last')");

    const input = agentCoreInputFixture();
    input.run = { runId: "allow-run", eventId: "allow-event", agentId: "allow-a", occurredAt: fixtureInstant };
    input.currentSelf = { ...input.currentSelf, agentId: "allow-a", version: 1 };
    input.state = { ...input.state, agentId: "allow-a", concerns: [] };
    const persistence = new PostgresRuntimePersistence(createRuntimeDatabase(pool), () => Promise.resolve(input), new SequenceIdGenerator([]), () => now);
    const run = vi.fn().mockResolvedValue({ output: { desire: { focus: "返信", intention: "express" }, action: { type: "respond", content: "返信" } }, toolExecutions: [] });
    const runtime = new AgentRuntime({ destination: "allow-a", defaultOutputDestination: "terminal", queue: { publish: () => Promise.resolve(), subscribe: () => Promise.resolve() }, harness: { run }, persistence, ids: new SequenceIdGenerator(["allow-outbox"]), now: () => now, peerConversationMaxActive: 3 });

    const action = await runtime.process({ id: "allow-branch-message", agentId: "allow-a", kind: "message-received", occurredAt: fixtureInstant, payload: { text: "独立したpairから戻る返信", senderKind: "peer", addressing: "direct", peerName: "allow-b", subjectId: "allow-b", sourceType: "discord", sourceId: "channel", replyContext: { channelId: "channel", messageId: "allow-branch-message", referencedMessageId: "allow-source-last" } } }, new AbortController().signal);

    expect(action).toMatchObject({ type: "respond" });
    expect(run).toHaveBeenCalledTimes(1);
    const rows = (await pool.query<{ id: string; root_message_id: string | null; counterpart_subject_id: string | null }>("SELECT id,root_message_id,counterpart_subject_id FROM app.conversations WHERE agent_id='allow-a' ORDER BY id")).rows;
    expect(rows).toHaveLength(3);
    expect(rows.filter((row) => row.root_message_id === "allow-source-last")).toEqual([expect.objectContaining({ counterpart_subject_id: "allow-b" })]);
    expect(rows.find((row) => row.id === "allow-a:independent")).toEqual(expect.objectContaining({ root_message_id: "allow-independent-root" }));
  });

  it("CT-11, AC-33, FR-125: starts the pair when the current Agent is the third party replying to another Agent's Conversation", async () => {
    await database.prepare();
    const pool = database.pool;
    const now = new Date(fixtureInstant);
    const at = (offsetMs: number) => new Date(now.getTime() + offsetMs);
    await pool.query("INSERT INTO app.agent_families(id,name) VALUES ('invite-family','Invite')");
    await pool.query("INSERT INTO app.agents(id,family_id) VALUES ('invite-a','invite-family'),('invite-b','invite-family')");
    await pool.query("INSERT INTO app.agent_states(agent_id,version) VALUES ('invite-b',1)");
    await pool.query("INSERT INTO app.messages(message_id,sender_id,created_at) VALUES ('invite-a1','invite-a',$1),('invite-u1','user-main',$2),('invite-a2','invite-a',$3),('invite-u3','user-main',$4)", [at(-4000), at(-3000), at(-2000), at(-1000)]);
    await pool.query("INSERT INTO app.message_relations(child_message_id,parent_message_id) VALUES ('invite-u1','invite-a1'),('invite-a2','invite-u1'),('invite-u3','invite-a2')");
    await pool.query("INSERT INTO app.conversations(id,agent_id,status,thread_key,counterpart_subject_id,root_message_id,last_activity_at,updated_at) VALUES ('invite-a:user','invite-a','active','discord:channel','user-main','invite-a1',$1,$1)", [now]);
    await pool.query("INSERT INTO app.conversation_messages(conversation_id,message_id) VALUES ('invite-a:user','invite-a1'),('invite-a:user','invite-u1'),('invite-a:user','invite-a2'),('invite-a:user','invite-u3')");

    const input = agentCoreInputFixture();
    input.run = { runId: "invite-run", eventId: "invite-event", agentId: "invite-b", occurredAt: fixtureInstant };
    input.currentSelf = { ...input.currentSelf, agentId: "invite-b", version: 1 };
    input.state = { ...input.state, agentId: "invite-b", concerns: [] };
    const persistence = new PostgresRuntimePersistence(createRuntimeDatabase(pool), () => Promise.resolve(input), new SequenceIdGenerator([]), () => now);
    const run = vi.fn().mockResolvedValue({ output: { desire: { focus: "返信", intention: "express" }, action: { type: "respond", content: "返信" } }, toolExecutions: [] });
    const runtime = new AgentRuntime({ destination: "invite-b", defaultOutputDestination: "terminal", queue: { publish: () => Promise.resolve(), subscribe: () => Promise.resolve() }, harness: { run }, persistence, ids: new SequenceIdGenerator(["invite-outbox"]), now: () => now, peerConversationMaxActive: 3 });

    const action = await runtime.process({ id: "invite-branch-message", agentId: "invite-b", kind: "message-received", occurredAt: fixtureInstant, payload: { text: "botBも参加する", senderKind: "human", addressing: "direct", subjectId: "user-main", sourceType: "discord", sourceId: "channel", replyContext: { channelId: "channel", messageId: "invite-branch-message", referencedMessageId: "invite-u3" } } }, new AbortController().signal);

    expect(action).toMatchObject({ type: "respond" });
    expect(run).toHaveBeenCalledTimes(1);
    expect((await pool.query<{ id: string; agent_id: string; counterpart_subject_id: string | null; root_message_id: string | null; status: string }>("SELECT id,agent_id,counterpart_subject_id,root_message_id,status FROM app.conversations ORDER BY id")).rows).toEqual([
      { id: "invite-a:user", agent_id: "invite-a", counterpart_subject_id: "user-main", root_message_id: "invite-a1", status: "active" },
      { id: "invite-b:internal:invite-branch-message", agent_id: "invite-b", counterpart_subject_id: "user-main", root_message_id: "invite-u3", status: "active" }
    ]);
    expect((await pool.query<{ conversation_id: string }>("SELECT conversation_id FROM app.conversation_messages WHERE message_id='invite-u3' ORDER BY conversation_id")).rows).toEqual([
      { conversation_id: "invite-a:user" },
      { conversation_id: "invite-b:internal:invite-branch-message" }
    ]);
  });

  it("CT-11, AC-33, FR-125: lets the last sender bot start its own Conversation after the third-party Agent opens the pair", async () => {
    await database.prepare();
    const pool = database.pool;
    const now = new Date(fixtureInstant);
    const at = (offsetMs: number) => new Date(now.getTime() + offsetMs);
    await pool.query("INSERT INTO app.agent_families(id,name) VALUES ('follow-family','Follow')");
    await pool.query("INSERT INTO app.agents(id,family_id) VALUES ('follow-a','follow-family'),('follow-s','follow-family'),('follow-t','follow-family')");
    await pool.query("INSERT INTO app.agent_states(agent_id,version) VALUES ('follow-s',1),('follow-t',1)");
    await pool.query("INSERT INTO app.messages(message_id,sender_id,created_at) VALUES ('follow-root','follow-a',$1),('follow-last','follow-s',$2)", [at(-2000), at(-1000)]);
    await pool.query("INSERT INTO app.conversations(id,agent_id,status,thread_key,counterpart_subject_id,root_message_id,last_activity_at,updated_at) VALUES ('follow-a:pair','follow-a','active','discord:channel','follow-s','follow-root',$1,$1)", [now]);
    await pool.query("INSERT INTO app.conversation_messages(conversation_id,message_id) VALUES ('follow-a:pair','follow-root'),('follow-a:pair','follow-last')");

    const tInput = agentCoreInputFixture();
    tInput.run = { runId: "follow-t-run", eventId: "follow-t-event", agentId: "follow-t", occurredAt: fixtureInstant };
    tInput.currentSelf = { ...tInput.currentSelf, agentId: "follow-t", version: 1 };
    tInput.state = { ...tInput.state, agentId: "follow-t", concerns: [] };
    const tPersistence = new PostgresRuntimePersistence(createRuntimeDatabase(pool), () => Promise.resolve(tInput), new SequenceIdGenerator([]), () => now);
    const tRun = vi.fn().mockResolvedValue({ output: { desire: { focus: "返信", intention: "express" }, action: { type: "respond", content: "返信" } }, toolExecutions: [] });
    const tRuntime = new AgentRuntime({ destination: "follow-t", defaultOutputDestination: "terminal", queue: { publish: () => Promise.resolve(), subscribe: () => Promise.resolve() }, harness: { run: tRun }, persistence: tPersistence, ids: new SequenceIdGenerator(["follow-t-out"]), now: () => now, peerConversationMaxActive: 3 });
    await tRuntime.process({ id: "follow-t-message", agentId: "follow-t", kind: "message-received", occurredAt: fixtureInstant, payload: { text: "参加する", senderKind: "peer", addressing: "direct", peerName: "follow-s", subjectId: "follow-s", sourceType: "discord", sourceId: "channel", replyContext: { channelId: "channel", messageId: "follow-t-message", referencedMessageId: "follow-last" } } }, new AbortController().signal);
    expect(tRun).toHaveBeenCalledTimes(1);
    expect((await pool.query<{ id: string }>("SELECT id FROM app.conversations WHERE agent_id='follow-t' AND counterpart_subject_id='follow-s' AND root_message_id='follow-last'")).rows).toHaveLength(1);

    const sInput = agentCoreInputFixture();
    sInput.run = { runId: "follow-s-run", eventId: "follow-s-event", agentId: "follow-s", occurredAt: fixtureInstant };
    sInput.currentSelf = { ...sInput.currentSelf, agentId: "follow-s", version: 1 };
    sInput.state = { ...sInput.state, agentId: "follow-s", concerns: [] };
    const sPersistence = new PostgresRuntimePersistence(createRuntimeDatabase(pool), () => Promise.resolve(sInput), new SequenceIdGenerator([]), () => now);
    const sRun = vi.fn().mockResolvedValue({ output: { desire: { focus: "返信", intention: "express" }, action: { type: "respond", content: "返信" } }, toolExecutions: [] });
    const sRuntime = new AgentRuntime({ destination: "follow-s", defaultOutputDestination: "terminal", queue: { publish: () => Promise.resolve(), subscribe: () => Promise.resolve() }, harness: { run: sRun }, persistence: sPersistence, ids: new SequenceIdGenerator(["follow-s-out"]), now: () => now, peerConversationMaxActive: 3 });

    const action = await sRuntime.process({ id: "follow-s-message", agentId: "follow-s", kind: "message-received", occurredAt: fixtureInstant, payload: { text: "次の発言", senderKind: "peer", addressing: "direct", peerName: "follow-t", subjectId: "follow-t", sourceType: "discord", sourceId: "channel", replyContext: { channelId: "channel", messageId: "follow-s-message", referencedMessageId: "follow-last" } } }, new AbortController().signal);

    expect(action).toMatchObject({ type: "respond" });
    expect(sRun).toHaveBeenCalledTimes(1);
    expect((await pool.query<{ id: string; root_message_id: string | null; counterpart_subject_id: string | null }>("SELECT id,root_message_id,counterpart_subject_id FROM app.conversations WHERE agent_id='follow-s' ORDER BY id")).rows).toEqual([
      { id: "follow-s:internal:follow-s-message", root_message_id: "follow-last", counterpart_subject_id: "follow-t" }
    ]);
  });

  it("CT-10, AC-33, FR-125: blocks a third-party reply to an earlier message of another Agent's Conversation", async () => {
    await database.prepare();
    const pool = database.pool;
    const now = new Date(fixtureInstant);
    await pool.query("INSERT INTO app.agent_families(id,name) VALUES ('foreign-family','Foreign')");
    await pool.query("INSERT INTO app.agents(id,family_id) VALUES ('foreign-a','foreign-family'),('foreign-b','foreign-family'),('foreign-c','foreign-family')");
    await pool.query("INSERT INTO app.agent_states(agent_id,version) VALUES ('foreign-a',1)");
    await pool.query("INSERT INTO app.messages(message_id,sender_id,created_at) VALUES ('foreign-m','foreign-a',$1),('foreign-n','foreign-b',$2)", [new Date(now.getTime() - 1000), now]);
    await pool.query("INSERT INTO app.conversations(id,agent_id,status,thread_key,counterpart_subject_id,root_message_id,last_activity_at,updated_at) VALUES ('foreign-b:pair','foreign-b','active','discord:channel','foreign-a','foreign-m',$1,$1)", [now]);
    await pool.query("INSERT INTO app.conversation_messages(conversation_id,message_id) VALUES ('foreign-b:pair','foreign-m'),('foreign-b:pair','foreign-n')");
    const input = agentCoreInputFixture();
    input.run = { runId: "foreign-run", eventId: "foreign-event", agentId: "foreign-a", occurredAt: fixtureInstant };
    input.currentSelf = { ...input.currentSelf, agentId: "foreign-a", version: 1 };
    input.state = { ...input.state, agentId: "foreign-a", concerns: [] };
    const persistence = new PostgresRuntimePersistence(createRuntimeDatabase(pool), () => Promise.resolve(input), new SequenceIdGenerator([]), () => now);
    const run = vi.fn().mockResolvedValue({ output: { desire: { focus: "返信", intention: "express" }, action: { type: "respond", content: "返信" } }, toolExecutions: [] });
    const runtime = new AgentRuntime({ destination: "foreign-a", defaultOutputDestination: "terminal", queue: { publish: () => Promise.resolve(), subscribe: () => Promise.resolve() }, harness: { run }, persistence, ids: new SequenceIdGenerator(["foreign-outbox"]), now: () => now, peerConversationMaxActive: 3 });

    const action = await runtime.process({ id: "foreign-a-message", agentId: "foreign-a", kind: "message-received", occurredAt: fixtureInstant, payload: { text: "過去への返信", senderKind: "peer", addressing: "direct", peerName: "foreign-c", subjectId: "foreign-c", sourceType: "discord", sourceId: "channel", replyContext: { channelId: "channel", messageId: "foreign-a-message", referencedMessageId: "foreign-m" } } }, new AbortController().signal);

    expect(action).toMatchObject({ type: "no-external-action" });
    expect(run).not.toHaveBeenCalled();
    expect((await pool.query<{ id: string }>("SELECT id FROM app.conversations ORDER BY id")).rows).toEqual([{ id: "foreign-b:pair" }]);
  });

  it("CT-10, AC-33, FR-125: blocks a third-party reply when the other Agent's Conversation with this Agent is inactive", async () => {
    await database.prepare();
    const pool = database.pool;
    const now = new Date(fixtureInstant);
    await pool.query("INSERT INTO app.agent_families(id,name) VALUES ('foreign-family','Foreign')");
    await pool.query("INSERT INTO app.agents(id,family_id) VALUES ('foreign-a','foreign-family'),('foreign-b','foreign-family'),('foreign-c','foreign-family')");
    await pool.query("INSERT INTO app.agent_states(agent_id,version) VALUES ('foreign-a',1)");
    await pool.query("INSERT INTO app.messages(message_id,sender_id,created_at) VALUES ('foreign-m','foreign-a',$1),('foreign-n','foreign-b',$2)", [new Date(now.getTime() - 1000), now]);
    await pool.query("INSERT INTO app.conversations(id,agent_id,status,thread_key,counterpart_subject_id,root_message_id,last_activity_at,updated_at) VALUES ('foreign-b:pair','foreign-b','inactive','discord:channel','foreign-a','foreign-m',$1,$1)", [now]);
    await pool.query("INSERT INTO app.conversation_messages(conversation_id,message_id) VALUES ('foreign-b:pair','foreign-m'),('foreign-b:pair','foreign-n')");
    const input = agentCoreInputFixture();
    input.run = { runId: "foreign-run", eventId: "foreign-event", agentId: "foreign-a", occurredAt: fixtureInstant };
    input.currentSelf = { ...input.currentSelf, agentId: "foreign-a", version: 1 };
    input.state = { ...input.state, agentId: "foreign-a", concerns: [] };
    const persistence = new PostgresRuntimePersistence(createRuntimeDatabase(pool), () => Promise.resolve(input), new SequenceIdGenerator([]), () => now);
    const run = vi.fn().mockResolvedValue({ output: { desire: { focus: "返信", intention: "express" }, action: { type: "respond", content: "返信" } }, toolExecutions: [] });
    const runtime = new AgentRuntime({ destination: "foreign-a", defaultOutputDestination: "terminal", queue: { publish: () => Promise.resolve(), subscribe: () => Promise.resolve() }, harness: { run }, persistence, ids: new SequenceIdGenerator(["foreign-outbox"]), now: () => now, peerConversationMaxActive: 3 });

    const action = await runtime.process({ id: "foreign-a-message", agentId: "foreign-a", kind: "message-received", occurredAt: fixtureInstant, payload: { text: "inactiveへの返信", senderKind: "peer", addressing: "direct", peerName: "foreign-c", subjectId: "foreign-c", sourceType: "discord", sourceId: "channel", replyContext: { channelId: "channel", messageId: "foreign-a-message", referencedMessageId: "foreign-m" } } }, new AbortController().signal);

    expect(action).toMatchObject({ type: "no-external-action" });
    expect(run).not.toHaveBeenCalled();
    expect((await pool.query<{ id: string }>("SELECT id FROM app.conversations ORDER BY id")).rows).toEqual([{ id: "foreign-b:pair" }]);
  });

  it("CT-11, AC-33, FR-125: lets a third party start a new pair from the last message sent by the current Agent in another Agent's Conversation", async () => {
    await database.prepare();
    const pool = database.pool;
    const now = new Date(fixtureInstant);
    const at = (offsetMs: number) => new Date(now.getTime() + offsetMs);
    await pool.query("INSERT INTO app.agent_families(id,name) VALUES ('foreign-family','Foreign')");
    await pool.query("INSERT INTO app.agents(id,family_id) VALUES ('foreign-a','foreign-family'),('foreign-b','foreign-family'),('foreign-c','foreign-family')");
    await pool.query("INSERT INTO app.agent_states(agent_id,version) VALUES ('foreign-a',1)");
    await pool.query("INSERT INTO app.messages(message_id,sender_id,created_at) VALUES ('foreign-root','foreign-b',$1),('foreign-last','foreign-a',$2)", [at(-1000), now]);
    await pool.query("INSERT INTO app.conversations(id,agent_id,status,thread_key,counterpart_subject_id,root_message_id,last_activity_at,updated_at) VALUES ('foreign-b:pair','foreign-b','active','discord:channel','foreign-a','foreign-root',$1,$1)", [now]);
    await pool.query("INSERT INTO app.conversation_messages(conversation_id,message_id) VALUES ('foreign-b:pair','foreign-root'),('foreign-b:pair','foreign-last')");
    const input = agentCoreInputFixture();
    input.run = { runId: "foreign-run", eventId: "foreign-event", agentId: "foreign-a", occurredAt: fixtureInstant };
    input.currentSelf = { ...input.currentSelf, agentId: "foreign-a", version: 1 };
    input.state = { ...input.state, agentId: "foreign-a", concerns: [] };
    const persistence = new PostgresRuntimePersistence(createRuntimeDatabase(pool), () => Promise.resolve(input), new SequenceIdGenerator([]), () => now);
    const run = vi.fn().mockResolvedValue({ output: { desire: { focus: "返信", intention: "express" }, action: { type: "respond", content: "返信" } }, toolExecutions: [] });
    const runtime = new AgentRuntime({ destination: "foreign-a", defaultOutputDestination: "terminal", queue: { publish: () => Promise.resolve(), subscribe: () => Promise.resolve() }, harness: { run }, persistence, ids: new SequenceIdGenerator(["foreign-outbox"]), now: () => now, peerConversationMaxActive: 3 });

    const action = await runtime.process({ id: "foreign-a-message", agentId: "foreign-a", kind: "message-received", occurredAt: fixtureInstant, payload: { text: "最後への第三者返信", senderKind: "peer", addressing: "direct", peerName: "foreign-c", subjectId: "foreign-c", sourceType: "discord", sourceId: "channel", replyContext: { channelId: "channel", messageId: "foreign-a-message", referencedMessageId: "foreign-last" } } }, new AbortController().signal);

    expect(action).toMatchObject({ type: "respond" });
    expect(run).toHaveBeenCalledTimes(1);
    expect((await pool.query<{ root_message_id: string | null; counterpart_subject_id: string | null; status: string }>("SELECT root_message_id,counterpart_subject_id,status FROM app.conversations WHERE agent_id='foreign-a'")).rows).toEqual([
      { root_message_id: "foreign-last", counterpart_subject_id: "foreign-c", status: "active" }
    ]);
  });

  it("CT-11, AC-33, FR-125: lets a mirror start when the current Agent already has a Conversation of the same pair", async () => {
    for (const status of ["active", "inactive"] as const) {
      await database.prepare();
      const pool = database.pool;
      const now = new Date(fixtureInstant);
      const at = (offsetMs: number) => new Date(now.getTime() + offsetMs);
      await pool.query("INSERT INTO app.agent_families(id,name) VALUES ('mirror-family','Mirror')");
      await pool.query("INSERT INTO app.agents(id,family_id) VALUES ('mirror-a','mirror-family'),('mirror-b','mirror-family')");
      await pool.query("INSERT INTO app.agent_states(agent_id,version) VALUES ('mirror-a',1)");
      await pool.query("INSERT INTO app.messages(message_id,sender_id,created_at) VALUES ('mirror-root','mirror-a',$1),('mirror-mid','mirror-b',$2),('mirror-old','mirror-a',$3),('mirror-m4','mirror-a',$4)", [at(-3000), at(-2000), at(-1000), at(0)]);
      await pool.query("INSERT INTO app.conversations(id,agent_id,status,thread_key,counterpart_subject_id,root_message_id,last_activity_at,updated_at) VALUES ('mirror-a:pair','mirror-a',$1,'discord:channel','mirror-b','mirror-root',$2,$2),('mirror-b:pair','mirror-b','active','discord:channel','mirror-a','mirror-root',$2,$2)", [status, now]);
      await pool.query("INSERT INTO app.conversation_messages(conversation_id,message_id) VALUES ('mirror-a:pair','mirror-root'),('mirror-a:pair','mirror-mid'),('mirror-a:pair','mirror-old'),('mirror-b:pair','mirror-root'),('mirror-b:pair','mirror-mid'),('mirror-b:pair','mirror-old'),('mirror-b:pair','mirror-m4')");

      const input = agentCoreInputFixture();
      input.run = { runId: "mirror-run", eventId: "mirror-event", agentId: "mirror-a", occurredAt: fixtureInstant };
      input.currentSelf = { ...input.currentSelf, agentId: "mirror-a", version: 1 };
      input.state = { ...input.state, agentId: "mirror-a", concerns: [] };
      const persistence = new PostgresRuntimePersistence(createRuntimeDatabase(pool), () => Promise.resolve(input), new SequenceIdGenerator([]), () => now);
      const run = vi.fn().mockResolvedValue({ output: { desire: { focus: "返信", intention: "express" }, action: { type: "respond", content: "返信" } }, toolExecutions: [] });
      const runtime = new AgentRuntime({ destination: "mirror-a", defaultOutputDestination: "terminal", queue: { publish: () => Promise.resolve(), subscribe: () => Promise.resolve() }, harness: { run }, persistence, ids: new SequenceIdGenerator(["mirror-outbox"]), now: () => now, peerConversationMaxActive: 3 });

      const action = await runtime.process({ id: "mirror-a-message", agentId: "mirror-a", kind: "message-received", occurredAt: fixtureInstant, payload: { text: "mirror開始の試行", senderKind: "peer", addressing: "direct", peerName: "mirror-b", subjectId: "mirror-b", sourceType: "discord", sourceId: "channel", replyContext: { channelId: "channel", messageId: "mirror-a-message", referencedMessageId: "mirror-m4" } } }, new AbortController().signal);

      expect(action).toMatchObject({ type: "respond" });
      expect(run).toHaveBeenCalledTimes(1);
      const rows = (await pool.query<{ id: string; status: string; root_message_id: string | null; counterpart_subject_id: string | null }>("SELECT id,status,root_message_id,counterpart_subject_id FROM app.conversations WHERE agent_id='mirror-a' ORDER BY id")).rows;
      expect(rows).toHaveLength(2);
      expect(rows.find((row) => row.id === "mirror-a:pair")).toEqual(expect.objectContaining({ id: "mirror-a:pair", status }));
      expect(rows.filter((row) => row.root_message_id === "mirror-m4")).toEqual([expect.objectContaining({ counterpart_subject_id: "mirror-b", status: "active" })]);
    }
  });
});
