CREATE TABLE "app"."self_change_records" (
	"id" text PRIMARY KEY NOT NULL,
	"self_change_id" text NOT NULL,
	"target" text NOT NULL,
	"field" text,
	"subject_id" text,
	"concern_id" text,
	"operation" text NOT NULL,
	"before" jsonb,
	"after" jsonb,
	"evidence_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"source_state_change_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "self_change_records_target_check" CHECK ("app"."self_change_records"."target" IN ('self', 'relationships', 'concerns')),
	CONSTRAINT "self_change_records_operation_check" CHECK ("app"."self_change_records"."operation" IN ('set', 'upsert', 'remove', 'create', 'deactivate')),
	CONSTRAINT "self_change_records_self_field_check" CHECK (("app"."self_change_records"."target" <> 'self' AND "app"."self_change_records"."field" IS NULL) OR ("app"."self_change_records"."target" = 'self' AND "app"."self_change_records"."field" IN ('identity', 'disposition', 'selfStory', 'commitments')))
);
--> statement-breakpoint
CREATE TABLE "app"."self_changes" (
	"id" text PRIMARY KEY NOT NULL,
	"agent_id" text NOT NULL,
	"reflection_id" text NOT NULL,
	"changed" text NOT NULL,
	"preserved" text NOT NULL,
	"reason" text NOT NULL,
	"uncertainty" text NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL,
	"embedding" vector(768),
	"embedding_model" text,
	"embedding_dimension" integer,
	"evidence_memory_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "app"."self_change_records" ADD CONSTRAINT "self_change_records_self_change_id_self_changes_id_fk" FOREIGN KEY ("self_change_id") REFERENCES "app"."self_changes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."self_changes" ADD CONSTRAINT "self_changes_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "app"."agents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."self_changes" ADD CONSTRAINT "self_changes_reflection_id_reflection_runs_id_fk" FOREIGN KEY ("reflection_id") REFERENCES "app"."reflection_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "self_change_records_change_idx" ON "app"."self_change_records" USING btree ("self_change_id");--> statement-breakpoint
CREATE UNIQUE INDEX "self_changes_reflection_uidx" ON "app"."self_changes" USING btree ("reflection_id");--> statement-breakpoint
CREATE INDEX "self_changes_agent_occurred_idx" ON "app"."self_changes" USING btree ("agent_id","occurred_at");