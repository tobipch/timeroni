# Export, import and backup

Export formats, import, backup reminder. Moved from CLAUDE.md; its rules and conventions apply here too.

- **Day export** (Stats > DAILY, "Export day (CSV)"): one day's solves as CSV with Session and Event columns;
  rules in `docs/stats.md` (Daily stats).
- **Export** (package 6e, CubeTime's export flow; export half of Phase 5): "Import & Export" bubble top
  left in Sessions -> Export Sessions -> /export: "Select Sessions for Export" (Continue) -> "Select Export Types" (Confirm Export) ->
  "Successfully exported!" / "Oops! Export failed..." (Take me home). Formats: "CSV (generic)" (CubeTime's
  columns plus Penalty; Time = raw seconds, Date = ISO UTC; one file per session, several zipped; text
  that starts like a formula gets a leading '), "ODF (MS Excel/Google Sheets)" (one sheet per session,
  own stored-zip writer), "JSON (csTimer)" (csTimer's session layout and scramble type ids), "JSON
  (Timeroni backup)" (every field, also solves in the trash; optional `algEdits`, the Alg Trainer's own algorithms, and `algLearn`, its Learn progress, merged per case on import). Only the
  backup contains trashed solves.
  ODS: every line of a scramble or comment is its own paragraph (MultiBLD, relay).
  Phases (user request; CubeTime exports none): CSV and ODS add "Phase 1".."Phase n" (durations in
  seconds) when a session has multiphase solves; csTimer JSON appends the cumulative split points newest
  first after the time ([0, 40000, 25000, 10000]). The csTimer import reads them back (any order) and
  creates a new session as multiphase with that many phases.
  Files go to the share sheet on touch devices (installed PWAs cannot download reliably), else downloads.
  The header bubble is "Import & Export" (CubeTime's own, commented-out label) with a menu: Export Sessions,
  Import Sessions.
- **Import** (Phase 5; CubeTime has none): /import -> "Choose File" (Timeroni backup or csTimer export,
  or "Share to Timeroni" from another Android app (see `docs/ui.md`, share target),
  .json/.txt, at most 50 MB, 1000 sessions, 1M solves; every record validated with Zod, invalid ones
  skipped and counted) -> preview per session (new / adds to existing, new solves, duplicates skipped,
  unknown csTimer type = 3x3) -> "Import" (one Dexie transaction, `DataStore.importData`, re-planned
  against current data;
  2026-12-30: read, checked and written in short parts with "Importing N %", so 30,000 solves no longer freeze the page, still all or nothing). Duplicates: backup records by id (a stored record is replaced only by a newer
  updatedAt), csTimer solves by second + time + scramble against everything stored and earlier in the
  file. csTimer sessions merge into a session with the same name and event (re-import adds nothing);
  new sessions are created only when solves go into them. When a new one stands next to others of its kind, the
  end screen offers "Merge Sessions" (docs/ui.md). Imported sessions keep their ids (backup).
- **Backup reminder** (spec; not shown while signed in to WCA sync, bug hunt 2026-12-17): settings `nLastBackupAt` / `nBackupReminderAt`. The 30 days start on the
  first visit of the Sessions tab; a Timeroni backup of all sessions restarts them; "Not Now" waits 7
  days. Due + solves -> card at the top of the Sessions tab ("Last backup: never / n days ago", "Back Up
  Now" = one-tap backup of everything, "Not Now").
- **Share needs a tap** (bug hunt 2026-12-17): iOS Safari (and Chrome) open the share sheet only right after a
  tap; a large export or the "Share Solve" image can take longer and failed with NotAllowedError. `saveFiles`
  then throws `ShareNeedsTapError` with the ready files: the export shows "Save Export", the Time Detail says
  "Image ready: tap Share Solve again", and that tap shares at once. A backup counts once it is saved.
- Backup import brings back solves and sessions that are in the trash but not deleted in the file, with a new
  `updatedAt` so they also win on the other devices (2026-12-23; before, they counted as duplicates).
- Chrome on Android refuses to share JSON and ODS (NotAllowedError although `canShare()` is true): when the refusal
  comes right after a tap, `saveFiles` downloads the files instead of asking for another tap (2026-12-23).
