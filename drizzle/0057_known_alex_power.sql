ALTER TABLE "app"."concerns" RENAME COLUMN "description" TO "focus";--> statement-breakpoint
ALTER TABLE "app"."concerns" ADD COLUMN "motive_kinds" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."concerns" DROP COLUMN "why_it_matters";