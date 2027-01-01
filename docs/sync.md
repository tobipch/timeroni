# WCA login, sync and admin

WCA sign-in, sync protocol and storage, sync nudge, admin page. Moved from CLAUDE.md; its rules and
conventions apply here too.

- **WCA login and sync** (Phase 6, spec; CubeTime has none): optional; without sign-in nothing leaves the
  device. Auth.js v5 (pinned beta, the App Router version) with an own WCA OAuth provider (scope `public`,
  `checks: state`), JWT sessions; at sign-in the `users` row gets WCA user id, WCA ID, name and avatar URL
  only. MariaDB + Drizzle (`mysql2`; Neon Postgres until 2026-12-22, see "Database move"): one table
  `sync_records` (user, kind = session / solve / settings, id, data json, updatedAt, deleted, rev from the global
  sequence `sync_rev`), `users`, `rate_limits` (60 requests / minute / user, works across server instances).
  - Client: Dexie v2 adds `outbox` (the spec's dirty flag, written in the same transaction as every local
    change) and meta `sync` ({sUserId, nLastRev}). A round pushes up to 499 outbox records + the settings
    record, the server merges them in one transaction under a per-user advisory lock (so a user's revs
    grow in commit order), returns rejected (winning server) versions and everything after lastRev
    (pages of 1000). The server returns every upload once more as a record after lastRev; records the
    device already has with the same content change nothing (no write, no re-render, no reload), and other
    pulled solves are patched into the open session instead of reading it again (`applyRemote`; before
    2026-12-22 the whole session was read ~5 s after every solve, 460 ms blocked with 12k solves at 4x CPU).
    The outbox entry is removed only if the record did not change meanwhile; pulled
    records are not applied over dirty local ones; deleted records this device never had are not added;
    a new account on a device uploads everything first (markAllDirty). After that first sync the device's
    own default "Session 1" (meta `defaultSessionId`) is soft-deleted if it is untouched (no solves,
    updatedAt = createdAt) and the account brought other sessions, so new devices add no empty duplicate.
  - Compact server storage (user request, migration `drizzle/0001_compact_sync.sql`): per solve 688 ->
    339 B incl. row and indexes (factor 2.03, `tests/unit/syncStorage.test.ts` keeps it >= 2; 0.5 GB:
    ~780k -> ~1.58M solves). Solves are stored in `lib/sync/compactSolve.ts`'s format: no id / updatedAt /
    deleted (columns), keys s t p e q/x c h/H r d, penalty 1 / 2, event "333" and empty values omitted,
    uuids as 22 base64url characters, createdAt as updatedAt - d, scrambles one character per move from
    `A_SCRAMBLE_TOKENS` (only ever append: the order is stored data and is embedded in the migration;
    anything not a single-space / line-break move list stays plain in x). Ids in the id column are packed
    too (`packUuid`; settings stays "settings"), data is `json` (text, smaller than jsonb here), 8-byte
    columns first. Sessions and settings keep their full data. Legacy rows (full object, "timeMs" key)
    stay readable. On Neon the migration rewrote every row once in SQL (plpgsql), keeping revisions so no
    client pulled again; the MariaDB schema starts compact (one init migration). On MariaDB a solve needs
    ~320 B incl. indexes (factor 2.2 against full objects; measured with 20k solves, smaller tables look
    bigger because of InnoDB page allocation).
  - Wire version (`N_PROTOCOL_VERSION` 2): pushes always carry full data. A client sending `v: 2` gets
    solves as stored (compact or legacy) and expands them (`expandRecord`); without `v` (older app
    versions) the server expands them, so old devices keep working. IndexedDB and exports are unchanged.
    During a deploy the migration runs before the new functions are live; an old function writing in that
    minute adds a row with an unpacked id, which stays readable (worst case a duplicate the merge rule
    resolves).
  - Record limit (security review, user decision 2026-12-07): `N_SYNC_RECORD_LIMIT` = 500,000 records per account
    (sessions, solves incl. delete markers, settings). Counted only when a push brings new records; new records
    beyond it are not stored and come back as `aOverLimit` ("kind:id"), changes to stored records still go
    through. The client keeps those in the outbox (settings stay dirty), stops the round and shows the status
    "full" in the Account card ("Sync limit reached ... The Timeroni team sees this and can raise the limit.").
    The admin page lists accounts from 90 % of the limit with WCA ID, name and count; the limit is raised in
    code (one constant). While full, the oldest outbox items are re-sent each sync (at most 499 per round).
  - Merge (`incomingWins`): a delete wins (and gets the newer updatedAt); otherwise last write wins by
    updatedAt; tie = server. A restore must be newer than the delete.
  - Settings: General + Appearance keys (`A_SYNCED_KEYS`) as one record, stamped `nSettingsUpdatedAt`,
    `bSettingsDirty` until uploaded; device state (active session, hints, backup reminder) stays local.
  - Triggers (`startSync` in AppShell): start, every data / settings change (after 5 s, then together every 2 min: "Requests and the free plan"), `online`,
    `visibilitychange`; never while a solve runs (`isPaused`; an answer arriving during a solve is dropped and the round repeated); one sync across tabs (Web Locks,
    `ifAvailable`); a request without an answer ends after 60 s (else it would hold the lock of every tab); backoff 2 s ... 5 min; 401 = signed out. Status in the Settings Account card (Synced /
    Changes waiting / Syncing / Offline / Sync failed) with Sync Now and Sign Out.
  - Without `AUTH_WCA_ID`, `AUTH_WCA_SECRET`, `AUTH_SECRET` and a database URL the API answers 503 and the
    card says "Sign-in is not available yet." Empty trash stays local (tombstones remain on the server). With an
    account, deletions not uploaded yet stay in the outbox as `tombstone` (the record itself), so a solve
    deleted for good before the next sync also disappears on the server and the other devices. A 401 also
    shows the sign-in again; a failed account check is repeated when the app comes back to the front.
  - Tests: `compactSolve.test.ts` (fast-check round trips), `syncLegacy.test.ts` (full-object rows, both wire
    versions, tombstones; MariaDB specifics: case-sensitive ids, CONCAT, strict mode), `syncStorage.test.ts`
    (size), server unit tests against a real MariaDB (`tests/unit/testDb.ts`: a fresh database per test,
    `TEST_DATABASE_URL`, default `mysql://test:test@127.0.0.1:3306`; locally `apt install mariadb-server`, CI a
    `mariadb:10.11` service) for the server rules, two simulated devices with skewed clocks, lost response +
    retry, double push, batches, edge cases; `tests/e2e/sync.spec.ts` with a real MariaDB and a signed test
    session cookie (CI: the same service, second Playwright run).
