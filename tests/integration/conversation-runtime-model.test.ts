import { afterAll, describe, expect, it } from "vitest";

import { PostgresRuntimePersistence } from "../../src/infrastructure/persistence/postgres-runtime-persistence.js";
import { createRuntimeDatabase } from "../../src/infrastructure/persistence/runtime-database.js";
import { SequenceIdGenerator } from "../../src/infrastructure/system.js";
import { agentCoreInputFixture } from "../../src/testing/contract-fixtures.js";
import { createIntegrationDatabase, integrationDatabaseConfigured } from "../support/integration-database.js";

const describeDatabase = integrationDatabaseConfigured() ? describe : describe.skip;

describeDatabase("conversation runtime model", () => {
  const database = createIntegrationDatabase();
  afterAll(async () => { await database.close(); });

  it("AC-33, FR-125: resolves the target Conversation and last message for participant and third-party replies", async () => {
    await database.prepare();
    const now = new Date("2026-01-01T00:00:00.000Z");
    await database.pool.query("INSERT INTO app.agent_families(id,name) VALUES ('runtime-family','Runtime')");
    await database.pool.query("INSERT INTO app.agents(id,family_id) VALUES ('a','runtime-family'),('b','runtime-family'),('c','runtime-family')");
    await database.pool.query("INSERT INTO app.conversations(id,agent_id,status,thread_key,counterpart_subject_id,last_activity_at,updated_at) VALUES ('a:pair','a','active','discord:channel','b',$1,$1),('a:old','a','inactive','discord:channel','b',$1,$1)", [now]);
    await database.pool.query("INSERT INTO app.messages(message_id,sender_id,created_at) VALUES ('pair-last','b',$1),('pair-mid','a',$2),('old-message','b',$2)", [new Date(now.getTime() + 1_000), now]);
    await database.pool.query("INSERT INTO app.conversation_messages(conversation_id,message_id) VALUES ('a:pair','pair-last'),('a:pair','pair-mid'),('a:old','old-message')");
    await database.pool.query("INSERT INTO app.message_processing(agent_id,message_id,correlation_id) VALUES ('a','pair-last','pair'),('a','pair-mid','pair'),('a','old-message','old')");
    await database.pool.query("INSERT INTO app.message_relations(child_message_id,parent_message_id) VALUES ('pair-last','pair-mid')");

    const persistence = new PostgresRuntimePersistence(createRuntimeDatabase(database.pool), () => Promise.resolve(agentCoreInputFixture()), new SequenceIdGenerator([]), () => now);
    await expect(persistence.conversationByExternalMessage("a", "pair-last", "b")).resolves.toEqual({ id: "a:pair", status: "active", ownerAgentId: "a", counterpartSubjectId: "b", lastMessageId: "pair-last", lastMessageSenderId: "b" });
    await expect(persistence.conversationByExternalMessage("a", "pair-mid", "b")).resolves.toEqual({ id: "a:pair", status: "active", ownerAgentId: "a", counterpartSubjectId: "b", lastMessageId: "pair-last", lastMessageSenderId: "b" });
    await expect(persistence.conversationByExternalMessage("a", "pair-last", "c")).resolves.toEqual({ id: "a:pair", status: "active", ownerAgentId: "a", counterpartSubjectId: "b", lastMessageId: "pair-last", lastMessageSenderId: "b" });
    await expect(persistence.conversationByExternalMessage("a", "old-message", "b")).resolves.toEqual({ id: "a:old", status: "inactive", ownerAgentId: "a", counterpartSubjectId: "b", lastMessageId: "old-message", lastMessageSenderId: "b" });
  });

  it("AC-32, FR-126: includes only Conversations whose next speaker is this Agent and reports the last message sender/content", async () => {
    await database.prepare();
    const now = new Date("2026-01-01T00:00:00.000Z");
    await database.pool.query("INSERT INTO app.agent_families(id,name) VALUES ('resume-family','Resume')");
    await database.pool.query("INSERT INTO app.agents(id,family_id) VALUES ('a','resume-family'),('b','resume-family')");
    await database.pool.query("INSERT INTO app.agent_states(agent_id,version) VALUES ('a',1)");
    await database.pool.query("INSERT INTO app.events(id,agent_id,kind,observation,source,status,occurred_at) VALUES ('resume-last-event','a','message-received','{\"summary\":\"続きがある\"}','test','completed',$1)", [now]);
    await database.pool.query("INSERT INTO app.messages(message_id,sender_id,created_at) VALUES ('resume-root','a',$1),('resume-last','b',$2),('other-root','a',$1),('other-last','a',$2)", [now, new Date(now.getTime() + 1_000)]);
    await database.pool.query("INSERT INTO app.conversations(id,agent_id,status,thread_key,counterpart_subject_id,root_message_id,last_activity_at,updated_at) VALUES ('a:resume','a','active','discord:channel','b','resume-root',$1,$1),('a:other-active','a','active','discord:channel','b','other-root',$1,$1)", [now]);
    await database.pool.query("INSERT INTO app.message_relations(child_message_id,parent_message_id) VALUES ('resume-last','resume-root'),('other-last','other-root')");
    await database.pool.query("INSERT INTO app.conversation_messages(conversation_id,message_id) VALUES ('a:resume','resume-root'),('a:resume','resume-last'),('a:other-active','other-root'),('a:other-active','other-last')");
    await database.pool.query("INSERT INTO app.message_processing(agent_id,message_id,event_id,correlation_id) VALUES ('a','resume-root',NULL,'resume'),('a','resume-last','resume-last-event','resume'),('a','other-root',NULL,'other'),('a','other-last',NULL,'other')");

    const persistence = new PostgresRuntimePersistence(createRuntimeDatabase(database.pool), () => Promise.resolve(agentCoreInputFixture()), new SequenceIdGenerator([]), () => now);
    const candidates = await persistence.resumableConversations({ id: "idle", agentId: "a", kind: "internal", occurredAt: now.toISOString(), payload: { targetKind: "idle" } });
    expect(candidates).toHaveLength(1);
    expect(candidates[0]).toMatchObject({ conversationId: "a:resume", peerAgentId: "b", replyTo: "resume-last", lastMessage: { sender: "counterpart", content: "続きがある" } });
  });

  it("CT-10, AC-33, FR-125: checks the same pair only for the current Agent inside Conversations connected by shared messages", async () => {
    await database.prepare();
    const now = new Date("2026-01-01T00:00:00.000Z");
    await database.pool.query("INSERT INTO app.agent_families(id,name) VALUES ('lineage-family','Lineage')");
    await database.pool.query("INSERT INTO app.agents(id,family_id) VALUES ('a','lineage-family'),('b','lineage-family')");
    await database.pool.query("INSERT INTO app.messages(message_id,sender_id,created_at) VALUES ('lineage-source-root','a',$1),('lineage-source-user','user-main',$2),('lineage-source-last','a',$3),('lineage-middle-root','c',$1),('lineage-middle-link','c',$2),('lineage-ancestor-link','a',$1),('lineage-independent-root','a',$1),('lineage-independent-last','b',$2),('lineage-other-root','a',$1),('lineage-other-last','c',$2)", [now, new Date(now.getTime() + 1_000), new Date(now.getTime() + 2_000)]);
    await database.pool.query("INSERT INTO app.conversations(id,agent_id,status,thread_key,counterpart_subject_id,root_message_id,last_activity_at,updated_at) VALUES ('a:source','a','active','discord:channel','user-main','lineage-source-root',$1,$1),('a:middle','a','active','discord:channel','c','lineage-source-root',$1,$1),('a:ancestor','a','active','discord:channel','b','lineage-middle-link',$1,$1),('a:independent','a','active','discord:channel','b','lineage-independent-root',$1,$1),('a:other','a','active','discord:channel','c','lineage-other-root',$1,$1),('b:foreign','b','active','discord:channel','a','lineage-other-root',$1,$1)", [now]);
    await database.pool.query("INSERT INTO app.conversation_messages(conversation_id,message_id) VALUES ('a:source','lineage-source-root'),('a:source','lineage-source-user'),('a:source','lineage-source-last'),('a:middle','lineage-source-root'),('a:middle','lineage-middle-root'),('a:middle','lineage-middle-link'),('a:ancestor','lineage-middle-link'),('a:ancestor','lineage-ancestor-link'),('b:foreign','lineage-other-root'),('a:independent','lineage-independent-root'),('a:independent','lineage-independent-last'),('a:other','lineage-other-root'),('a:other','lineage-other-last')");

    const persistence = new PostgresRuntimePersistence(createRuntimeDatabase(database.pool), () => Promise.resolve(agentCoreInputFixture()), new SequenceIdGenerator([]), () => now);
    await expect(persistence.conversationBranchContainsPair("a", "a:source", "b")).resolves.toBe(true);
    await expect(persistence.conversationBranchContainsPair("a", "a:other", "b")).resolves.toBe(false);
    await expect(persistence.conversationBranchContainsPair("b", "a:other", "a")).resolves.toBe(true);
    await expect(persistence.conversationBranchContainsPair("a", "a:source", "d")).resolves.toBe(false);
  });
});
