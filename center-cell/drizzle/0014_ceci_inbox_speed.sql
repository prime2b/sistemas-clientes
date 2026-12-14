CREATE INDEX `message_live_role_idx` ON `messages` (`conversation_id`,`role`,`deleted_at`);--> statement-breakpoint
CREATE INDEX `message_deleted_idx` ON `messages` (`conversation_id`,`deleted_at`);