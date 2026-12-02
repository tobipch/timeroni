CREATE TABLE "mp_members" (
	"last_seen" bigint NOT NULL,
	"joined_at" bigint NOT NULL,
	"room" text NOT NULL,
	"pid" text NOT NULL,
	"name" text NOT NULL,
	"token_hash" text NOT NULL,
	"since" integer NOT NULL,
	"active" boolean NOT NULL,
	CONSTRAINT "mp_members_room_pid_pk" PRIMARY KEY("room","pid")
);
--> statement-breakpoint
CREATE TABLE "mp_results" (
	"room" text NOT NULL,
	"round" integer NOT NULL,
	"pid" text NOT NULL,
	"ms" integer NOT NULL,
	CONSTRAINT "mp_results_room_round_pid_pk" PRIMARY KEY("room","round","pid")
);
--> statement-breakpoint
CREATE TABLE "mp_rooms" (
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL,
	"code" text PRIMARY KEY NOT NULL,
	"round" integer NOT NULL,
	"version" integer NOT NULL,
	"story" json
);
--> statement-breakpoint
CREATE TABLE "mp_rounds" (
	"room" text NOT NULL,
	"n" integer NOT NULL,
	"roster" text NOT NULL,
	"entries" json NOT NULL,
	CONSTRAINT "mp_rounds_room_n_pk" PRIMARY KEY("room","n")
);
--> statement-breakpoint
ALTER TABLE "mp_members" ADD CONSTRAINT "mp_members_room_mp_rooms_code_fk" FOREIGN KEY ("room") REFERENCES "public"."mp_rooms"("code") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mp_results" ADD CONSTRAINT "mp_results_room_mp_rooms_code_fk" FOREIGN KEY ("room") REFERENCES "public"."mp_rooms"("code") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mp_rounds" ADD CONSTRAINT "mp_rounds_room_mp_rooms_code_fk" FOREIGN KEY ("room") REFERENCES "public"."mp_rooms"("code") ON DELETE cascade ON UPDATE no action;