- **Sync nudge** (user request, approved mock-up "Sync Nudge"; `lib/sync/syncNudge.ts`, `components/timer/SyncNudge.tsx`):
  after a new best single (`isBestSingle`, the confetti case) a card at the top of the timer: "New best! Keep your
  solves safe." with Not now / Sync now. Only when sync is configured and nobody is signed in, online, no zen mode,
  the session had >= 25 solves before, the app is >= 7 days old on the device (oldest session) and >= 100 solves in
  all sessions. Shown 1.5 s later, after the record / goal pop-ups; not if an attempt started meanwhile (postponed to
  the next best). No dialog; hidden during an attempt, removed silently by the next solve (not a "Not now"). Again at
  the earliest 30 days after it was shown, never after three "Not now"; not within a week of the backup reminder's
  due time, and the backup card waits while the nudge was shown in the last week. State in localStorage
  `timeroni.syncNudge.v1` (device only). Sync now opens `/settings?highlight=sync`: the Account card is scrolled
  into view with an accent outline, "Sign in with WCA" pulses three times (`.sync-pulse`; still ring with reduced
  motion), the query is removed. Tests: `syncNudge.test.ts`, `tests/e2e/syncNudge.spec.ts` (mocked /api/account).
- **Admin page** (user request): `/admin` (not precached, online only; Settings tab selected) shows a few
  counts from the server database for the WCA IDs in the Vercel variable `ADMIN_WCA_IDS` (commas or spaces;
  `isAdmin`, also `bAdmin` in /api/account, which shows an "Admin" link in the Account card). `GET /api/admin`
  (401 / 403 / 503 otherwise): accounts total / with data / new 1, 7, 30 days / active 1, 7, 30 days (by
  `users.last_sync_at`, migration 0004, written by /api/sync at most every 10 minutes per user), solves,
  sessions, deleted solves (tombstones), solves of the last 24 hours, 7 and 30 days, trends of accounts and solves
  since the release (user request 2026-12-22; `CountTrend`, running totals per UTC day from `N_RELEASE_MS`
  = 2026-11-29; solves count at the time they were done, so edits and imports of old solves do not distort them;
  imported solves from before the release are left out and named below the chart; deleted ones never count), database and
  sync_records size (InnoDB data + index length from information_schema) against 100 GB (`N_DB_LIMIT_BYTES`, user decision 2026-12-22), active Prestige / Battle rooms and players,
  and the accounts near the sync record limit.
  Four tabs (user request 2027-01-01, the single long page was a mess; `AdminScreen`): **Inbox** = what waits for a decision (feedback, held back
  Weekly results, accounts near the sync limit only when there are some; removed results folded), **Usage** (`UsageTab`: active / new accounts and
  solves in one table for 24 hours, 7 and 30 days, the two trends, visits, totals), **Problems** (errors that are new or rising, the others
  folded; friction), **System** (`SystemTab`: speed, its breakdowns folded; storage). The number on Inbox = open items, on Problems = red rows.
  Two columns from `md` on. New numbers go into the tab they belong to, not below everything.
  Only signed-in accounts are counted: devices without sign-in send nothing (no page-view analytics).
  Dropped by the user (2026-12-06): solves stored in blocks on the server, cleaning up old tombstones,
  not syncing scrambles (never), Vercel Web Analytics (not for now).
  Tests: `admin.test.ts` (MariaDB), `tests/e2e/admin.spec.ts` (mocked API).
