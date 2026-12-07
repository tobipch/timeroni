CREATE TABLE "vitals" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "vitals_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"at" bigint NOT NULL,
	"route" text NOT NULL,
	"device" text NOT NULL,
	"solves" text NOT NULL,
	"lcp" integer,
	"fcp" integer,
	"ttfb" integer,
	"inp" integer,
	"cls" real,
	"scramble" integer
);
--> statement-breakpoint
CREATE INDEX "vitals_at" ON "vitals" USING btree ("at");