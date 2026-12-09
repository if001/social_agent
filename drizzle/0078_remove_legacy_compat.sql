DROP TABLE IF EXISTS "app"."concern_reevaluation_signal_sources";--> statement-breakpoint
DROP TABLE IF EXISTS "app"."concern_reevaluation_signals";--> statement-breakpoint
DROP TABLE IF EXISTS "app"."concern_shape_migration_staging";--> statement-breakpoint
DELETE FROM "app"."autonomous_schedules" WHERE "kind" IN ('concern-due','external-change');
