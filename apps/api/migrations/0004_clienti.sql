CREATE TABLE `clienti` (
	`id` text PRIMARY KEY NOT NULL,
	`nome` text NOT NULL,
	`chiave` text,
	`telefono` text,
	`indirizzo` text,
	`piva` text,
	`note` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`updated_at` text DEFAULT '' NOT NULL
);
--> statement-breakpoint
CREATE INDEX `clienti_chiave_idx` ON `clienti` (`chiave`);--> statement-breakpoint
CREATE TABLE `clienti_contatti` (
	`id` text PRIMARY KEY NOT NULL,
	`cliente_id` text NOT NULL,
	`email` text NOT NULL,
	`dominio` text,
	`nome` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`cliente_id`) REFERENCES `clienti`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `clienti_contatti_email_unique` ON `clienti_contatti` (`email`);--> statement-breakpoint
CREATE INDEX `contatti_cliente_idx` ON `clienti_contatti` (`cliente_id`);--> statement-breakpoint
CREATE INDEX `contatti_dominio_idx` ON `clienti_contatti` (`dominio`);--> statement-breakpoint
ALTER TABLE `email_inbox` ADD `cliente_id` text REFERENCES clienti(id) ON DELETE set null;--> statement-breakpoint
CREATE INDEX `email_cliente_idx` ON `email_inbox` (`cliente_id`);--> statement-breakpoint
ALTER TABLE `pratiche` ADD `cliente_id` text REFERENCES clienti(id) ON DELETE set null;--> statement-breakpoint
ALTER TABLE `pratiche` ADD `updated_at` text DEFAULT '' NOT NULL;--> statement-breakpoint
CREATE INDEX `pratiche_cliente_idx` ON `pratiche` (`cliente_id`);--> statement-breakpoint
-- Finora ogni modifica sovrascriveva la data di creazione: quella vera è nella checklist, nata con la pratica
UPDATE `pratiche` SET `updated_at` = `created_at`, `created_at` = coalesce((SELECT min(c.`created_at`) FROM `checklist_step` c WHERE c.`pratica_id` = `pratiche`.`id`), `created_at`);
