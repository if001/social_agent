CREATE TABLE "app"."person_model_aspect_histories" (
	"id" text PRIMARY KEY NOT NULL,
	"agent_id" text NOT NULL,
	"person_model_id" text NOT NULL,
	"subject_id" text NOT NULL,
	"aspect" text NOT NULL,
	"operation" text NOT NULL,
	"before_summary" text,
	"after_summary" text,
	"evidence_memory_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"evidence_event_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"source_reflection_id" text,
	"source_kind" text NOT NULL,
	"changed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "app"."person_model_aspects" ADD COLUMN "evidence_memory_ids" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."person_model_aspects" ADD COLUMN "evidence_event_ids" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."person_model_aspects" ADD COLUMN "source_reflection_id" text;--> statement-breakpoint
ALTER TABLE "app"."person_model_aspects" ADD COLUMN "source_kind" text DEFAULT 'unknown' NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."person_model_aspect_histories" ADD CONSTRAINT "person_model_aspect_histories_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "app"."agents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."person_model_aspect_histories" ADD CONSTRAINT "person_model_aspect_histories_person_model_id_person_models_id_fk" FOREIGN KEY ("person_model_id") REFERENCES "app"."person_models"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "person_model_aspect_histories_agent_changed_idx" ON "app"."person_model_aspect_histories" USING btree ("agent_id","changed_at");--> statement-breakpoint
CREATE INDEX "person_model_aspect_histories_model_aspect_idx" ON "app"."person_model_aspect_histories" USING btree ("person_model_id","aspect","changed_at");--> statement-breakpoint
UPDATE "app"."person_model_aspects" SET "source_kind" = 'backfill';
--> statement-breakpoint
INSERT INTO "app"."person_model_aspect_histories" ("id","agent_id","person_model_id","subject_id","aspect","operation","before_summary","after_summary","evidence_memory_ids","evidence_event_ids","source_reflection_id","source_kind","changed_at")
SELECT 'migration:person-model-aspect:' || pm."observer_agent_id" || ':' || pa."person_model_id" || ':' || pa."aspect", pm."observer_agent_id", pa."person_model_id", pm."subject_id", pa."aspect", 'backfill', NULL, pa."summary", pa."evidence_memory_ids", pa."evidence_event_ids", pa."source_reflection_id", 'backfill', pa."updated_at"
FROM "app"."person_model_aspects" pa JOIN "app"."person_models" pm ON pm."id" = pa."person_model_id" ON CONFLICT ("id") DO NOTHING;
