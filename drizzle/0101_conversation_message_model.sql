CREATE TABLE "app"."messages" (
	"message_id" text PRIMARY KEY NOT NULL,
	"sender_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."message_relations" (
	"child_message_id" text PRIMARY KEY NOT NULL,
	"parent_message_id" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."message_processing" (
	"agent_id" text NOT NULL,
	"message_id" text NOT NULL,
	"event_id" text,
	"run_id" text,
	"correlation_id" text,
	CONSTRAINT "message_processing_agent_id_message_id_pk" PRIMARY KEY("agent_id","message_id")
);
--> statement-breakpoint
ALTER TABLE "app"."conversations" ADD COLUMN "root_message_id" text;
--> statement-breakpoint
ALTER TABLE "app"."conversations" RENAME COLUMN "outbound_turn_count" TO "response_turn_count";
--> statement-breakpoint
ALTER TABLE "app"."conversation_messages" RENAME TO "conversation_messages_legacy";
--> statement-breakpoint
INSERT INTO "app"."messages" ("message_id","sender_id","created_at")
WITH grouped AS (
	SELECT
		external_message_id,
		min(created_at) AS created_at,
		(array_agg(agent_id) FILTER (WHERE direction = 'outbound'))[1] AS outbound_agent,
		(array_agg(agent_id) FILTER (WHERE direction = 'inbound'))[1] AS inbound_agent,
		(array_agg(event_id) FILTER (WHERE event_id IS NOT NULL))[1] AS inbound_event_id
	FROM "app"."conversation_messages_legacy"
	GROUP BY external_message_id
), resolved AS (
	SELECT
		g.*,
		e.observation #>> '{content,subjectId}' AS subject_id
	FROM grouped g
	LEFT JOIN "app"."events" e ON e.id = g.inbound_event_id
)
SELECT
	external_message_id,
	COALESCE(subject_id, outbound_agent, inbound_agent, 'unknown'),
	created_at
FROM resolved;
--> statement-breakpoint
INSERT INTO "app"."message_relations" ("child_message_id","parent_message_id")
SELECT DISTINCT ON (external_message_id)
	external_message_id,
	parent_external_message_id
FROM "app"."conversation_messages_legacy"
WHERE parent_known = true AND parent_external_message_id IS NOT NULL
ORDER BY external_message_id, created_at DESC;
--> statement-breakpoint
INSERT INTO "app"."message_processing" ("agent_id","message_id","event_id","run_id","correlation_id")
SELECT agent_id, external_message_id, event_id, run_id, correlation_id
FROM "app"."conversation_messages_legacy"
ON CONFLICT ("agent_id","message_id") DO NOTHING;
--> statement-breakpoint
CREATE TABLE "app"."conversation_messages" (
	"conversation_id" text NOT NULL,
	"message_id" text NOT NULL,
	CONSTRAINT "conversation_messages_conversation_id_message_id_pk" PRIMARY KEY("conversation_id","message_id")
);
--> statement-breakpoint
INSERT INTO "app"."conversation_messages" ("conversation_id","message_id")
SELECT DISTINCT conversation_id, external_message_id
FROM "app"."conversation_messages_legacy"
WHERE conversation_id IS NOT NULL;
--> statement-breakpoint
UPDATE "app"."conversations" c
SET "root_message_id" = (
	SELECT l.external_message_id
	FROM "app"."conversation_messages_legacy" l
	WHERE l.conversation_id = c.id
	ORDER BY l.created_at, l.external_message_id
	LIMIT 1
);
--> statement-breakpoint
DROP TABLE "app"."conversation_messages_legacy";
--> statement-breakpoint
ALTER TABLE "app"."conversation_messages" ADD CONSTRAINT "conversation_messages_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "app"."conversations"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "app"."conversation_messages" ADD CONSTRAINT "conversation_messages_message_id_messages_message_id_fk" FOREIGN KEY ("message_id") REFERENCES "app"."messages"("message_id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "app"."conversations" ADD CONSTRAINT "conversations_root_message_id_messages_message_id_fk" FOREIGN KEY ("root_message_id") REFERENCES "app"."messages"("message_id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "app"."message_processing" ADD CONSTRAINT "message_processing_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "app"."agents"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "app"."message_processing" ADD CONSTRAINT "message_processing_message_id_messages_message_id_fk" FOREIGN KEY ("message_id") REFERENCES "app"."messages"("message_id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "app"."message_processing" ADD CONSTRAINT "message_processing_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "app"."events"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "app"."message_relations" ADD CONSTRAINT "message_relations_child_message_id_messages_message_id_fk" FOREIGN KEY ("child_message_id") REFERENCES "app"."messages"("message_id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "message_processing_correlation_idx" ON "app"."message_processing" USING btree ("agent_id","correlation_id");
--> statement-breakpoint
CREATE INDEX "message_relations_parent_idx" ON "app"."message_relations" USING btree ("parent_message_id");
--> statement-breakpoint
CREATE INDEX "messages_sender_created_idx" ON "app"."messages" USING btree ("sender_id","created_at");
--> statement-breakpoint
CREATE INDEX "conversation_messages_message_idx" ON "app"."conversation_messages" USING btree ("message_id");
