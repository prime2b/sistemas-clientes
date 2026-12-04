CREATE TABLE `media_uploads` (
	`id` text PRIMARY KEY NOT NULL,
	`conversation_id` text NOT NULL,
	`owner_id` text NOT NULL,
	`name` text NOT NULL,
	`mime` text NOT NULL,
	`size` integer NOT NULL,
	`caption` text DEFAULT '' NOT NULL,
	`state` text DEFAULT 'uploading' NOT NULL,
	`created` integer NOT NULL,
	`expires` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `media_upload_owner_idx` ON `media_uploads` (`owner_id`,`state`);--> statement-breakpoint
CREATE INDEX `media_upload_expiry_idx` ON `media_uploads` (`expires`);--> statement-breakpoint
ALTER TABLE `messages` ADD `media_data` text DEFAULT '' NOT NULL;