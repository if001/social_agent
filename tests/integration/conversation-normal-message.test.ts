import { afterAll, describe, expect, it, vi } from "vitest";

import { AgentRuntime } from "../../src/application/agent-runtime.js";
import { PostgresConversationRepository } from "../../src/infrastructure/persistence/postgres-conversation-repository.js";
import { PostgresRuntimePersistence } from "../../src/infrastructure/persistence/postgres-runtime-persistence.js";
import { createRuntimeDatabase } from "../../src/infrastructure/persistence/runtime-database.js";
import { SequenceIdGenerator } from "../../src/infrastructure/system.js";
import { agentCoreInputFixture, fixtureInstant } from "../../src/testing/contract-fixtures.js";
import { createIntegrationDatabase, integrationDatabaseConfigured } from "../support/integration-database.js";

const describeDatabase = integrationDatabaseConfigured() ? describe : describe.skip;

const fixtureInput = (agentId: string) => {
  const input = agentCoreInputFixture();
  input.run = { runId: `${agentId}-run`, eventId: `${agentId}-event`, agentId, occurredAt: fixtureInstant };
  input.currentSelf = { ...input.currentSelf, agentId, version: 1 };
  input.state = { ...input.state, agentId, concerns: [] };
  return input;
};

const runtimeFor = (agentId: string, pool: Parameters<typeof createRuntimeDatabase>[0]) => {
  const input = fixtureInput(agentId);
  const persistence = new PostgresRuntimePersistence(createRuntimeDatabase(pool), () => Promise.resolve(input), new SequenceIdGenerator([]), () => new Date(fixtureInstant));
  const run = vi.fn().mockResolvedValue({ output: { desire: { focus: "返信", intention: "express" }, action: { type: "respond", content: "返信" } }, toolExecutions: [] });
  return {
    persistence,
    run,
    runtime: new AgentRuntime({ destination: agentId, defaultOutputDestination: "terminal", queue: { publish: () => Promise.resolve(), subscribe: () => Promise.resolve() }, harness: { run }, persistence, ids: new SequenceIdGenerator([`${agentId}-outbox`]), now: () => new Date(fixtureInstant), peerConversationMaxActive: 1 })
  };
};

const expectOutboundReplyLinked = async (pool: Parameters<typeof createRuntimeDatabase>[0], agentId: string, responseMessageId: string, expectedParent: string, expectedConversationMessages: readonly string[]) => {
  const outbox = await pool.query<{ envelope: { correlationId?: string; payload?: { replyContext?: { messageId?: string } } } }>("SELECT envelope FROM app.outbox_messages WHERE agent_id=$1 ORDER BY created_at LIMIT 1", [agentId]);
  const envelope = outbox.rows[0]?.envelope;
  const correlationId = envelope?.correlationId;
  const parentExternalMessageId = envelope?.payload?.replyContext?.messageId;
  expect(typeof correlationId).toBe("string");
  expect(parentExternalMessageId).toBe(expectedParent);
  await new PostgresConversationRepository(createRuntimeDatabase(pool)).registerOutbound(agentId, responseMessageId, correlationId!, parentExternalMessageId);
  expect((await pool.query<{ parent_message_id: string }>("SELECT parent_message_id FROM app.message_relations WHERE child_message_id=$1", [responseMessageId])).rows).toEqual([{ parent_message_id: expectedParent }]);
  expect(new Set((await pool.query<{ message_id: string }>("SELECT message_id FROM app.conversation_messages WHERE conversation_id=(SELECT id FROM app.conversations WHERE agent_id=$1)", [agentId])).rows.map((row) => row.message_id))).toEqual(new Set(expectedConversationMessages));
};

