CREATE TABLE "app"."person_model_aspects" (
	"person_model_id" text NOT NULL,
	"aspect" text NOT NULL,
	"summary" text NOT NULL,
	"confidence" text DEFAULT 'inferred' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "person_model_aspects_person_model_id_aspect_pk" PRIMARY KEY("person_model_id","aspect"),
	CONSTRAINT "person_model_aspects_aspect_check" CHECK ("app"."person_model_aspects"."aspect" IN ('character','values','communicationStyle','boundaries','stance')),
	CONSTRAINT "person_model_aspects_confidence_check" CHECK ("app"."person_model_aspects"."confidence" IN ('confirmed','inferred','uncertain'))
);
--> statement-breakpoint
CREATE TABLE "app"."person_models" (
	"id" text PRIMARY KEY NOT NULL,
	"observer_agent_id" text NOT NULL,
	"subject_id" text NOT NULL,
	"version" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."person_topic_assignments" (
	"observer_agent_id" text NOT NULL,
	"subject_id" text NOT NULL,
	"memory_id" text NOT NULL,
	"cluster_id" text NOT NULL,
	"assigned_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "person_topic_assignments_observer_agent_id_subject_id_memory_id_pk" PRIMARY KEY("observer_agent_id","subject_id","memory_id")
);
--> statement-breakpoint
CREATE TABLE "app"."person_topic_clusters" (
	"observer_agent_id" text NOT NULL,
	"subject_id" text NOT NULL,
	"cluster_id" text NOT NULL,
	"centroid" vector(768),
	"embedding_model" text,
	"embedding_dimension" integer,
	"size" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "person_topic_clusters_observer_agent_id_subject_id_cluster_id_pk" PRIMARY KEY("observer_agent_id","subject_id","cluster_id"),
	CONSTRAINT "person_topic_clusters_size_check" CHECK ("app"."person_topic_clusters"."size" > 0)
);
--> statement-breakpoint
ALTER TABLE "app"."person_model_aspects" ADD CONSTRAINT "person_model_aspects_person_model_id_person_models_id_fk" FOREIGN KEY ("person_model_id") REFERENCES "app"."person_models"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."person_models" ADD CONSTRAINT "person_models_observer_agent_id_agents_id_fk" FOREIGN KEY ("observer_agent_id") REFERENCES "app"."agents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."person_topic_assignments" ADD CONSTRAINT "person_topic_assignments_observer_agent_id_agents_id_fk" FOREIGN KEY ("observer_agent_id") REFERENCES "app"."agents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."person_topic_assignments" ADD CONSTRAINT "person_topic_assignments_memory_id_memories_id_fk" FOREIGN KEY ("memory_id") REFERENCES "app"."memories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."person_topic_clusters" ADD CONSTRAINT "person_topic_clusters_observer_agent_id_agents_id_fk" FOREIGN KEY ("observer_agent_id") REFERENCES "app"."agents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "person_models_observer_subject_uidx" ON "app"."person_models" USING btree ("observer_agent_id","subject_id");--> statement-breakpoint
CREATE INDEX "person_models_subject_idx" ON "app"."person_models" USING btree ("subject_id");--> statement-breakpoint
CREATE INDEX "person_topic_assignments_cluster_idx" ON "app"."person_topic_assignments" USING btree ("observer_agent_id","subject_id","cluster_id");--> statement-breakpoint
CREATE INDEX "person_topic_clusters_observer_subject_idx" ON "app"."person_topic_clusters" USING btree ("observer_agent_id","subject_id");