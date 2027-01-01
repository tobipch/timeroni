CREATE TABLE `friend_messages` (
	`n` bigint AUTO_INCREMENT NOT NULL,
	`from_id` varchar(64) NOT NULL,
	`to_id` varchar(64) NOT NULL,
	`at` bigint NOT NULL,
	`id` varchar(40) NOT NULL,
	`text` text NOT NULL,
	`is_read` boolean NOT NULL,
	CONSTRAINT `friend_messages_n` PRIMARY KEY(`n`),
	CONSTRAINT `friend_messages_id` UNIQUE(`from_id`,`id`)
) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
ALTER TABLE `friend_messages` ADD CONSTRAINT `friend_messages_from_id_users_id_fk` FOREIGN KEY (`from_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `friend_messages` ADD CONSTRAINT `friend_messages_to_id_users_id_fk` FOREIGN KEY (`to_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `friend_messages_pair` ON `friend_messages` (`from_id`,`to_id`,`n`);--> statement-breakpoint
CREATE INDEX `friend_messages_to` ON `friend_messages` (`to_id`,`from_id`,`n`);--> statement-breakpoint
CREATE INDEX `friend_messages_at` ON `friend_messages` (`at`);