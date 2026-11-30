-- Compact sync storage (user request: more solves per GB). Rewrites every row once, lossless:
-- ids as packed uuids (22 base64url characters), solves in the compact format of
-- lib/sync/compactSolve.ts (the token table below is generated from it and checked by a unit test),
-- data as json text, 8-byte columns first (no alignment padding). Revisions stay, so clients pull
-- nothing again; the wire format they receive is unchanged (the server expands compact solves for
-- clients that do not ask for wire version 2).
CREATE FUNCTION timeroni_pack_uuid(s text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN s ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    THEN rtrim(translate(encode(decode(replace(s, '-', ''), 'hex'), 'base64'), '+/', '-_'), '=') ELSE s END
$$;--> statement-breakpoint
CREATE FUNCTION timeroni_encode_scramble(s text) RETURNS text LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  a_tokens text[] := ARRAY['R','R''','R2','L','L''','L2','U','U''','U2','D','D''','D2','F','F''','F2','B','B''','B2','Rw','Rw''','Rw2','Lw','Lw''','Lw2','Uw','Uw''','Uw2','Dw','Dw''','Dw2','Fw','Fw''','Fw2','Bw','Bw''','Bw2','3Rw','3Rw''','3Rw2','3Lw','3Lw''','3Lw2','3Uw','3Uw''','3Uw2','3Dw','3Dw''','3Dw2','3Fw','3Fw''','3Fw2','3Bw','3Bw''','3Bw2','x','x''','x2','y','y''','y2','z','z''','z2','R++','R--','D++','D--','r','r''','l','l''','u','u''','b','b'''];
  s_chars text := '!#$%&''()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[]^_`abcdefghijklm';
  part text;
  n_index int;
  s_code text := '';
BEGIN
  IF s IS NULL OR s = '' THEN RETURN NULL; END IF;
  -- Moves separated by single spaces or line breaks; anything else (double spaces, unknown notation)
  -- produces an empty or unknown part and stays plain text.
  FOREACH part IN ARRAY string_to_array(replace(s, E'\n', E' \n '), ' ') LOOP
    IF part = E'\n' THEN
      s_code := s_code || '~';
      CONTINUE;
    END IF;
    n_index := array_position(a_tokens, part);
    IF n_index IS NULL THEN RETURN NULL; END IF;
    s_code := s_code || substr(s_chars, n_index, 1);
  END LOOP;
  RETURN s_code;
END
$$;--> statement-breakpoint
CREATE FUNCTION timeroni_compact_solve(d jsonb, n_updated bigint) RETURNS text LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  s_out text;
  s_time text := d->>'timeMs';
  s_code text;
  a_phases jsonb;
  n_phases int;
BEGIN
  IF NOT (d ? 'timeMs') THEN RETURN d::text; END IF;
  s_out := '{"s":' || to_json(timeroni_pack_uuid(d->>'sessionId'))::text || ',"t":' || s_time;
  IF d->>'penalty' = 'plus2' THEN s_out := s_out || ',"p":1';
  ELSIF d->>'penalty' = 'dnf' THEN s_out := s_out || ',"p":2';
  END IF;
  IF d->>'event' IS DISTINCT FROM '333' THEN s_out := s_out || ',"e":' || to_json(d->>'event')::text; END IF;
  IF coalesce(d->>'scramble', '') <> '' THEN
    s_code := timeroni_encode_scramble(d->>'scramble');
    IF s_code IS NOT NULL THEN s_out := s_out || ',"q":' || to_json(s_code)::text;
    ELSE s_out := s_out || ',"x":' || to_json(d->>'scramble')::text;
    END IF;
  END IF;
  IF d ? 'comment' THEN s_out := s_out || ',"c":' || to_json(d->>'comment')::text; END IF;
  IF jsonb_typeof(d->'phasesMs') = 'array' THEN
    a_phases := d->'phasesMs';
    n_phases := jsonb_array_length(a_phases);
    IF n_phases > 1 AND a_phases->>(n_phases - 1) = s_time THEN
      s_out := s_out || ',"h":[' || (SELECT string_agg(e, ',' ORDER BY i) FROM jsonb_array_elements_text(a_phases) WITH ORDINALITY AS x(e, i) WHERE i < n_phases) || ']';
    ELSE
      s_out := s_out || ',"H":[' || coalesce((SELECT string_agg(e, ',' ORDER BY i) FROM jsonb_array_elements_text(a_phases) WITH ORDINALITY AS x(e, i)), '') || ']';
    END IF;
  END IF;
  IF d ? 'roundId' THEN s_out := s_out || ',"r":' || to_json(timeroni_pack_uuid(d->>'roundId'))::text; END IF;
  IF (d->>'createdAt')::bigint <> n_updated THEN s_out := s_out || ',"d":' || (n_updated - (d->>'createdAt')::bigint)::text; END IF;
  RETURN s_out || '}';
END
$$;--> statement-breakpoint
CREATE TABLE "sync_records_compact" (
	"updated_at" bigint NOT NULL,
	"rev" bigint DEFAULT nextval('sync_rev') NOT NULL,
	"user_id" text NOT NULL,
	"kind" text NOT NULL,
	"id" text NOT NULL,
	"deleted" boolean NOT NULL,
	"data" json NOT NULL
);--> statement-breakpoint
INSERT INTO "sync_records_compact" ("updated_at", "rev", "user_id", "kind", "id", "deleted", "data")
SELECT "updated_at", "rev", "user_id", "kind", timeroni_pack_uuid("id"), "deleted",
  (CASE WHEN "kind" = 'solve' THEN timeroni_compact_solve("data", "updated_at") ELSE "data"::text END)::json
FROM "sync_records" ORDER BY "user_id", "kind", timeroni_pack_uuid("id");--> statement-breakpoint
DROP TABLE "sync_records";--> statement-breakpoint
ALTER TABLE "sync_records_compact" RENAME TO "sync_records";--> statement-breakpoint
ALTER TABLE "sync_records" ADD CONSTRAINT "sync_records_user_id_kind_id_pk" PRIMARY KEY("user_id","kind","id");--> statement-breakpoint
ALTER TABLE "sync_records" ADD CONSTRAINT "sync_records_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sync_records_user_rev" ON "sync_records" USING btree ("user_id","rev");--> statement-breakpoint
DROP FUNCTION timeroni_compact_solve(jsonb, bigint);--> statement-breakpoint
DROP FUNCTION timeroni_encode_scramble(text);--> statement-breakpoint
DROP FUNCTION timeroni_pack_uuid(text);
