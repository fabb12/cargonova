CREATE TABLE `checklist_step` (
	`id` text PRIMARY KEY NOT NULL,
	`pratica_id` text NOT NULL,
	`step` integer NOT NULL,
	`stato` text DEFAULT 'da_fare' NOT NULL,
	`completato_at` text,
	`completato_da` text,
	`alert_ai` text,
	`note` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`pratica_id`) REFERENCES `pratiche`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `checklist_pratica_step` ON `checklist_step` (`pratica_id`,`step`);--> statement-breakpoint
CREATE TABLE `documenti` (
	`id` text PRIMARY KEY NOT NULL,
	`pratica_id` text NOT NULL,
	`tipo` text NOT NULL,
	`nome_file` text NOT NULL,
	`mime` text,
	`dimensione` integer,
	`storage_key` text,
	`estratto` text,
	`estratto_da` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`pratica_id`) REFERENCES `pratiche`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `documenti_pratica_idx` ON `documenti` (`pratica_id`);--> statement-breakpoint
CREATE TABLE `email_inbox` (
	`id` text PRIMARY KEY NOT NULL,
	`message_id` text NOT NULL,
	`mittente` text,
	`oggetto` text,
	`corpo` text,
	`ricevuta_at` text,
	`stato` text DEFAULT 'nuova' NOT NULL,
	`classificazione` text,
	`pratica_id` text,
	`errore` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `email_inbox_message_id_unique` ON `email_inbox` (`message_id`);--> statement-breakpoint
CREATE TABLE `impostazioni` (
	`chiave` text PRIMARY KEY NOT NULL,
	`valore` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `llm_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`task` text NOT NULL,
	`provider` text NOT NULL,
	`model` text NOT NULL,
	`input_tokens` integer,
	`output_tokens` integer,
	`latency_ms` integer,
	`ok` integer NOT NULL,
	`errore` text,
	`pratica_id` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `pratiche` (
	`id` text PRIMARY KEY NOT NULL,
	`numero_file` text,
	`stato` text DEFAULT 'bozza' NOT NULL,
	`livello` integer DEFAULT 1 NOT NULL,
	`cliente_nome` text,
	`cliente_azienda` text,
	`cliente_email` text,
	`modalita` text,
	`incoterm` text,
	`origine` text,
	`destinazione` text,
	`merce` text,
	`peso_kg` real,
	`cbm` real,
	`adr` integer DEFAULT false NOT NULL,
	`vettore` text,
	`booking_ref` text,
	`etd` text,
	`atd` text,
	`eta` text,
	`ata` text,
	`valuta` text DEFAULT 'CHF' NOT NULL,
	`totale_offerta` real,
	`rfq` text,
	`origine_richiesta` text DEFAULT 'manuale' NOT NULL,
	`note` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `pratiche_numero_file_unique` ON `pratiche` (`numero_file`);--> statement-breakpoint
CREATE INDEX `pratiche_livello_idx` ON `pratiche` (`stato`,`livello`);--> statement-breakpoint
CREATE TABLE `tariffari` (
	`id` text PRIMARY KEY NOT NULL,
	`nome` text NOT NULL,
	`tipo` text NOT NULL,
	`modalita` text,
	`origine` text,
	`destinazione` text,
	`valuta` text NOT NULL,
	`dati` text NOT NULL,
	`fornitore` text,
	`valido_dal` text,
	`valido_al` text,
	`fonte` text DEFAULT 'manuale' NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `voci_economiche` (
	`id` text PRIMARY KEY NOT NULL,
	`pratica_id` text NOT NULL,
	`tipo` text NOT NULL,
	`fase` text NOT NULL,
	`codice` text,
	`descrizione` text NOT NULL,
	`categoria` text DEFAULT 'other' NOT NULL,
	`importo` real NOT NULL,
	`valuta` text NOT NULL,
	`importo_pratica` real NOT NULL,
	`fornitore` text,
	`fonte` text DEFAULT 'manuale' NOT NULL,
	`extra` integer DEFAULT false NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`pratica_id`) REFERENCES `pratiche`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `voci_pratica_idx` ON `voci_economiche` (`pratica_id`);