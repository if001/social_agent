ALTER TABLE "app"."conversation_messages" ADD COLUMN "parent_external_message_id" text;--> statement-breakpoint
ALTER TABLE "app"."conversation_messages" ADD COLUMN "run_id" text;--> statement-breakpoint
CREATE INDEX "conversation_messages_parent_idx" ON "app"."conversation_messages" USING btree ("agent_id","parent_external_message_id","created_at");