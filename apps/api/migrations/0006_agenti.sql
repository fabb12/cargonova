CREATE TABLE `agenti` (
	`id` text PRIMARY KEY NOT NULL,
	`nome` text NOT NULL,
	`email` text NOT NULL,
	`lingua` text DEFAULT 'en' NOT NULL,
	`modalita` text NOT NULL,
	`paesi` text NOT NULL,
	`attivo` integer DEFAULT true NOT NULL,
	`note` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `richieste_agenti` (
	`id` text PRIMARY KEY NOT NULL,
	`pratica_id` text NOT NULL,
	`agente_id` text,
	`agente_nome` text NOT NULL,
	`email` text NOT NULL,
	`codice` text NOT NULL,
	`modalita` text NOT NULL,
	`oggetto` text NOT NULL,
	`corpo` text NOT NULL,
	`stato` text NOT NULL,
	`inviata_at` text,
	`scadenza` text NOT NULL,
	`risposta_at` text,
	`quotazione` text,
	`costo` real,
	`valuta` text,
	`nota` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`pratica_id`) REFERENCES `pratiche`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`agente_id`) REFERENCES `agenti`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `richieste_agenti_codice_unique` ON `richieste_agenti` (`codice`);--> statement-breakpoint
CREATE INDEX `richieste_pratica_idx` ON `richieste_agenti` (`pratica_id`);--> statement-breakpoint
CREATE INDEX `richieste_scadenza_idx` ON `richieste_agenti` (`stato`,`scadenza`);