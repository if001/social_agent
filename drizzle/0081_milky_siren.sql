CREATE TABLE "app"."person_basic_knowledge" (
	"agent_id" text NOT NULL,
	"subject_id" text NOT NULL,
	"field" text NOT NULL,
	"status" text DEFAULT 'unknown' NOT NULL,
	"evidence_memory_ids" text[] DEFAULT ARRAY[]::text[] NOT NULL,
	"last_confirmed_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "person_basic_knowledge_agent_id_subject_id_field_pk" PRIMARY KEY("agent_id","subject_id","field"),
	CONSTRAINT "person_basic_knowledge_field_check" CHECK ("app"."person_basic_knowledge"."field" IN ('callName','pronouns','language','timezone','location','occupation','affiliation','workStudyStatus','livingSituation','age')),
	CONSTRAINT "person_basic_knowledge_status_check" CHECK ("app"."person_basic_knowledge"."status" IN ('unknown','known','stale'))
);
--> statement-breakpoint
ALTER TABLE "app"."person_basic_knowledge" ADD CONSTRAINT "person_basic_knowledge_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "app"."agents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "person_basic_knowledge_agent_subject_idx" ON "app"."person_basic_knowledge" USING btree ("agent_id","subject_id");