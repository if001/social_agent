ALTER TABLE "app"."agent_families" DROP COLUMN "shared_disposition";--> statement-breakpoint
ALTER TABLE "app"."agent_families" DROP COLUMN "base_instruction";--> statement-breakpoint
ALTER TABLE "app"."agent_states" DROP COLUMN "disposition";--> statement-breakpoint
ALTER TABLE "app"."agent_states" DROP COLUMN "self_story";--> statement-breakpoint
ALTER TABLE "app"."agents" DROP COLUMN "identity";--> statement-breakpoint
ALTER TABLE "app"."agents" DROP COLUMN "initial_disposition";