CREATE TABLE `checklist_items` (
	`id` text PRIMARY KEY NOT NULL,
	`listing_id` text NOT NULL,
	`key` text,
	`text` text,
	`state` text DEFAULT 'open' NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`listing_id`) REFERENCES `listings`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `checklist_items_listing_key` ON `checklist_items` (`listing_id`,`key`);
