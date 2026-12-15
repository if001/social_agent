DROP INDEX "app"."memories_embedding_status_idx";--> statement-breakpoint
ALTER TABLE "app"."memories" DROP COLUMN "embedding_status";--> statement-breakpoint
ALTER TABLE "app"."memories" DROP COLUMN "embedding_error";--> statement-breakpoint
ALTER TABLE "app"."memories" DROP COLUMN "embedding_last_attempt_at";