- **Weekly Competition** (docs/tools.md): `POST /api/weekly` (list, event, start, result; signed in, 90 requests a minute per
  account), tables `wc_scrambles`, `wc_attempts`, `wc_entries` (migration 0003; attempts and entries go with the account).
  `/api/admin/weekly` lists and decides held back results. Other people see the WCA name, WCA ID and the times.
- **Feedback** (user request 2026-12-22; Tobi picked variant "B" of three banner mock-ups): plain text, no sign-in.
  - Send: Settings > "Send Feedback" (`FeedbackSheet`) and the banner on the timer screen with the text field in it
    (`FeedbackHint`); both use `FeedbackForm` (unsent text is kept until a reload). `POST /api/feedback` stores text,
    device type, installed or not and the time in the table `feedback` (migration 0001); no IP or device id. Signed in, the account goes along
    (`user_id`, migration 0005; user request 2026-12-29, to get back to people): the form says so, the server takes it from
    the session and only when the form announced it (`bWithAccount`), the admin card shows name and WCA ID with a link to
    the WCA profile. Feedback from before, or without sign-in, stays anonymous. At most 1000 characters; per UTC day 5 per device (random id in localStorage) and 20 per IP address (competition
    Wi-Fi), counted in `rate_limits` under keys starting with `day-`, which `pruneRateLimits` keeps for a day.
  - Banner rules (`lib/feedback/hint.ts`): decided when the app is opened or comes back to the front, from 7 days after
    the first use (oldest session) and 100 solves in all sessions, online, no zen mode; gone with the next solve, so it
    never follows a solve. X or sent feedback pauses it for 90 days, the second X ends it for good. Never together with
    another banner (`.app-banners ~ .feedback-hint`). State in localStorage `timeroni.feedback.v1` (device only).
  - Read: card in the Inbox tab of the admin page (`FeedbackCard`, `GET / POST /api/admin/feedback`, admins only), newest first, at
    most 200. "Archive" is the only action (user request 2026-12-29, instead of done / delete): the card is an inbox that
    is empty when everything is handled; the "Archive (n)" button (always shown) opens the archived ones, read only (`?archive=1`).
    Archived = the column `done`, so what was marked as done before is in the archive.
  Tests: `feedback.test.ts` (rules, MariaDB), `tests/e2e/feedback.spec.ts` (mocked API).
