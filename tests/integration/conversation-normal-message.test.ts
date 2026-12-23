import { afterAll, describe, expect, it, vi } from "vitest";

import { AgentRuntime } from "../../src/application/agent-runtime.js";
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
  });

  it("CT-13, AC-38, FR-125: starts a bot-bot Conversation when a bot replies to the Agent's normal message", async () => {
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
  });

  it("CT-14, AC-38, FR-125: starts a user-bot Conversation when a bot replies to a user normal message", async () => {
    await database.prepare();
    const pool = database.pool;
    const agentId = "normal-to-user";
    await pool.query("INSERT INTO app.agent_families(id,name) VALUES ('normal-family','Normal')");
    await pool.query("INSERT INTO app.agents(id,family_id) VALUES ($1,'normal-family')", [agentId]);
    await pool.query("INSERT INTO app.agent_states(agent_id,version) VALUES ($1,1)", [agentId]);
    const { runtime } = runtimeFor(agentId, pool);

    await runtime.process({ id: "normal-user-event", agentId, kind: "message-received", occurredAt: fixtureInstant, payload: { text: "通常メッセージ", senderKind: "human", addressing: "direct", subjectId: "user-main", sourceType: "discord", sourceId: "channel", replyContext: { channelId: "channel", messageId: "normal-user-message" } } }, new AbortController().signal);

    expect((await pool.query<{ root_message_id: string; counterpart_subject_id: string }>("SELECT root_message_id,counterpart_subject_id FROM app.conversations WHERE agent_id=$1", [agentId])).rows).toEqual([{ root_message_id: "normal-user-message", counterpart_subject_id: "user-main" }]);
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
  });
});
