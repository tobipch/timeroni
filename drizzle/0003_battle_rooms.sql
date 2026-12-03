CREATE TABLE "cb_members" (
	"last_seen" bigint NOT NULL,
	"joined_at" bigint NOT NULL,
	"room" text NOT NULL,
	"pid" text NOT NULL,
	"name" text NOT NULL,
	"token_hash" text NOT NULL,
	"since" integer NOT NULL,
	"active" boolean NOT NULL,
	CONSTRAINT "cb_members_room_pid_pk" PRIMARY KEY("room","pid")
);
--> statement-breakpoint
CREATE TABLE "cb_results" (
	"room" text NOT NULL,
	"round" integer NOT NULL,
	"pid" text NOT NULL,
	"ms" integer NOT NULL,
	CONSTRAINT "cb_results_room_round_pid_pk" PRIMARY KEY("room","round","pid")
);
--> statement-breakpoint
CREATE TABLE "cb_rooms" (
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL,
	"code" text PRIMARY KEY NOT NULL,
	"round" integer NOT NULL,
	"version" integer NOT NULL,
	"event" text NOT NULL,
	"scramble" text,
	"notice" json
);
--> statement-breakpoint
CREATE TABLE "cb_rounds" (
	"room" text NOT NULL,
	"n" integer NOT NULL,
	"event" text NOT NULL,
	"scramble" text NOT NULL,
	"entries" json NOT NULL,
	CONSTRAINT "cb_rounds_room_n_pk" PRIMARY KEY("room","n")
);
--> statement-breakpoint
ALTER TABLE "cb_members" ADD CONSTRAINT "cb_members_room_cb_rooms_code_fk" FOREIGN KEY ("room") REFERENCES "public"."cb_rooms"("code") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cb_results" ADD CONSTRAINT "cb_results_room_cb_rooms_code_fk" FOREIGN KEY ("room") REFERENCES "public"."cb_rooms"("code") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cb_rounds" ADD CONSTRAINT "cb_rounds_room_cb_rooms_code_fk" FOREIGN KEY ("room") REFERENCES "public"."cb_rooms"("code") ON DELETE cascade ON UPDATE no action;