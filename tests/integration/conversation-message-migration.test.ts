import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

import { createIntegrationDatabase, integrationDatabaseConfigured } from "../support/integration-database.js";

const describeDatabase = integrationDatabaseConfigured() ? describe : describe.skip;

describeDatabase("conversation message migration", () => {
  const database = createIntegrationDatabase();
  afterAll(async () => { await database.close(); });

  it("AC-407: backfills legacy message rows, relations, processing, membership, and Conversation roots", async () => {
    await database.prepare();
    const schema = `migration_${randomUUID().replaceAll("-", "")}`;
    const migration = (await readFile(resolve(process.cwd(), "drizzle/0101_conversation_message_model.sql"), "utf8")).replaceAll('"app".', `"${schema}".`);
    try {
      await database.admin.query(`CREATE SCHEMA "${schema}"`);
      await database.admin.query(`
        CREATE TABLE "${schema}".agents(id text PRIMARY KEY);
        CREATE TABLE "${schema}".events(id text PRIMARY KEY,agent_id text NOT NULL,observation jsonb NOT NULL);
        CREATE TABLE "${schema}".conversations(id text PRIMARY KEY,agent_id text NOT NULL,status text NOT NULL DEFAULT 'active',thread_key text NOT NULL DEFAULT 'unknown',counterpart_subject_id text,outbound_turn_count integer NOT NULL DEFAULT 0,burst_turn_count integer NOT NULL DEFAULT 0,created_at timestamp with time zone NOT NULL DEFAULT now(),updated_at timestamp with time zone NOT NULL DEFAULT now());
        CREATE TABLE "${schema}".conversation_messages(agent_id text NOT NULL,external_message_id text NOT NULL,parent_external_message_id text,parent_known boolean NOT NULL DEFAULT false,conversation_id text,correlation_id text,direction text NOT NULL,event_id text,run_id text,created_at timestamp with time zone NOT NULL DEFAULT now(),PRIMARY KEY(agent_id,external_message_id));
        INSERT INTO "${schema}".agents(id) VALUES ('a'),('b');
        INSERT INTO "${schema}".events(id,agent_id,observation) VALUES
          ('ev-root','a','{"content":{"subjectId":"b"}}'),
          ('ev-shared','b','{"content":{"subjectId":"a"}}'),
          ('ev-orphan','a','{"content":{"subjectId":"b"}}');
        INSERT INTO "${schema}".conversations(id,agent_id,status,outbound_turn_count) VALUES ('conv-a','a','active',2),('conv-b','b','active',1);
        INSERT INTO "${schema}".conversation_messages(agent_id,external_message_id,parent_external_message_id,parent_known,conversation_id,direction,event_id,run_id,created_at) VALUES
          ('a','legacy-root',NULL,false,'conv-a','inbound','ev-root',NULL,'2026-01-01T00:00:00Z'),
          ('a','legacy-shared','legacy-root',true,'conv-a','outbound',NULL,'run-a','2026-01-01T00:01:00Z'),
          ('b','legacy-shared','legacy-root',true,'conv-b','inbound','ev-shared','run-b','2026-01-01T00:01:00Z'),
          ('a','legacy-orphan','missing-parent',true,'conv-a','inbound','ev-orphan',NULL,'2026-01-01T00:02:00Z');
      `);
      await database.admin.query(migration);

      const columns = await database.admin.query<{ table_name: string; column_name: string }>(
        `SELECT table_name,column_name FROM information_schema.columns WHERE table_schema=$1 ORDER BY table_name,ordinal_position`,
        [schema]
      );
      const names = (table: string) => columns.rows.filter((row) => row.table_name === table).map((row) => row.column_name);
      expect(names("conversation_messages")).toEqual(expect.arrayContaining(["conversation_id", "message_id"]));
      expect(names("conversation_messages")).not.toContain("direction");
      expect(names("conversation_messages")).not.toContain("parent_known");
      expect(names("conversations")).toContain("root_message_id");
      expect(names("conversations")).toContain("response_turn_count");
      expect(names("conversations")).not.toContain("outbound_turn_count");

      const messages = await database.admin.query<{ message_id: string; sender_id: string }>(`SELECT message_id,sender_id FROM "${schema}".messages ORDER BY message_id`);
      expect(messages.rows).toEqual([
        { message_id: "legacy-orphan", sender_id: "b" },
        { message_id: "legacy-root", sender_id: "b" },
        { message_id: "legacy-shared", sender_id: "a" }
      ]);
      const relations = await database.admin.query<{ child_message_id: string; parent_message_id: string }>(`SELECT child_message_id,parent_message_id FROM "${schema}".message_relations ORDER BY child_message_id`);
      expect(relations.rows).toEqual([
        { child_message_id: "legacy-orphan", parent_message_id: "missing-parent" },
        { child_message_id: "legacy-shared", parent_message_id: "legacy-root" }
      ]);
      const processing = await database.admin.query<{ agent_id: string; message_id: string }>(`SELECT agent_id,message_id FROM "${schema}".message_processing ORDER BY message_id,agent_id`);
      expect(processing.rows).toEqual([
        { agent_id: "a", message_id: "legacy-orphan" },
        { agent_id: "a", message_id: "legacy-root" },
        { agent_id: "a", message_id: "legacy-shared" },
        { agent_id: "b", message_id: "legacy-shared" }
      ]);
      const memberships = await database.admin.query<{ conversation_id: string; message_id: string }>(`SELECT conversation_id,message_id FROM "${schema}".conversation_messages ORDER BY conversation_id,message_id`);
      expect(memberships.rows).toEqual([
        { conversation_id: "conv-a", message_id: "legacy-orphan" },
        { conversation_id: "conv-a", message_id: "legacy-root" },
        { conversation_id: "conv-a", message_id: "legacy-shared" },
        { conversation_id: "conv-b", message_id: "legacy-shared" }
      ]);
      const roots = await database.admin.query<{ id: string; root_message_id: string; response_turn_count: number }>(`SELECT id,root_message_id,response_turn_count FROM "${schema}".conversations ORDER BY id`);
      expect(roots.rows).toEqual([
        { id: "conv-a", root_message_id: "legacy-root", response_turn_count: 2 },
        { id: "conv-b", root_message_id: "legacy-shared", response_turn_count: 1 }
      ]);
      const oldTable = await database.admin.query(`SELECT to_regclass($1) AS table`, [`"${schema}"."conversation_messages_legacy"`]);
      expect(oldTable.rows[0]?.table).toBeNull();
    } finally {
      await database.admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    }
  });
});
