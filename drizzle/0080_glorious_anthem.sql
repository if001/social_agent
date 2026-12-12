ALTER TABLE "app"."conversation_goal_compositions" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP TABLE "app"."conversation_goal_compositions" CASCADE;--> statement-breakpoint
ALTER TABLE "app"."conversations" DROP CONSTRAINT "conversations_mode_check";--> statement-breakpoint
ALTER TABLE "app"."conversations" DROP CONSTRAINT "conversations_status_check";--> statement-breakpoint
ALTER TABLE "app"."conversations" DROP COLUMN "goal";--> statement-breakpoint
ALTER TABLE "app"."conversations" DROP COLUMN "mode";--> statement-breakpoint
ALTER TABLE "app"."conversations" DROP COLUMN "abandoned_reason";--> statement-breakpoint
ALTER TABLE "app"."conversations" DROP COLUMN "completed_at";--> statement-breakpoint
ALTER TABLE "app"."observation_gate_decisions" DROP COLUMN "conversation_goal";--> statement-breakpoint
UPDATE "app"."conversations" SET status='inactive' WHERE status <>'active';
ALTER TABLE "app"."conversations" ADD CONSTRAINT "conversations_status_check" CHECK ("app"."conversations"."status" IN ('active','inactive'));