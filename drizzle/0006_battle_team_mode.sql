ALTER TABLE "cb_rooms" ADD COLUMN "mode" text DEFAULT 'battle' NOT NULL;--> statement-breakpoint
ALTER TABLE "cb_rounds" ADD COLUMN "mode" text DEFAULT 'battle' NOT NULL;