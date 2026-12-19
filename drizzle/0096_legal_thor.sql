ALTER TABLE "app"."reflection_attempts" DROP CONSTRAINT "reflection_attempts_target_check";--> statement-breakpoint
ALTER TABLE "app"."reflection_tool_executions" DROP CONSTRAINT "reflection_tool_executions_target_check";--> statement-breakpoint
UPDATE "app"."reflection_attempts" SET "target" = 'self' WHERE "target" = 'self-mood';--> statement-breakpoint
UPDATE "app"."reflection_tool_executions" SET "target" = 'self' WHERE "target" = 'self-mood';--> statement-breakpoint
ALTER TABLE "app"."reflection_attempts" ADD CONSTRAINT "reflection_attempts_target_check" CHECK ("app"."reflection_attempts"."target" IN ('memory', 'reconciliation', 'concern', 'relationship', 'self', 'self-change', 'person-basic'));--> statement-breakpoint
ALTER TABLE "app"."reflection_tool_executions" ADD CONSTRAINT "reflection_tool_executions_target_check" CHECK ("app"."reflection_tool_executions"."target" IN ('memory', 'reconciliation', 'concern', 'relationship', 'self', 'self-change', 'person-basic'));