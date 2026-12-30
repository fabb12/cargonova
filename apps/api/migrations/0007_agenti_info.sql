CREATE TABLE `agenti_email` (
	`email` text PRIMARY KEY NOT NULL,
	`agente_id` text NOT NULL,
	FOREIGN KEY (`agente_id`) REFERENCES `agenti`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `agenti_email_agente_idx` ON `agenti_email` (`agente_id`);--> statement-breakpoint
CREATE TABLE `agenti_info` (
	`agente_id` text PRIMARY KEY NOT NULL,
	`sito` text,
	`dati` text,
	`fonti` text NOT NULL,
	`errore` text,
	`aggiornato_at` text NOT NULL,
	FOREIGN KEY (`agente_id`) REFERENCES `agenti`(`id`) ON UPDATE no action ON DELETE cascade
);
