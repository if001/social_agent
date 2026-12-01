CREATE TABLE "app"."conversation_route_decisions" (
	"event_id" text PRIMARY KEY NOT NULL,
	"agent_id" text NOT NULL,
	"decision" text NOT NULL,
	"candidate_index" integer,
	"peer_name" text,
	"reason" text NOT NULL,
	"model_calls" integer NOT NULL,
	"retrieval_count" integer DEFAULT 0 NOT NULL,
	"failure_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "conversation_route_decisions_decision_check" CHECK ("app"."conversation_route_decisions"."decision" IN ('ignore','initiate','resume'))
);
--> statement-breakpoint
ALTER TABLE "app"."conversations" ADD COLUMN "counterpart_subject_id" text;--> statement-breakpoint
ALTER TABLE "app"."conversations" ADD COLUMN "outbound_turn_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."conversations" ADD COLUMN "burst_turn_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."conversations" ADD COLUMN "reply_cooldown_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "app"."conversations" ADD COLUMN "burst_cooldown_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "app"."conversations" ADD COLUMN "last_activity_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "app"."conversations" ADD COLUMN "resume_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."conversations" ADD COLUMN "abandoned_reason" text;--> statement-breakpoint
ALTER TABLE "app"."conversation_route_decisions" ADD CONSTRAINT "conversation_route_decisions_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "app"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."conversation_route_decisions" ADD CONSTRAINT "conversation_route_decisions_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "app"."agents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "conversation_route_decisions_agent_created_idx" ON "app"."conversation_route_decisions" USING btree ("agent_id","created_at");--> statement-breakpoint
UPDATE "app"."conversations" AS c SET
  "outbound_turn_count" = COALESCE((SELECT count(*) FROM "app"."conversation_messages" AS m WHERE m."conversation_id" = c."id" AND m."direction" = 'outbound'), 0),
  "burst_turn_count" = COALESCE((SELECT count(*) FROM "app"."conversation_messages" AS m WHERE m."conversation_id" = c."id"), 0),
  "last_activity_at" = c."updated_at";
--> statement-breakpoint
UPDATE "app"."conversations" AS c SET "counterpart_subject_id" = (
  SELECT es."subject_id"
  FROM "app"."conversation_messages" AS m
  JOIN "app"."event_subjects" AS es ON es."event_id" = m."event_id"
  WHERE m."conversation_id" = c."id" AND m."direction" = 'inbound'
  ORDER BY (es."subject_id" LIKE 'agent:%') DESC, m."created_at" DESC
  LIMIT 1
)
WHERE c."counterpart_subject_id" IS NULL;
