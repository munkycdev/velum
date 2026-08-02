PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_proposals` (
	`proposal_id` text PRIMARY KEY NOT NULL,
	`source_id` text,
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
INSERT INTO `__new_proposals`("proposal_id", "source_id", "job_id", "status", "confidence", "rationale", "edits", "lint_findings", "created_at", "decided_at", "applied_commit") SELECT "proposal_id", "source_id", "job_id", "status", "confidence", "rationale", "edits", "lint_findings", "created_at", "decided_at", "applied_commit" FROM `proposals`;--> statement-breakpoint
DROP TABLE `proposals`;--> statement-breakpoint
ALTER TABLE `__new_proposals` RENAME TO `proposals`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `proposals_status_idx` ON `proposals` (`status`);