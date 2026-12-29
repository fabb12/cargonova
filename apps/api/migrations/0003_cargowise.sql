CREATE TABLE `cargowise_eventi` (
	`id` text PRIMARY KEY NOT NULL,
	`pratica_id` text NOT NULL,
	`direzione` text NOT NULL,
	`evento` text NOT NULL,
	`rif` text NOT NULL,
	`messaggio` text NOT NULL,
	`campi` text,
	`simulato` integer DEFAULT false NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`pratica_id`) REFERENCES `pratiche`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `cargowise_eventi_rif` ON `cargowise_eventi` (`pratica_id`,`rif`);--> statement-breakpoint
ALTER TABLE `documenti` ADD `fonte` text;--> statement-breakpoint
ALTER TABLE `documenti` ADD `cargowise_ref` text;--> statement-breakpoint
ALTER TABLE `pratiche` ADD `cargowise_id` text;