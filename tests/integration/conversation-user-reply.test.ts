import { afterAll, describe, expect, it, vi } from "vitest";

import { AgentRuntime } from "../../src/application/agent-runtime.js";
import { PostgresConversationRepository } from "../../src/infrastructure/persistence/postgres-conversation-repository.js";
import { PostgresRuntimePersistence } from "../../src/infrastructure/persistence/postgres-runtime-persistence.js";
import { createRuntimeDatabase } from "../../src/infrastructure/persistence/runtime-database.js";
import { SequenceIdGenerator } from "../../src/infrastructure/system.js";
import { agentCoreInputFixture, fixtureInstant } from "../../src/testing/contract-fixtures.js";
import { createIntegrationDatabase, integrationDatabaseConfigured } from "../support/integration-database.js";

const describeDatabase = integrationDatabaseConfigured() ? describe : describe.skip;

const runtimeFor = (agentId: string, pool: Parameters<typeof createRuntimeDatabase>[0], key: string) => {
  const input = agentCoreInputFixture();
  input.run = { runId: `${key}-run`, eventId: `${key}-event`, agentId, occurredAt: fixtureInstant };
  input.currentSelf = { ...input.currentSelf, agentId, version: 1 };
  input.state = { ...input.state, agentId, concerns: [] };
  const persistence = new PostgresRuntimePersistence(createRuntimeDatabase(pool), () => Promise.resolve(input), new SequenceIdGenerator([]), () => new Date(fixtureInstant));
  const run = vi.fn().mockResolvedValue({ output: { desire: { focus: "返信", intention: "express" }, action: { type: "respond", content: "返信" } }, toolExecutions: [] });
  const runtime = new AgentRuntime({ destination: agentId, defaultOutputDestination: "terminal", queue: { publish: () => Promise.resolve(), subscribe: () => Promise.resolve() }, harness: { run }, persistence, ids: new SequenceIdGenerator([`${key}-outbox`]), now: () => new Date(fixtureInstant), peerConversationMaxActive: 3 });
  return { run, runtime };
};

const humanReply = (eventId: string, agentId: string, messageId: string, referencedMessageId: string) => ({
  id: eventId, agentId, kind: "message-received" as const, occurredAt: fixtureInstant,
  payload: { text: "userの返信", senderKind: "human" as const, addressing: "direct" as const, subjectId: "user-main", sourceType: "discord", sourceId: "channel", replyContext: { channelId: "channel", messageId, referencedMessageId } }
});

