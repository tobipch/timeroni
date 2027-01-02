ALTER TABLE `mp_rooms` ADD `event` varchar(16) DEFAULT '333' NOT NULL;--> statement-breakpoint
ALTER TABLE `mp_rooms` ADD `notice` json;--> statement-breakpoint
ALTER TABLE `mp_rounds` ADD `event` varchar(16) DEFAULT '333' NOT NULL;