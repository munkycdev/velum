CREATE TABLE `citations` (
	`citation_id` text PRIMARY KEY NOT NULL,
	`page_path` text NOT NULL,
	`source_id` text NOT NULL,
	`fragment` text,
	`receipt` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`source_id`) REFERENCES `sources`(`source_id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `citations_page_path_idx` ON `citations` (`page_path`);--> statement-breakpoint
CREATE TABLE `connector_cursors` (
	`connector_id` text PRIMARY KEY NOT NULL,
	`cursor` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `events` (
	`event_id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`subject_id` text,
	`payload` text NOT NULL,
	`occurred_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `events_kind_idx` ON `events` (`kind`);--> statement-breakpoint
CREATE TABLE `jobs` (
	`job_id` text PRIMARY KEY NOT NULL,
	`type` text NOT NULL,
	`payload` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`dedupe_key` text,
	`retry_count` integer DEFAULT 0 NOT NULL,
	`max_retries` integer DEFAULT 3 NOT NULL,
	`last_error` text,
	`next_run_at` text,
	`claimed_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`completed_at` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `jobs_pending_dedupe_idx` ON `jobs` (`type`,`dedupe_key`) WHERE status = 'pending' AND dedupe_key IS NOT NULL;--> statement-breakpoint
CREATE INDEX `jobs_status_idx` ON `jobs` (`status`);--> statement-breakpoint
CREATE TABLE `sources` (
	`source_id` text PRIMARY KEY NOT NULL,
	`source_ref` text NOT NULL,
	`kind` text NOT NULL,
	`acquisition_kind` text NOT NULL,
	`connector_id` text,
	`window_start` text,
	`window_end` text,
	`content_location` text NOT NULL,
	`external_reference` text,
	`captured_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `sources_source_ref_unique` ON `sources` (`source_ref`);--> statement-breakpoint
CREATE TABLE `tasks` (
	`task_id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`action_state` text NOT NULL,
	`status` text DEFAULT 'open' NOT NULL,
	`source_id` text NOT NULL,
	`owner` text,
	`audience` text,
	`next_action_at` text,
	`last_checked_at` text,
	`cadence` text,
	`created_at` text NOT NULL,
	`resolved_at` text,
	FOREIGN KEY (`source_id`) REFERENCES `sources`(`source_id`) ON UPDATE no action ON DELETE no action
);
