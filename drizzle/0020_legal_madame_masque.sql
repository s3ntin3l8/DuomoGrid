CREATE TABLE `travel_times` (
	`listing_id` text NOT NULL,
	`place_id` text NOT NULL,
	`mode` text NOT NULL,
	`listing_latitude` real NOT NULL,
	`listing_longitude` real NOT NULL,
	`place_latitude` real NOT NULL,
	`place_longitude` real NOT NULL,
	`seconds` integer,
	`fetched_at` text NOT NULL,
	PRIMARY KEY(`listing_id`, `place_id`, `mode`),
	FOREIGN KEY (`listing_id`) REFERENCES `listings`(`id`) ON UPDATE no action ON DELETE no action
);
