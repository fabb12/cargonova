CREATE TABLE `offerte` (
	`id` text PRIMARY KEY NOT NULL,
	`pratica_id` text NOT NULL,
	`numero` text NOT NULL,
	`revisione` integer DEFAULT 1 NOT NULL,
	`stato` text DEFAULT 'generata' NOT NULL,
	`token` text NOT NULL,
	`dati` text NOT NULL,
	`preventivo` text NOT NULL,
	`costo` real NOT NULL,
	`margine` real NOT NULL,
	`totale` real NOT NULL,
	`valuta` text NOT NULL,
	`valida_fino` text NOT NULL,
	`accettata_at` text,
	`accettata_da` text,
	`accettata_via` text,
	`notifica_vista` integer DEFAULT false NOT NULL,
	`creata_da` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`pratica_id`) REFERENCES `pratiche`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `offerte_token_unique` ON `offerte` (`token`);--> statement-breakpoint
CREATE INDEX `offerte_pratica_idx` ON `offerte` (`pratica_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `offerte_numero_rev` ON `offerte` (`numero`,`revisione`);--> statement-breakpoint
ALTER TABLE `email_inbox` ADD `direzione` text;--> statement-breakpoint
ALTER TABLE `pratiche` ADD `direzione` text;--> statement-breakpoint
ALTER TABLE `pratiche` ADD `volo` text;--> statement-breakpoint
ALTER TABLE `pratiche` ADD `awb` text;--> statement-breakpoint
ALTER TABLE `pratiche` ADD `preventivo` text;--> statement-breakpoint
ALTER TABLE `pratiche` ADD `fatture_verificate_at` text;--> statement-breakpoint
ALTER TABLE `pratiche` ADD `fatture_verificate_da` text;--> statement-breakpoint
ALTER TABLE `voci_economiche` ADD `numero_documento` text;--> statement-breakpoint
UPDATE `pratiche` SET `direzione` = CASE
	WHEN json_extract(`origine`,'$.country') = json_extract(`destinazione`,'$.country') THEN NULL
	WHEN json_extract(`destinazione`,'$.country') = 'CH' THEN 'import'
	WHEN json_extract(`origine`,'$.country') = 'CH' THEN 'export'
	WHEN json_extract(`destinazione`,'$.country') = 'IT' AND json_extract(`origine`,'$.country') IS NOT NULL THEN 'import'
	WHEN json_extract(`origine`,'$.country') = 'IT' AND json_extract(`destinazione`,'$.country') IS NOT NULL THEN 'export'
	ELSE NULL END;
