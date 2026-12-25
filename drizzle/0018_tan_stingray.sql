CREATE TABLE `people` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`login` text,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `people_name` ON `people` (lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX `people_login` ON `people` (`login`);