describeDatabase("normal-message Conversation start", () => {
  const database = createIntegrationDatabase();
  afterAll(async () => { await database.close(); });

  it("CT-13, AC-38, FR-125: starts a user-bot Conversation when a user replies to the Agent's normal message", async () => {
    await database.prepare();
    const pool = database.pool;
    const agentId = "normal-user";
    await pool.query("INSERT INTO app.agent_families(id,name) VALUES ('normal-family','Normal')");
    await pool.query("INSERT INTO app.agents(id,family_id) VALUES ($1,'normal-family')", [agentId]);
    await pool.query("INSERT INTO app.agent_states(agent_id,version) VALUES ($1,1)", [agentId]);
    await pool.query("INSERT INTO app.messages(message_id,sender_id,created_at) VALUES ('normal-parent-message',$1,$2)", [agentId, fixtureInstant]);
    const { runtime, run } = runtimeFor(agentId, pool);

    const action = await runtime.process({ id: "normal-user-reply-event", agentId, kind: "message-received", occurredAt: fixtureInstant, payload: { text: "返信", senderKind: "human", addressing: "direct", subjectId: "user-main", sourceType: "discord", sourceId: "channel", replyContext: { channelId: "channel", messageId: "normal-user-reply", referencedMessageId: "normal-parent-message" } } }, new AbortController().signal);

    expect(action).toMatchObject({ type: "respond" });
    expect(run).toHaveBeenCalledTimes(1);
    expect((await pool.query<{ root_message_id: string; counterpart_subject_id: string; status: string }>("SELECT root_message_id,counterpart_subject_id,status FROM app.conversations WHERE agent_id=$1", [agentId])).rows).toEqual([{ root_message_id: "normal-parent-message", counterpart_subject_id: "user-main", status: "active" }]);
    expect((await pool.query<{ child_message_id: string }>("SELECT child_message_id FROM app.message_relations WHERE parent_message_id='normal-parent-message'")).rows).toEqual([{ child_message_id: "normal-user-reply" }]);
    expect((await pool.query<{ message_id: string }>("SELECT message_id FROM app.conversation_messages WHERE conversation_id=(SELECT id FROM app.conversations WHERE agent_id=$1) ORDER BY message_id", [agentId])).rows).toEqual([{ message_id: "normal-parent-message" }, { message_id: "normal-user-reply" }]);
    await expectOutboundReplyLinked(pool, agentId, "normal-user-response", "normal-user-reply", ["normal-parent-message", "normal-user-reply", "normal-user-response"]);
    expect((await pool.query<{ root_message_id: string }>("SELECT root_message_id FROM app.conversations WHERE agent_id=$1", [agentId])).rows).toEqual([{ root_message_id: "normal-parent-message" }]);
  });

  it("CT-14, AC-38, FR-125: starts a bot-bot Conversation when a bot replies to the Agent's normal message", async () => {
    await database.prepare();
    const pool = database.pool;
    const agentId = "normal-bot-parent";
    await pool.query("INSERT INTO app.agent_families(id,name) VALUES ('normal-family','Normal')");
    await pool.query("INSERT INTO app.agents(id,family_id) VALUES ($1,'normal-family')", [agentId]);
    await pool.query("INSERT INTO app.agent_states(agent_id,version) VALUES ($1,1)", [agentId]);
    await pool.query("INSERT INTO app.messages(message_id,sender_id,created_at) VALUES ('normal-parent-message',$1,$2)", [agentId, fixtureInstant]);
    const { runtime, run } = runtimeFor(agentId, pool);

    const action = await runtime.process({ id: "normal-bot-reply-event", agentId, kind: "message-received", occurredAt: fixtureInstant, payload: { text: "返信", senderKind: "peer", addressing: "direct", peerName: "peer", subjectId: "peer-agent", sourceType: "discord", sourceId: "channel", replyContext: { channelId: "channel", messageId: "normal-bot-reply", referencedMessageId: "normal-parent-message" } } }, new AbortController().signal);

    expect(action).toMatchObject({ type: "respond" });
    expect(run).toHaveBeenCalledTimes(1);
    expect((await pool.query<{ root_message_id: string; counterpart_subject_id: string; status: string }>("SELECT root_message_id,counterpart_subject_id,status FROM app.conversations WHERE agent_id=$1", [agentId])).rows).toEqual([{ root_message_id: "normal-parent-message", counterpart_subject_id: "peer-agent", status: "active" }]);
    expect((await pool.query<{ child_message_id: string }>("SELECT child_message_id FROM app.message_relations WHERE parent_message_id='normal-parent-message'")).rows).toEqual([{ child_message_id: "normal-bot-reply" }]);
    await expectOutboundReplyLinked(pool, agentId, "normal-bot-parent-response", "normal-bot-reply", ["normal-parent-message", "normal-bot-reply", "normal-bot-parent-response"]);
  });

  it("AC-38, FR-125: starts a user-bot Conversation when a bot replies to a user normal message", async () => {
    await database.prepare();
    const pool = database.pool;
    const agentId = "normal-to-user";
    await pool.query("INSERT INTO app.agent_families(id,name) VALUES ('normal-family','Normal')");
    await pool.query("INSERT INTO app.agents(id,family_id) VALUES ($1,'normal-family')", [agentId]);
    await pool.query("INSERT INTO app.agent_states(agent_id,version) VALUES ($1,1)", [agentId]);
    const { runtime } = runtimeFor(agentId, pool);

    await runtime.process({ id: "normal-user-event", agentId, kind: "message-received", occurredAt: fixtureInstant, payload: { text: "通常メッセージ", senderKind: "human", addressing: "direct", subjectId: "user-main", sourceType: "discord", sourceId: "channel", replyContext: { channelId: "channel", messageId: "normal-user-message" } } }, new AbortController().signal);

    expect((await pool.query<{ root_message_id: string; counterpart_subject_id: string }>("SELECT root_message_id,counterpart_subject_id FROM app.conversations WHERE agent_id=$1", [agentId])).rows).toEqual([{ root_message_id: "normal-user-message", counterpart_subject_id: "user-main" }]);
    await expectOutboundReplyLinked(pool, agentId, "normal-user-bot-response", "normal-user-message", ["normal-user-message", "normal-user-bot-response"]);
  });

  it("CT-14, AC-38, FR-125: starts a bot-bot Conversation when a bot replies to a bot normal message", async () => {
    await database.prepare();
    const pool = database.pool;
    const agentId = "normal-to-bot";
    await pool.query("INSERT INTO app.agent_families(id,name) VALUES ('normal-family','Normal')");
    await pool.query("INSERT INTO app.agents(id,family_id) VALUES ($1,'normal-family')", [agentId]);
    await pool.query("INSERT INTO app.agent_states(agent_id,version) VALUES ($1,1)", [agentId]);
    const { runtime } = runtimeFor(agentId, pool);

    await runtime.process({ id: "normal-bot-event", agentId, kind: "message-received", occurredAt: fixtureInstant, payload: { text: "通常メッセージ", senderKind: "peer", addressing: "direct", peerName: "peer", subjectId: "peer-agent", sourceType: "discord", sourceId: "channel", replyContext: { channelId: "channel", messageId: "normal-bot-message" } } }, new AbortController().signal);

    expect((await pool.query<{ root_message_id: string; counterpart_subject_id: string }>("SELECT root_message_id,counterpart_subject_id FROM app.conversations WHERE agent_id=$1", [agentId])).rows).toEqual([{ root_message_id: "normal-bot-message", counterpart_subject_id: "peer-agent" }]);
    await expectOutboundReplyLinked(pool, agentId, "normal-bot-bot-response", "normal-bot-message", ["normal-bot-message", "normal-bot-bot-response"]);
  });

  it("CT-9, AC-33, FR-125: lets the other bot start its own Conversation after a bot replies to a normal message", async () => {
    await database.prepare();
    const pool = database.pool;
    const agentId = "ct9-a";
    const now = new Date(fixtureInstant);
    await pool.query("INSERT INTO app.agent_families(id,name) VALUES ('ct9-family','CT9')");
    await pool.query("INSERT INTO app.agents(id,family_id) VALUES ($1,'ct9-family'),('ct9-b','ct9-family')", [agentId]);
    await pool.query("INSERT INTO app.agent_states(agent_id,version) VALUES ($1,1)", [agentId]);
    await pool.query("INSERT INTO app.messages(message_id,sender_id,created_at) VALUES ('ct9-root',$1,$2),('ct9-reply','ct9-b',$3)", [agentId, now, new Date(now.getTime() + 1_000)]);
    await pool.query("INSERT INTO app.conversations(id,agent_id,status,thread_key,counterpart_subject_id,root_message_id,last_activity_at,updated_at) VALUES ('ct9-b:peer','ct9-b','active','discord:channel',$1,'ct9-root',$2,$2)", [agentId, now]);
    await pool.query("INSERT INTO app.conversation_messages(conversation_id,message_id) VALUES ('ct9-b:peer','ct9-root'),('ct9-b:peer','ct9-reply')");
    const { runtime, run } = runtimeFor(agentId, pool);

    const action = await runtime.process({ id: "ct9-next-reply", agentId, kind: "message-received", occurredAt: fixtureInstant, payload: { text: "次の発言", senderKind: "peer", addressing: "direct", peerName: "ct9-b", subjectId: "ct9-b", sourceType: "discord", sourceId: "channel", replyContext: { channelId: "channel", messageId: "ct9-next-reply", referencedMessageId: "ct9-root" } } }, new AbortController().signal);

    expect(action).toMatchObject({ type: "respond" });
    expect(run).toHaveBeenCalledTimes(1);
    expect((await pool.query<{ root_message_id: string; counterpart_subject_id: string; status: string }>("SELECT root_message_id,counterpart_subject_id,status FROM app.conversations WHERE agent_id=$1", [agentId])).rows).toEqual([{ root_message_id: "ct9-root", counterpart_subject_id: "ct9-b", status: "active" }]);
  });
});
