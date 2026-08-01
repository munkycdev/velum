CREATE TABLE `proposals` (
	`proposal_id` text PRIMARY KEY NOT NULL,
	`source_id` text NOT NULL,
	`job_id` text,
	`status` text DEFAULT 'pending' NOT NULL,
	`confidence` real NOT NULL,
	`rationale` text NOT NULL,
	`edits` text NOT NULL,
	`lint_findings` text,
	`created_at` text NOT NULL,
	`decided_at` text,
	`applied_commit` text,
	FOREIGN KEY (`source_id`) REFERENCES `sources`(`source_id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `proposals_status_idx` ON `proposals` (`status`);