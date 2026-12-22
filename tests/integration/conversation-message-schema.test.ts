import { afterAll, describe, expect, it } from "vitest";

import { createIntegrationDatabase, integrationDatabaseConfigured } from "../support/integration-database.js";

const describeDatabase = integrationDatabaseConfigured() ? describe : describe.skip;

describeDatabase("conversation message storage", () => {
  const database = createIntegrationDatabase();
  afterAll(async () => { await database.close(); });

  it("AC-407: stores message identity, relation, conversation membership, and Agent processing separately", async () => {
    await database.prepare();
    const tables = await database.pool.query<{ table_name: string; column_name: string }>(
      "SELECT table_name,column_name FROM information_schema.columns WHERE table_schema='app' AND table_name IN ('messages','message_relations','conversation_messages','message_processing','conversations') ORDER BY table_name,ordinal_position"
    );
    const columns = (table: string) => tables.rows.filter((row) => row.table_name === table).map((row) => row.column_name);
    expect(columns("messages")).toEqual(expect.arrayContaining(["message_id", "sender_id", "created_at"]));
    expect(columns("message_relations")).toEqual(expect.arrayContaining(["child_message_id", "parent_message_id"]));
    expect(columns("conversation_messages")).toEqual(expect.arrayContaining(["conversation_id", "message_id"]));
    expect(columns("message_processing")).toEqual(expect.arrayContaining(["agent_id", "message_id", "event_id", "run_id", "correlation_id"]));
    expect(columns("conversations")).toContain("root_message_id");
    expect(columns("conversation_messages")).not.toContain("direction");
    expect(columns("conversation_messages")).not.toContain("parent_external_message_id");
    expect(columns("conversation_messages")).not.toContain("parent_known");
    expect(columns("conversations")).not.toContain("outbound_turn_count");

    await database.pool.query("INSERT INTO app.agent_families(id,name) VALUES ('schema-family','Schema')");
    await database.pool.query("INSERT INTO app.agents(id,family_id) VALUES ('schema-a','schema-family'),('schema-b','schema-family')");
    await database.pool.query("INSERT INTO app.messages(message_id,sender_id,created_at) VALUES ('schema-root','schema-b',now()),('schema-shared','schema-b',now())");
    await database.pool.query("INSERT INTO app.message_relations(child_message_id,parent_message_id) VALUES ('schema-shared','schema-root')");
    await database.pool.query("INSERT INTO app.conversations(id,agent_id,status,root_message_id) VALUES ('schema-a:one','schema-a','active','schema-root'),('schema-b:one','schema-b','active','schema-root')");
    await database.pool.query("INSERT INTO app.conversation_messages(conversation_id,message_id) VALUES ('schema-a:one','schema-shared'),('schema-b:one','schema-shared')");
    await database.pool.query("INSERT INTO app.message_processing(agent_id,message_id,correlation_id) VALUES ('schema-a','schema-shared','correlation-a'),('schema-b','schema-shared','correlation-b')");

    const rows = await database.pool.query<{ messages: string; relations: string; processing: string; memberships: string }>(
      "SELECT (SELECT count(*) FROM app.messages WHERE message_id='schema-shared')::text AS messages,(SELECT count(*) FROM app.message_relations WHERE child_message_id='schema-shared')::text AS relations,(SELECT count(*) FROM app.message_processing WHERE message_id='schema-shared')::text AS processing,(SELECT count(*) FROM app.conversation_messages WHERE message_id='schema-shared')::text AS memberships"
    );
    expect(rows.rows[0]).toEqual({ messages: "1", relations: "1", processing: "2", memberships: "2" });
  });
});
