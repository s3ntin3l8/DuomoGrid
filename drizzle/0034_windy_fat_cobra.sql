CREATE TABLE `financing_offers` (
	`id` text PRIMARY KEY NOT NULL,
	`listing_id` text NOT NULL,
	`lender` text NOT NULL,
	`loan_eur` real NOT NULL,
	`interest_percent` real NOT NULL,
	`fixed_years` integer NOT NULL,
	`repayment_percent` real NOT NULL,
	`monthly_eur` real,
	`valid_until` text,
	`note` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`listing_id`) REFERENCES `listings`(`id`) ON UPDATE no action ON DELETE no action
);
