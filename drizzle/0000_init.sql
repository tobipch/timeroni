CREATE SEQUENCE `sync_rev` START WITH 1 INCREMENT BY 1 NOCACHE;
--> statement-breakpoint
CREATE TABLE `cb_members` (
	`room` varchar(8) NOT NULL,
	`pid` varchar(64) NOT NULL,
	`last_seen` bigint NOT NULL,
	`joined_at` bigint NOT NULL,
	`name` text NOT NULL,
	`token_hash` varchar(64) NOT NULL,
	`since` int NOT NULL,
	`active` boolean NOT NULL,
	CONSTRAINT `cb_members_room_pid_pk` PRIMARY KEY(`room`,`pid`)
) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE TABLE `cb_results` (
	`room` varchar(8) NOT NULL,
	`round` int NOT NULL,
	`pid` varchar(64) NOT NULL,
	`ms` int NOT NULL,
	CONSTRAINT `cb_results_room_round_pid_pk` PRIMARY KEY(`room`,`round`,`pid`)
) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE TABLE `cb_rooms` (
	`code` varchar(8) NOT NULL,
	`created_at` bigint NOT NULL,
	`updated_at` bigint NOT NULL,
	`round` int NOT NULL,
	`version` int NOT NULL,
	`event` varchar(16) NOT NULL,
	`scramble` text,
	`notice` json,
	`mode` varchar(16) NOT NULL DEFAULT 'battle',
	CONSTRAINT `cb_rooms_code` PRIMARY KEY(`code`)
) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE TABLE `cb_rounds` (
	`room` varchar(8) NOT NULL,
	`n` int NOT NULL,
	`event` varchar(16) NOT NULL,
	`scramble` text NOT NULL,
	`entries` json NOT NULL,
	`mode` varchar(16) NOT NULL DEFAULT 'battle',
	CONSTRAINT `cb_rounds_room_n_pk` PRIMARY KEY(`room`,`n`)
) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE TABLE `mp_members` (
	`room` varchar(8) NOT NULL,
	`pid` varchar(64) NOT NULL,
	`last_seen` bigint NOT NULL,
	`joined_at` bigint NOT NULL,
	`name` text NOT NULL,
	`token_hash` varchar(64) NOT NULL,
	`since` int NOT NULL,
	`active` boolean NOT NULL,
	CONSTRAINT `mp_members_room_pid_pk` PRIMARY KEY(`room`,`pid`)
) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE TABLE `mp_results` (
	`room` varchar(8) NOT NULL,
	`round` int NOT NULL,
	`pid` varchar(64) NOT NULL,
	`ms` int NOT NULL,
	CONSTRAINT `mp_results_room_round_pid_pk` PRIMARY KEY(`room`,`round`,`pid`)
) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE TABLE `mp_rooms` (
	`code` varchar(8) NOT NULL,
	`created_at` bigint NOT NULL,
	`updated_at` bigint NOT NULL,
	`round` int NOT NULL,
	`version` int NOT NULL,
	`story` json,
	CONSTRAINT `mp_rooms_code` PRIMARY KEY(`code`)
) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE TABLE `mp_rounds` (
	`room` varchar(8) NOT NULL,
	`n` int NOT NULL,
	`roster` text NOT NULL,
	`entries` json NOT NULL,
	CONSTRAINT `mp_rounds_room_n_pk` PRIMARY KEY(`room`,`n`)
) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE TABLE `rate_limits` (
	`user_id` varchar(128) NOT NULL,
	`count` int NOT NULL,
	`window_start` bigint NOT NULL,
	CONSTRAINT `rate_limits_user_id` PRIMARY KEY(`user_id`)
) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE TABLE `sync_records` (
	`user_id` varchar(64) NOT NULL,
	`kind` varchar(16) NOT NULL,
	`id` varchar(64) NOT NULL,
	`updated_at` bigint NOT NULL,
	`rev` bigint NOT NULL DEFAULT next value for sync_rev,
	`deleted` boolean NOT NULL,
	`data` json NOT NULL,
	CONSTRAINT `sync_records_user_id_kind_id_pk` PRIMARY KEY(`user_id`,`kind`,`id`)
) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE TABLE `users` (
	`id` varchar(64) NOT NULL,
	`wca_id` varchar(16),
	`name` text NOT NULL,
	`avatar_url` text,
	`created_at` bigint NOT NULL,
	`updated_at` bigint NOT NULL,
	`last_sync_at` bigint,
	CONSTRAINT `users_id` PRIMARY KEY(`id`)
) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE TABLE `vitals` (
	`id` bigint AUTO_INCREMENT NOT NULL,
	`at` bigint NOT NULL,
	`route` varchar(32) NOT NULL,
	`device` varchar(16) NOT NULL,
	`solves` varchar(16) NOT NULL,
	`lcp` int,
	`fcp` int,
	`ttfb` int,
	`inp` int,
	`cls` double,
	`scramble` int,
	CONSTRAINT `vitals_id` PRIMARY KEY(`id`)
) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
ALTER TABLE `cb_members` ADD CONSTRAINT `cb_members_room_cb_rooms_code_fk` FOREIGN KEY (`room`) REFERENCES `cb_rooms`(`code`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `cb_results` ADD CONSTRAINT `cb_results_room_cb_rooms_code_fk` FOREIGN KEY (`room`) REFERENCES `cb_rooms`(`code`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `cb_rounds` ADD CONSTRAINT `cb_rounds_room_cb_rooms_code_fk` FOREIGN KEY (`room`) REFERENCES `cb_rooms`(`code`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `mp_members` ADD CONSTRAINT `mp_members_room_mp_rooms_code_fk` FOREIGN KEY (`room`) REFERENCES `mp_rooms`(`code`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `mp_results` ADD CONSTRAINT `mp_results_room_mp_rooms_code_fk` FOREIGN KEY (`room`) REFERENCES `mp_rooms`(`code`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `mp_rounds` ADD CONSTRAINT `mp_rounds_room_mp_rooms_code_fk` FOREIGN KEY (`room`) REFERENCES `mp_rooms`(`code`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `sync_records` ADD CONSTRAINT `sync_records_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `sync_records_user_rev` ON `sync_records` (`user_id`,`rev`);--> statement-breakpoint
CREATE INDEX `vitals_at` ON `vitals` (`at`);