- **Speed of real visits** (speed proposal V7, user decision 2026-12-07: own measurement instead of Vercel
  Speed Insights, whose data cannot be read on the Hobby plan): `lib/vitals/collect.ts` measures LCP, FCP,
  TTFB, INP, CLS and the time to the first scramble (`performance.mark` in TimerScreen, only when the visit
  starts on the timer) with PerformanceObserver and sends one anonymous report per visit on page hide
  (sendBeacon, else keepalive fetch) to `POST /api/vitals`: start page, mobile / desktop, session size
  bucket, the values. No account, device id or times; IP only as the hashed rate-limit key (20 / min).
  Table `vitals` (migration 0005), rows older than 90 days are deleted. `/admin` shows p75 for 7 and 28
  days and per device, start page and session size (the last one answers whether V5 is worth it).
  Privacy text in Help & About says so ("No ads, no tracking across visits").
- **Problems of real visits** (user request 2026-12-23, "Probleme automatisch sehen"; `lib/signals/`): counts, sent with a beacon
  each time the page is hidden and something was counted (`POST /api/signals`, 20 / min per hashed IP). Errors: every
  entry of the error log as area + number (`errorCode`: a hash of the message without numbers, ids and quoted names; the
  error log in Settings shows the same number), never the text. Counts: visits, failed saves / scrambles / syncs, "Too fast?"
  shown, solve deleted within 10 s, penalty taken back within 10 s, session switched by quick switch or list, time from
  opening the timer to the first solve (4 steps). With app version (build day + commit, `NEXT_PUBLIC_APP_VERSION` in next.config.ts),
  browser and system. No account, device id, times or texts. Table `signals` (migration 0002): one row per day, signal,
  version and browser with a count, 90 days. `/admin` ("Problems", `SignalsCard`): last 7 days next to the week
  before, red = new or at least doubled and 5 more (`isRising`). Seen only by opening the page (no notifications).
  Since 2027-01-01 (user decision): uncaught errors ("app") also say their kind and place in the code (`errorPlace`, column `place`,
  migration 0009; only names of script files), and known numbers stand in plain words (`lib/signals/known.ts`: the message texts
  are hashed like on the device; new known messages go there).
  Tests: `signals.test.ts` (MariaDB), `admin.spec.ts`.
- **Lost database connection on iOS** (2027-01-01, half of the errors on the admin page): Safari drops its IndexedDB connection,
  and after a few failed tries Dexie keeps the error until the page reloads. `TimeroniDb.open()` forgets it after `N_REOPEN_MS`,
  so the retries of saves and sync open the database again; `readRows` tries once more.
