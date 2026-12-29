CREATE TABLE `posizioni` (
	`id` text PRIMARY KEY NOT NULL,
	`pratica_id` text NOT NULL,
	`mezzo` text NOT NULL,
	`lat` real NOT NULL,
	`lon` real NOT NULL,
	`rotta` real,
	`velocita_kn` real,
	`quota_ft` real,
	`rilevata_at` text NOT NULL,
	`fonte` text NOT NULL,
	FOREIGN KEY (`pratica_id`) REFERENCES `pratiche`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `posizioni_pratica_ora` ON `posizioni` (`pratica_id`,`mezzo`,`rilevata_at`);--> statement-breakpoint
ALTER TABLE `pratiche` ADD `nave` text;--> statement-breakpoint
ALTER TABLE `pratiche` ADD `mmsi` text;