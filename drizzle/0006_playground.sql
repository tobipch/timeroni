CREATE TABLE `pg_feed` (
	`room` varchar(8) NOT NULL,
	`n` int NOT NULL,
	`data` json NOT NULL,
	CONSTRAINT `pg_feed_room_n_pk` PRIMARY KEY(`room`,`n`)
);
--> statement-breakpoint
CREATE TABLE `pg_members` (
	`room` varchar(8) NOT NULL,
	`pid` varchar(64) NOT NULL,
	`last_seen` bigint NOT NULL,
	`joined_at` bigint NOT NULL,
	`name` text NOT NULL,
	`token_hash` varchar(64) NOT NULL,
	`since` int NOT NULL,
	`active` boolean NOT NULL,
	`event` varchar(16),
	`best` int,
	`log` json,
	`scramble` text,
	`started_at` bigint,
	CONSTRAINT `pg_members_room_pid_pk` PRIMARY KEY(`room`,`pid`)
);
--> statement-breakpoint
CREATE TABLE `pg_rooms` (
	`code` varchar(8) NOT NULL,
	`created_at` bigint NOT NULL,
	`updated_at` bigint NOT NULL,
	`version` int NOT NULL,
	`kind` varchar(16) NOT NULL,
	`feed_n` int NOT NULL,
	`game_n` int NOT NULL,
	`game` json,
	CONSTRAINT `pg_rooms_code` PRIMARY KEY(`code`)
);
--> statement-breakpoint
ALTER TABLE `pg_feed` ADD CONSTRAINT `pg_feed_room_pg_rooms_code_fk` FOREIGN KEY (`room`) REFERENCES `pg_rooms`(`code`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `pg_members` ADD CONSTRAINT `pg_members_room_pg_rooms_code_fk` FOREIGN KEY (`room`) REFERENCES `pg_rooms`(`code`) ON DELETE cascade ON UPDATE no action;