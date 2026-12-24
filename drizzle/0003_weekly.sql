CREATE TABLE `wc_attempts` (
	`week` int NOT NULL,
	`event` varchar(16) NOT NULL,
	`user_id` varchar(64) NOT NULL,
	`n` int NOT NULL,
	`started_at` bigint NOT NULL,
	`done_at` bigint,
	`ms` int NOT NULL,
	`penalty` varchar(8) NOT NULL,
	`solved` int,
	`cubes` int,
	`solution` text,
	CONSTRAINT `wc_attempts_week_event_user_id_n_pk` PRIMARY KEY(`week`,`event`,`user_id`,`n`)
) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE TABLE `wc_entries` (
	`week` int NOT NULL,
	`event` varchar(16) NOT NULL,
	`user_id` varchar(64) NOT NULL,
	`status` varchar(16) NOT NULL,
	`official` int,
	`usual` int,
	CONSTRAINT `wc_entries_week_event_user_id_pk` PRIMARY KEY(`week`,`event`,`user_id`)
) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE TABLE `wc_scrambles` (
	`week` int NOT NULL,
	`event` varchar(16) NOT NULL,
	`n` int NOT NULL,
	`scramble` text NOT NULL,
	CONSTRAINT `wc_scrambles_week_event_n_pk` PRIMARY KEY(`week`,`event`,`n`)
) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
ALTER TABLE `wc_attempts` ADD CONSTRAINT `wc_attempts_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `wc_entries` ADD CONSTRAINT `wc_entries_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `wc_entries_status` ON `wc_entries` (`status`);