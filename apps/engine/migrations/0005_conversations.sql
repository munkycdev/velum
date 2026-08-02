CREATE TABLE `conversations` (
	`conversation_id` text PRIMARY KEY NOT NULL,
	`title` text,
	`created_at` text NOT NULL,
	`last_message_at` text NOT NULL,
	`promoted_source_id` text,
	`promoted_at` text,
	FOREIGN KEY (`promoted_source_id`) REFERENCES `sources`(`source_id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `messages` (
	`message_id` text PRIMARY KEY NOT NULL,
	`conversation_id` text NOT NULL,
	`sequence` integer NOT NULL,
	`role` text NOT NULL,
	`content` text NOT NULL,
	`model` text,
	`input_tokens` integer,
	`output_tokens` integer,
	`grounded_in` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`conversation_id`) REFERENCES `conversations`(`conversation_id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `messages_sequence_idx` ON `messages` (`conversation_id`,`sequence`);--> statement-breakpoint
CREATE TABLE `summaries` (
	`summary_id` text PRIMARY KEY NOT NULL,
	`conversation_id` text NOT NULL,
	`version` integer NOT NULL,
	`content` text NOT NULL,
	`is_current` integer DEFAULT true NOT NULL,
	`model` text NOT NULL,
	`input_tokens` integer,
	`output_tokens` integer,
	`created_at` text NOT NULL,
	FOREIGN KEY (`conversation_id`) REFERENCES `conversations`(`conversation_id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `summaries_version_idx` ON `summaries` (`conversation_id`,`version`);--> statement-breakpoint
CREATE UNIQUE INDEX `summaries_current_idx` ON `summaries` (`conversation_id`) WHERE is_current = 1;--> statement-breakpoint
CREATE TABLE `summary_messages` (
	`summary_id` text NOT NULL,
	`message_id` text NOT NULL,
	FOREIGN KEY (`summary_id`) REFERENCES `summaries`(`summary_id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`message_id`) REFERENCES `messages`(`message_id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `summary_messages_idx` ON `summary_messages` (`summary_id`,`message_id`);