- The WCA API may take 20 s for crowns and official PRs (`N_BACKGROUND_TIMEOUT_MS`), 5 s in the Weekly Competition.
- **Database move Neon -> Hostpoint MariaDB** (user decision 2026-12-21; plan doc "Timeroni: Datenbank-Umzug Neon ->
  Hostpoint"): done and live since 2026-12-22 (16 accounts, 55,218 sync records, every table equal after the copy).
  Neon's free space filled too fast, Hostpoint's is part of the hosting plan (as for algfolded).
  - Connection: Vercel functions (fra1) -> `tobipch.mysql.db.hostpoint.ch:3306` (MariaDB 10.11), pool of 3 per
    instance, TLS without certificate check (as algfolded), DB user with remote access from any host (`%`:
    Vercel and GitHub have no fixed IPs; long random password). The URL is in `MARIADB_URL` (`mysql://...`); `DATABASE_URL`
    is only the fallback for tests. In Production `DATABASE_URL` is managed by Vercel's Neon integration and
    keeps the old Postgres URL: a URL that is not `mysql://` counts as no database, and the build then fails
    (`scripts/migrate.mjs`), so the running deployment stays live.
  - MariaDB rules that differ from Postgres: every table `utf8mb4_bin` (packed ids are case-sensitive; the
    default collation would merge "aB" and "Ab"), strict `sql_mode` set on every connection (values are never
    cut), `CONCAT` instead of `||` (an OR in MariaDB), the per-user lock is `SELECT ... FOR UPDATE` on the
    `users` row, `sync_rev` is a MariaDB sequence (`next value for`), no `RETURNING` (affected rows instead),
    p75 of the vitals computed in TypeScript, ON DUPLICATE KEY assignments run in column order (rate_limits
    has `count` before `window_start`). mysql2 parses MariaDB JSON columns itself; the json column type
    accepts both.
  - Maintenance switch `SYNC_PAUSED=1` (Vercel variable, `isDbPaused`): /api/sync and the rooms answer 503,
    vitals and the record-crown rate limit write nothing, sign-in skips the users row (ensureUser creates it
    on the next sync). Devices keep their outbox and retry with backoff, so nothing is lost.
  - `scripts/move-db.mjs` via the manual GitHub workflow "Move database" (secrets `NEON_DATABASE_URL`,
    `MARIADB_URL`): `check` (versions, limits, TLS, row counts), `copy` (Neon -> MariaDB in one transaction
    from a repeatable-read snapshot, json as stored text, then the sequence above the source's), `verify`,
    `back` (MariaDB -> Neon). Every copy is verified per table (count + sha256 over normalized rows) and per
    account; it refuses to overwrite a side with newer sync records unless `force`. The log shows only
    counts and checksums (public repository). rate_limits is not copied.
  - Cutover as done: `MARIADB_URL` set for Production beforehand, `SYNC_PAUSED=1` + redeploy, Neon branch `vor-umzug`
    (full copy, no auto-delete), workflow `copy` with `force` (the preview had left newer test data), `SYNC_PAUSED`
    deleted, MariaDB code merged to `main`. The pause lasted about 8 minutes.
  - Way back (until Neon is deleted, planned for about 2027-01-21): `SYNC_PAUSED=1` + redeploy, workflow `back`,
    delete `SYNC_PAUSED`, revert the merge (`git revert -m 2 9390f90`); Production's `DATABASE_URL` still points to Neon. New data is only
    on MariaDB, so never switch back without `back`.
  - After that: delete the Neon project with its Vercel variables and the two GitHub secrets, then remove
    `scripts/move-db.mjs`, the workflow, the `postgres` dev dependency and these notes. `SYNC_PAUSED` stays.

## Requests and the free plan

User request 2027-01-01: stay on Vercel's free plan (Hobby) as long as possible, with the friends, without taking anything away. Its limits
per month: 1,000,000 CDN requests (every file counts), 1,000,000 function calls, 4 hours of processor time, 360 GB-hours of memory, 100 GB
of transfer. Measured that day: 12,600 requests in 12 hours, of them 2,500 friends, 1,100 sync, 570 races, about 3,000 page data of app updates;
a friends request took 22 ms of processor time, so that limit comes before the one on calls.

- Friends: docs/tools.md "One poll for everything".
- Rooms (`roomPollMs` in `components/tools/useRoom.ts`): 2 s, 1 s while only the others' results are missing (at most 30 s without news), 25 s during
  an own attempt (then asked right after it), 5 s after 3 min and 30 s after 10 min without news or a touch; a touch asks at once.
- Sync: the first change after a pause goes after 5 s, later ones together every 2 min (`N_BATCH_MS`), at once when the app goes to the
  background or the account is looked at. Only when there is something to send; coming to the front always asks.
- App update: the page data (RSC) of all pages comes in one file, `public/page-data.json` (`scripts/page-data.mjs`, written after the
  build), instead of 64 requests per device and update; without the file the worker asks for the parts as before. A look for a new version
  at most every 10 min.
- Server: cookie check and account row are remembered for 5 min per instance (`lib/server/session.ts`), the friends' limit per minute is
  counted in memory.
- New features that ask the server regularly: no fixed short interval, nothing in a hidden page, slower when nobody is there (`lib/platform/lastInput.ts`).
