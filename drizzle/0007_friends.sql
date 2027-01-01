CREATE TABLE `friend_asks` (
	`from_id` varchar(64) NOT NULL,
	`to_id` varchar(64) NOT NULL,
	`at` bigint NOT NULL,
	`kind` varchar(16) NOT NULL,
	`code` varchar(8) NOT NULL,
	`race` json,
	`answer` varchar(8) NOT NULL,
	CONSTRAINT `friend_asks_from_id_to_id_pk` PRIMARY KEY(`from_id`,`to_id`)
) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE TABLE `friend_feed` (
	`n` bigint AUTO_INCREMENT NOT NULL,
	`user_id` varchar(64) NOT NULL,
	`at` bigint NOT NULL,
	`kind` varchar(8) NOT NULL,
	`id` varchar(40) NOT NULL,
	`data` json NOT NULL,
	CONSTRAINT `friend_feed_n` PRIMARY KEY(`n`)
) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE TABLE `friend_status` (
	`user_id` varchar(64) NOT NULL,
	`code` varchar(16) NOT NULL,
	`prefs` json,
	`last_seen` bigint NOT NULL,
	`now` json,
	`started_at` bigint,
	`numbers` json,
	CONSTRAINT `friend_status_user_id` PRIMARY KEY(`user_id`),
	CONSTRAINT `friend_status_code_unique` UNIQUE(`code`)
) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE TABLE `friends` (
	`user_id` varchar(64) NOT NULL,
	`friend_id` varchar(64) NOT NULL,
	`at` bigint NOT NULL,
	`is_on` boolean NOT NULL,
	`blind` boolean NOT NULL,
	CONSTRAINT `friends_user_id_friend_id_pk` PRIMARY KEY(`user_id`,`friend_id`)
) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
ALTER TABLE `friend_asks` ADD CONSTRAINT `friend_asks_from_id_users_id_fk` FOREIGN KEY (`from_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `friend_asks` ADD CONSTRAINT `friend_asks_to_id_users_id_fk` FOREIGN KEY (`to_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `friend_feed` ADD CONSTRAINT `friend_feed_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `friend_status` ADD CONSTRAINT `friend_status_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `friends` ADD CONSTRAINT `friends_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `friends` ADD CONSTRAINT `friends_friend_id_users_id_fk` FOREIGN KEY (`friend_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `friend_asks_to` ON `friend_asks` (`to_id`);--> statement-breakpoint
CREATE INDEX `friend_feed_user` ON `friend_feed` (`user_id`,`n`);--> statement-breakpoint
CREATE INDEX `friend_feed_at` ON `friend_feed` (`at`);--> statement-breakpoint
CREATE INDEX `friends_friend` ON `friends` (`friend_id`);