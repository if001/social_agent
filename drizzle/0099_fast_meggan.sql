CREATE TABLE "app"."memory_revisions" (
	"id" text PRIMARY KEY NOT NULL,
	"agent_id" text NOT NULL,
	"memory_id" text NOT NULL,
	"version" integer NOT NULL,
	"kind" text NOT NULL,
	"content" text NOT NULL,
	"perspective" text DEFAULT 'self' NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL,
	"evidence_event_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"evidence_memory_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"operation" text NOT NULL,
	"source_event_id" text,
	"source_run_id" text,
	"source_kind" text,
	"source_id" text,
	"changed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "app"."memory_revisions" ADD CONSTRAINT "memory_revisions_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "app"."agents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."memory_revisions" ADD CONSTRAINT "memory_revisions_memory_id_memories_id_fk" FOREIGN KEY ("memory_id") REFERENCES "app"."memories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "memory_revisions_memory_version_uidx" ON "app"."memory_revisions" USING btree ("memory_id","version");--> statement-breakpoint
CREATE INDEX "memory_revisions_agent_changed_idx" ON "app"."memory_revisions" USING btree ("agent_id","changed_at");--> statement-breakpoint
CREATE INDEX "memory_revisions_memory_changed_idx" ON "app"."memory_revisions" USING btree ("memory_id","changed_at");--> statement-breakpoint
INSERT INTO "app"."memory_revisions" ("id","agent_id","memory_id","version","kind","content","perspective","occurred_at","evidence_event_ids","evidence_memory_ids","operation","changed_at")
SELECT 'migration:' || m."id" || ':' || m."version", m."agent_id", m."id", m."version", m."kind", m."content", m."perspective", m."occurred_at", m."evidence_event_ids", m."evidence_memory_ids", 'backfill', COALESCE(m."updated_at", m."created_at")
FROM "app"."memories" m ON CONFLICT ("memory_id","version") DO NOTHING;
