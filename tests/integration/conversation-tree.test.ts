import { afterAll, describe, expect, it } from "vitest";
import type { QueryResultRow } from "pg";

import { DebugUiRepository, type SqlQuery } from "../../src/debug-ui/repository.js";
import { createIntegrationDatabase, integrationDatabaseConfigured } from "../support/integration-database.js";

const describeDatabase = integrationDatabaseConfigured() ? describe : describe.skip;

describeDatabase("Conversation Tree integration", () => {
  const database = createIntegrationDatabase();
  afterAll(async () => { await database.close(); });
  const query: SqlQuery = async <T extends QueryResultRow>(sql: string, values: readonly unknown[] = []) => {
    const rows: unknown[] = (await database.pool.query(sql, [...values])).rows;
    return rows.map((row) => row as T);
  };
  const repository = new DebugUiRepository(query);

  it("AC-38, NFR-12: CT-1, CT-6, CT-11: joins target-Agent records, shared root, and inactive history without direction", async () => {
    await database.prepare();
    const at = new Date("2026-01-01T00:00:00.000Z");
    await database.pool.query("INSERT INTO app.agent_families(id,name) VALUES ('tree-family','Tree')");
    await database.pool.query("INSERT INTO app.agents(id,family_id) VALUES ('a','tree-family'),('b','tree-family')");
    await database.pool.query("INSERT INTO app.agent_states(agent_id,version) VALUES ('a',1),('b',1)");
    await database.pool.query("INSERT INTO app.messages(message_id,sender_id,created_at) VALUES ('U1','user-main',$1),('A1','a',$2),('B1','b',$2),('I1','b',$2)", [at, new Date(at.getTime() + 1_000)]);
    await database.pool.query("INSERT INTO app.message_relations(child_message_id,parent_message_id) VALUES ('A1','U1'),('B1','U1')");
    await database.pool.query("INSERT INTO app.conversations(id,agent_id,status,counterpart_subject_id,root_message_id,last_activity_at,updated_at) VALUES ('a:ua','a','active','user-main','U1',$1,$1),('a:ua2','a','active','c','U1',$1,$1),('b:ub','b','active','user-main','U1',$1,$1),('a:inactive','a','inactive','b','I1',$1,$1)", [at]);
    await database.pool.query("INSERT INTO app.conversation_messages(conversation_id,message_id) VALUES ('a:ua','U1'),('a:ua','A1'),('a:ua2','U1'),('b:ub','U1'),('b:ub','B1'),('a:inactive','I1')");
    await database.pool.query("INSERT INTO app.events(id,agent_id,kind,observation,source,status,occurred_at) VALUES ('ua-event','a','message-received','{\"summary\":\"A1\"}','test','completed',$1),('ub-event','b','message-received','{\"summary\":\"B1\"}','test','completed',$1),('inactive-event','a','message-received','{\"summary\":\"I1\"}','test','completed',$1)", [at]);
    await database.pool.query("INSERT INTO app.message_processing(agent_id,message_id,event_id,correlation_id) VALUES ('a','U1','ua-event','ua'),('b','U1','ub-event','ub'),('a','A1','ua-event','ua'),('b','B1','ub-event','ub'),('a','I1','inactive-event','inactive')");

    const overview = await repository.getOverview("a");
    const messages = overview?.conversationMessages ?? [];
    const u1 = messages.filter((message) => message.messageId === "U1");
    expect(u1).toHaveLength(2);
    expect(new Set(u1.map((message) => message.conversationId))).toEqual(new Set(["a:ua", "a:ua2"]));
    expect(new Set(u1.map((message) => message.processingAgent))).toEqual(new Set(["a"]));
    expect(u1.every((message) => message.conversationRootMessageId === "U1")).toBe(true);
    expect(u1.every((message) => !("direction" in message))).toBe(true);
    expect(messages.some((message) => message.messageId === "A1" && message.parentMessageId === "U1")).toBe(true);
    expect(messages.some((message) => message.messageId === "B1")).toBe(false);
    expect(messages.some((message) => message.messageId === "I1" && message.conversationStatus === "inactive")).toBe(true);
  });
});
