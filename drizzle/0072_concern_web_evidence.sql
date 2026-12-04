CREATE TABLE "app"."concern_web_evidence" (
	"concern_id" text NOT NULL,
	"snapshot_id" text NOT NULL,
	"role" text DEFAULT 'seed' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "concern_web_evidence_concern_id_snapshot_id_pk" PRIMARY KEY("concern_id","snapshot_id"),
	CONSTRAINT "concern_web_evidence_role_check" CHECK ("app"."concern_web_evidence"."role" IN ('seed'))
);
--> statement-breakpoint
ALTER TABLE "app"."concern_web_evidence" ADD CONSTRAINT "concern_web_evidence_concern_id_concerns_id_fk" FOREIGN KEY ("concern_id") REFERENCES "app"."concerns"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "concern_web_evidence_concern_idx" ON "app"."concern_web_evidence" USING btree ("concern_id");
