CREATE TABLE "app"."emotion_episodes" (
	"id" text PRIMARY KEY NOT NULL,
	"agent_id" text NOT NULL,
	"emotion" text NOT NULL,
	"target_kind" text NOT NULL,
	"target_label" text NOT NULL,
	"target_id" text,
	"cause_label" text,
	"cause_event_id" text,
	"source_kinds" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"intensity" integer NOT NULL,
	"status" text NOT NULL,
	"origin" text NOT NULL,
	"resolved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "emotion_episodes_intensity_check" CHECK ("app"."emotion_episodes"."intensity" >= 0 AND "app"."emotion_episodes"."intensity" <= 100),
	CONSTRAINT "emotion_episodes_status_check" CHECK ("app"."emotion_episodes"."status" IN ('active','residual','ended')),
	CONSTRAINT "emotion_episodes_origin_check" CHECK ("app"."emotion_episodes"."origin" IN ('agent','process','runtime'))
);
--> statement-breakpoint
ALTER TABLE "app"."emotion_episodes" ADD CONSTRAINT "emotion_episodes_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "app"."agents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."emotion_episodes" ADD CONSTRAINT "emotion_episodes_cause_event_id_events_id_fk" FOREIGN KEY ("cause_event_id") REFERENCES "app"."events"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "emotion_episodes_agent_status_idx" ON "app"."emotion_episodes" USING btree ("agent_id","status","intensity");--> statement-breakpoint
CREATE INDEX "emotion_episodes_agent_updated_idx" ON "app"."emotion_episodes" USING btree ("agent_id","updated_at");