describeDatabase("human reply to Conversation messages", () => {
  const database = createIntegrationDatabase();
  afterAll(async () => { await database.close(); });

  it("CT-11, AC-33, FR-125: starts user-botA and user-botB Conversations at the replied-to messages", async () => {
    await database.prepare();
    const pool = database.pool;
    const now = new Date(fixtureInstant);
    const at = (offsetMs: number) => new Date(now.getTime() + offsetMs);
    await pool.query("INSERT INTO app.agent_families(id,name) VALUES ('reply-family','Reply')");
    await pool.query("INSERT INTO app.agents(id,family_id) VALUES ('reply-a','reply-family'),('reply-b','reply-family')");
    await pool.query("INSERT INTO app.agent_states(agent_id,version) VALUES ('reply-a',1),('reply-b',1)");
    await pool.query("INSERT INTO app.messages(message_id,sender_id,created_at) VALUES ('reply-a1','reply-a',$1),('reply-b1','reply-b',$2),('reply-a2','reply-a',$3),('reply-b3','reply-b',$4)", [at(-4000), at(-3000), at(-2000), at(-1000)]);
    await pool.query("INSERT INTO app.message_relations(child_message_id,parent_message_id) VALUES ('reply-b1','reply-a1'),('reply-a2','reply-b1'),('reply-b3','reply-a2')");
    await pool.query("INSERT INTO app.conversations(id,agent_id,status,thread_key,counterpart_subject_id,root_message_id,last_activity_at,updated_at) VALUES ('reply-a:pair','reply-a','active','discord:channel','reply-b','reply-a1',$1,$1),('reply-b:pair','reply-b','active','discord:channel','reply-a','reply-a1',$1,$1)", [now]);
    await pool.query("INSERT INTO app.conversation_messages(conversation_id,message_id) VALUES ('reply-a:pair','reply-a1'),('reply-a:pair','reply-b1'),('reply-a:pair','reply-a2'),('reply-a:pair','reply-b3'),('reply-b:pair','reply-a1'),('reply-b:pair','reply-b1'),('reply-b:pair','reply-a2'),('reply-b:pair','reply-b3')");

    const a = runtimeFor("reply-a", pool, "reply-a");
    const b = runtimeFor("reply-b", pool, "reply-b");
    const aAction = await a.runtime.process(humanReply("reply-a-event", "reply-a", "reply-user-a", "reply-a2"), new AbortController().signal);
    const bAction = await b.runtime.process(humanReply("reply-b-event", "reply-b", "reply-user-b", "reply-b3"), new AbortController().signal);

    expect(aAction).toMatchObject({ type: "respond" });
    expect(bAction).toMatchObject({ type: "respond" });
    expect(a.run).toHaveBeenCalledTimes(1);
    expect(b.run).toHaveBeenCalledTimes(1);
    expect((await pool.query<{ status: string; root_message_id: string | null }>("SELECT status,root_message_id FROM app.conversations WHERE agent_id='reply-a' AND counterpart_subject_id='user-main'")).rows).toEqual([{ status: "active", root_message_id: "reply-a2" }]);
    expect((await pool.query<{ status: string; root_message_id: string | null }>("SELECT status,root_message_id FROM app.conversations WHERE agent_id='reply-b' AND counterpart_subject_id='user-main'")).rows).toEqual([{ status: "active", root_message_id: "reply-b3" }]);
    expect((await pool.query<{ status: string }>("SELECT status FROM app.conversations WHERE id IN ('reply-a:pair','reply-b:pair') ORDER BY id")).rows).toEqual([{ status: "active" }, { status: "active" }]);
  });

  it("CT-11, AC-33, FR-125: starts a user-bot Conversation from an inactive bot-bot Conversation without changing the source status", async () => {
    await database.prepare();
    const pool = database.pool;
    const now = new Date(fixtureInstant);
    const at = (offsetMs: number) => new Date(now.getTime() + offsetMs);
    await pool.query("INSERT INTO app.agent_families(id,name) VALUES ('inactive-reply-family','Inactive reply')");
    await pool.query("INSERT INTO app.agents(id,family_id) VALUES ('inactive-reply-a','inactive-reply-family'),('inactive-reply-b','inactive-reply-family')");
    await pool.query("INSERT INTO app.agent_states(agent_id,version) VALUES ('inactive-reply-a',1)");
    await pool.query("INSERT INTO app.messages(message_id,sender_id,created_at) VALUES ('inactive-reply-a1','inactive-reply-a',$1),('inactive-reply-b1','inactive-reply-b',$2)", [at(-2000), at(-1000)]);
    await pool.query("INSERT INTO app.conversations(id,agent_id,status,thread_key,counterpart_subject_id,root_message_id,last_activity_at,updated_at) VALUES ('inactive-reply-a:pair','inactive-reply-a','inactive','discord:channel','inactive-reply-b','inactive-reply-a1',$1,$1)", [now]);
    await pool.query("INSERT INTO app.conversation_messages(conversation_id,message_id) VALUES ('inactive-reply-a:pair','inactive-reply-a1'),('inactive-reply-a:pair','inactive-reply-b1')");
    const { runtime, run } = runtimeFor("inactive-reply-a", pool, "inactive-reply-a");

    const action = await runtime.process(humanReply("inactive-reply-event", "inactive-reply-a", "inactive-reply-user", "inactive-reply-a1"), new AbortController().signal);

    expect(action).toMatchObject({ type: "respond" });
    expect(run).toHaveBeenCalledTimes(1);
    expect((await pool.query<{ id: string; status: string }>("SELECT id,status FROM app.conversations WHERE id='inactive-reply-a:pair'")).rows).toEqual([{ id: "inactive-reply-a:pair", status: "inactive" }]);
    expect((await pool.query<{ status: string; root_message_id: string | null }>("SELECT status,root_message_id FROM app.conversations WHERE agent_id='inactive-reply-a' AND counterpart_subject_id='user-main'")).rows).toEqual([{ status: "active", root_message_id: "inactive-reply-a1" }]);
  });

  it("CT-10, AC-33, FR-125: continues a human participant Conversation from a non-last message and reactivates it", async () => {
    for (const initialStatus of ["active", "inactive"] as const) {
      await database.prepare();
      const pool = database.pool;
      const now = new Date(fixtureInstant);
      const at = (offsetMs: number) => new Date(now.getTime() + offsetMs);
      await pool.query("INSERT INTO app.agent_families(id,name) VALUES ('continue-family','Continue')");
      await pool.query("INSERT INTO app.agents(id,family_id) VALUES ('continue-a','continue-family')");
      await pool.query("INSERT INTO app.agent_states(agent_id,version) VALUES ('continue-a',1)");
      await pool.query("INSERT INTO app.messages(message_id,sender_id,created_at) VALUES ('continue-u1','user-main',$1),('continue-a1','continue-a',$2),('continue-u2','user-main',$3),('continue-a2','continue-a',$4)", [at(-4000), at(-3000), at(-2000), at(-1000)]);
      await pool.query("INSERT INTO app.conversations(id,agent_id,status,thread_key,counterpart_subject_id,root_message_id,last_activity_at,updated_at) VALUES ('continue-a:user','continue-a',$1,'discord:channel','user-main','continue-u1',$2,$2)", [initialStatus, now]);
      await pool.query("INSERT INTO app.conversation_messages(conversation_id,message_id) VALUES ('continue-a:user','continue-u1'),('continue-a:user','continue-a1'),('continue-a:user','continue-u2'),('continue-a:user','continue-a2')");
      const { runtime, run } = runtimeFor("continue-a", pool, `continue-${initialStatus}`);

      const action = await runtime.process(humanReply(`continue-${initialStatus}-event`, "continue-a", `continue-${initialStatus}-user`, "continue-u1"), new AbortController().signal);

      expect(action).toMatchObject({ type: "respond" });
      expect(run).toHaveBeenCalledTimes(1);
      expect((await pool.query<{ id: string; status: string; root_message_id: string | null }>("SELECT id,status,root_message_id FROM app.conversations WHERE agent_id='continue-a'")).rows).toEqual([{ id: "continue-a:user", status: "active", root_message_id: "continue-u1" }]);
      expect((await pool.query<{ count: number }>("SELECT count(*)::int AS count FROM app.outbox_messages WHERE agent_id='continue-a'")).rows).toEqual([{ count: 1 }]);
    }
  });

  it("FR-94, FR-125: resolves inactive and human-authored Conversation targets for human replies", async () => {
    await database.prepare();
    const pool = database.pool;
    const now = new Date(fixtureInstant);
    const at = (offsetMs: number) => new Date(now.getTime() + offsetMs);
    await pool.query("INSERT INTO app.agent_families(id,name) VALUES ('resolve-family','Resolve')");
    await pool.query("INSERT INTO app.agents(id,family_id) VALUES ('resolve-a','resolve-family'),('resolve-b','resolve-family')");
    await pool.query("INSERT INTO app.agent_states(agent_id,version) VALUES ('resolve-a',1)");
    await pool.query("INSERT INTO app.messages(message_id,sender_id,created_at) VALUES ('resolve-human-message','user-main',$1),('resolve-agent-message','resolve-a',$2),('resolve-foreign-message','user-main',$2)", [at(-2000), at(-1000)]);
    await pool.query("INSERT INTO app.conversations(id,agent_id,status,thread_key,counterpart_subject_id,root_message_id,last_activity_at,updated_at) VALUES ('resolve-a:user','resolve-a','inactive','discord:channel','user-main','resolve-human-message',$1,$1)", [now]);
    await pool.query("INSERT INTO app.conversation_messages(conversation_id,message_id) VALUES ('resolve-a:user','resolve-human-message'),('resolve-a:user','resolve-agent-message')");
    await pool.query("INSERT INTO app.message_processing(agent_id,message_id,correlation_id) VALUES ('resolve-a','resolve-human-message','resolve-correlation'),('resolve-a','resolve-agent-message','resolve-correlation')");
    await pool.query("INSERT INTO app.conversations(id,agent_id,status,thread_key,counterpart_subject_id,root_message_id,last_activity_at,updated_at) VALUES ('resolve-b:user','resolve-b','active','discord:channel','user-main','resolve-foreign-message',$1,$1)", [now]);
    await pool.query("INSERT INTO app.conversation_messages(conversation_id,message_id) VALUES ('resolve-b:user','resolve-foreign-message')");
    await pool.query("INSERT INTO app.message_processing(agent_id,message_id,correlation_id) VALUES ('resolve-a','resolve-foreign-message','resolve-foreign-correlation')");
    const repository = new PostgresConversationRepository(createRuntimeDatabase(pool));

    await expect(repository.resolve("resolve-a", "resolve-human-message")).resolves.toBeUndefined();
    await expect(repository.resolve("resolve-a", "resolve-agent-message")).resolves.toBeUndefined();
    await expect(repository.resolve("resolve-a", "resolve-human-message", true)).resolves.toEqual({ correlationId: "resolve-correlation", conversationId: "resolve-a:user" });
    await expect(repository.resolve("resolve-a", "resolve-agent-message", true)).resolves.toEqual({ correlationId: "resolve-correlation", conversationId: "resolve-a:user" });
    await expect(repository.resolve("resolve-a", "resolve-foreign-message", true)).resolves.toBeUndefined();
  });
});
