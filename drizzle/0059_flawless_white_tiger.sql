ALTER TABLE "app"."concern_activities" DROP COLUMN "reason";--> statement-breakpoint
ALTER TABLE "app"."memories" DROP COLUMN "importance";--> statement-breakpoint
ALTER TABLE "app"."memories" DROP COLUMN "retrieval_priority";--> statement-breakpoint
ALTER TABLE "app"."memories" DROP COLUMN "purpose";--> statement-breakpoint
ALTER TABLE "app"."memories" DROP COLUMN "source_agent_id";--> statement-breakpoint
ALTER TABLE "app"."memory_mutations" DROP COLUMN "source_agent_id";--> statement-breakpoint
ALTER TABLE "app"."memory_mutations" DROP COLUMN "intent";--> statement-breakpoint
ALTER TABLE "app"."memory_mutations" DROP COLUMN "before";--> statement-breakpoint
ALTER TABLE "app"."memory_mutations" DROP COLUMN "after";--> statement-breakpoint
ALTER TABLE "app"."memory_mutations" DROP COLUMN "reason";--> statement-breakpoint
ALTER TABLE "app"."state_changes" DROP COLUMN "reason";