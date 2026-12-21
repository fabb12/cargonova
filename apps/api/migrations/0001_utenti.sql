CREATE TABLE `sessioni` (
	`id` text PRIMARY KEY NOT NULL,
	`utente_id` text NOT NULL,
	`scadenza` text NOT NULL,
	`user_agent` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`utente_id`) REFERENCES `utenti`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `sessioni_utente_idx` ON `sessioni` (`utente_id`);--> statement-breakpoint
CREATE TABLE `utenti` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`nome` text NOT NULL,
	`ruolo` text DEFAULT 'operatore' NOT NULL,
	`password_hash` text NOT NULL,
	`attivo` integer DEFAULT true NOT NULL,
	`cambio_password` integer DEFAULT false NOT NULL,
	`tentativi_falliti` integer DEFAULT 0 NOT NULL,
	`bloccato_fino` text,
	`ultimo_accesso` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `utenti_email_unique` ON `utenti` (`email`);