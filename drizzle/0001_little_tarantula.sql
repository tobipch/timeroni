CREATE TABLE `feedback` (
	`id` bigint AUTO_INCREMENT NOT NULL,
	`at` bigint NOT NULL,
	`text` text NOT NULL,
	`device` varchar(16) NOT NULL,
	`installed` boolean NOT NULL,
	`done` boolean NOT NULL,
	CONSTRAINT `feedback_id` PRIMARY KEY(`id`)
) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
--> statement-breakpoint
CREATE INDEX `feedback_at` ON `feedback` (`at`);