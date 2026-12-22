// Moves the server database between Neon (Postgres) and Hostpoint (MariaDB), see docs/sync.md "Database move".
// Run by the GitHub workflow "Move database" (.github/workflows/move-db.yml) with NEON_DATABASE_URL and MARIADB_URL.
//
//   node scripts/move-db.mjs check    connect to both, print versions, limits and row counts (changes nothing)
//   node scripts/move-db.mjs copy     Neon -> MariaDB: replace every table's rows, set the revision counter, verify
//   node scripts/move-db.mjs verify   compare both sides row by row (changes nothing)
//   node scripts/move-db.mjs back     MariaDB -> Neon: the way back, same steps in the other direction
//
// The log shows only table names, counts and checksums: no names, ids or data (the repository is public).
// Exit code 1 on any difference.
import { createHash } from "node:crypto";
import { createConnection } from "mysql2/promise";
import postgres from "postgres";

/** Copied tables in foreign-key order. rate_limits is left out: its rows expire within minutes. */
const TABLES = [
  { name: "users", key: ["id"], bigint: ["created_at", "updated_at", "last_sync_at"], bool: [], json: [], num: [] },
  { name: "sync_records", key: ["user_id", "kind", "id"], bigint: ["updated_at", "rev"], bool: ["deleted"], json: ["data"], num: [] },
  { name: "mp_rooms", key: ["code"], bigint: ["created_at", "updated_at"], bool: [], json: ["story"], num: ["round", "version"] },
  { name: "mp_members", key: ["room", "pid"], bigint: ["last_seen", "joined_at"], bool: ["active"], json: [], num: ["since"] },
  { name: "mp_results", key: ["room", "round", "pid"], bigint: [], bool: [], json: [], num: ["round", "ms"] },
  { name: "mp_rounds", key: ["room", "n"], bigint: [], bool: [], json: ["entries"], num: ["n"] },
  { name: "cb_rooms", key: ["code"], bigint: ["created_at", "updated_at"], bool: [], json: ["notice"], num: ["round", "version"] },
  { name: "cb_members", key: ["room", "pid"], bigint: ["last_seen", "joined_at"], bool: ["active"], json: [], num: ["since"] },
  { name: "cb_results", key: ["room", "round", "pid"], bigint: [], bool: [], json: [], num: ["round", "ms"] },
  { name: "cb_rounds", key: ["room", "n"], bigint: [], bool: [], json: ["entries"], num: ["n"] },
  { name: "vitals", key: ["id"], bigint: ["id", "at"], bool: [], json: [], num: ["lcp", "fcp", "ttfb", "inp", "cls", "scramble"] },
];
const N_BATCH = 500;

const isLocal = (sUrl) => /@(localhost|127\.0\.0\.1)(:|\/)/.test(sUrl);

/** One row in a form that is equal on both sides: numbers as numbers, booleans, json as its stored text. */
function normalize(table, row) {
  const out = {};
  for (const [sCol, value] of Object.entries(row)) {
    if (value === null || value === undefined) out[sCol] = null;
    else if (table.bigint.includes(sCol) || table.num.includes(sCol)) out[sCol] = Number(value);
    else if (table.bool.includes(sCol)) out[sCol] = value === true || value === 1;
    else if (table.json.includes(sCol)) out[sCol] = String(value); // the stored text, byte for byte
    else out[sCol] = String(value);
  }
  return out;
}

const compareKeys = (table) => (a, b) => {
  for (const sKey of table.key) {
    if (a[sKey] < b[sKey]) return -1;
    if (a[sKey] > b[sKey]) return 1;
  }
  return 0;
};

class Neon {
  constructor(sUrl) {
    this.sql = postgres(sUrl, { max: 1, prepare: false, onnotice: () => undefined });
  }
  async version() {
    const [row] = await this.sql`select version() as v`;
    return row.v.split(",")[0];
  }
  async columns(table, sql = this.sql) {
    const aRows = await sql`select column_name from information_schema.columns where table_schema = current_schema() and table_name = ${table.name} order by ordinal_position`;
    return aRows.map((r) => r.column_name);
  }
  /** Every table in one consistent snapshot; json columns as their text (as MariaDB returns them). */
  async readAll() {
    return this.sql.begin("isolation level repeatable read read only", async (tx) => {
      const mRows = new Map();
      for (const table of TABLES) {
        const aCols = await this.columns(table, tx);
        const sSelect = aCols.map((sCol) => (table.json.includes(sCol) ? `"${sCol}"::text as "${sCol}"` : `"${sCol}"`)).join(", ");
        mRows.set(table.name, (await tx.unsafe(`select ${sSelect} from "${table.name}"`)).map((row) => normalize(table, row)));
      }
      const [seq] = await tx`select last_value from sync_rev`;
      return { mRows, nSeq: Number(seq.last_value) };
    });
  }
  async replaceAll(mRows, nSeq) {
    await this.sql.begin(async (tx) => {
      for (const table of [...TABLES].reverse()) await tx`delete from ${tx(table.name)}`;
      for (const table of TABLES) {
        const aRows = mRows.get(table.name) ?? [];
        if (aRows.length === 0) continue;
        const aCols = Object.keys(aRows[0]);
        // json goes in as text with a cast (no second encoding); vitals.id is an identity column, its ids are kept.
        const sCast = (sCol) => (table.json.includes(sCol) ? "::text::json" : "");
        const sOverride = table.name === "vitals" ? " overriding system value" : "";
        for (let i = 0; i < aRows.length; i += N_BATCH) {
          const aChunk = aRows.slice(i, i + N_BATCH);
          const sValues = aChunk.map((_, r) => `(${aCols.map((sCol, c) => `$${r * aCols.length + c + 1}${sCast(sCol)}`).join(", ")})`).join(", ");
          await tx.unsafe(`insert into "${table.name}" (${aCols.map((s) => `"${s}"`).join(", ")})${sOverride} values ${sValues}`, aChunk.flatMap((row) => aCols.map((sCol) => row[sCol])));
        }
      }
      await tx`select setval('sync_rev', ${Math.max(nSeq, 1)})`;
      const [maxId] = await tx`select coalesce(max(id), 0) as n from vitals`;
      if (Number(maxId.n) > 0) await tx`select setval(pg_get_serial_sequence('vitals', 'id'), ${Number(maxId.n)})`;
    });
  }
  async end() {
    await this.sql.end();
  }
}

class Maria {
  static async open(sUrl) {
    const conn = await createConnection({ uri: sUrl, charset: "utf8mb4", supportBigNumbers: true, timezone: "Z", jsonStrings: true, ...(isLocal(sUrl) ? {} : { ssl: { rejectUnauthorized: false } }) });
    // Strict mode as in lib/server/db/client.ts: a value that does not fit stops the copy instead of being cut.
    await conn.query("set session sql_mode = 'STRICT_ALL_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION'");
    const maria = new Maria();
    maria.conn = conn;
    return maria;
  }
  async query(sSql, aParams = []) {
    const [aRows] = await this.conn.query(sSql, aParams);
    return aRows;
  }
  async version() {
    const [row] = await this.query("select version() as v, @@max_user_connections as u, @@max_connections as c, @@character_set_server as cs, @@collation_server as co, @@global.sql_mode as m");
    return `${row.v} (max_user_connections ${row.u}, max_connections ${row.c}, server charset ${row.cs} / ${row.co}, default sql_mode "${row.m}")`;
  }
  async readAll() {
    await this.query("set transaction isolation level repeatable read");
    await this.query("start transaction read only");
    const mRows = new Map();
    for (const table of TABLES) mRows.set(table.name, (await this.query(`select * from \`${table.name}\``)).map((row) => normalize(table, row)));
    const [seq] = await this.query("select max(rev) as n from sync_records");
    await this.query("commit");
    return { mRows, nSeq: Number(seq.n ?? 0) };
  }
  async replaceAll(mRows, nSeq) {
    await this.query("start transaction");
    try {
      for (const table of [...TABLES].reverse()) await this.query(`delete from \`${table.name}\``);
      for (const table of TABLES) {
        const aRows = mRows.get(table.name) ?? [];
        if (aRows.length === 0) continue;
        const aCols = Object.keys(aRows[0]);
        for (let i = 0; i < aRows.length; i += N_BATCH) {
          const aValues = aRows.slice(i, i + N_BATCH).map((row) => aCols.map((sCol) => row[sCol]));
          await this.query(`insert into \`${table.name}\` (${aCols.map((s) => `\`${s}\``).join(", ")}) values ?`, [aValues]);
        }
      }
      await this.query("commit");
    } catch (error) {
      await this.query("rollback");
      throw error;
    }
    // Sequences are not transactional: set after the commit. The next revision is above every copied one.
    if (nSeq > 0) await this.query("select setval(sync_rev, ?)", [nSeq]);
  }
  async end() {
    await this.conn.end();
  }
}

/** Counts, checksums and the first differing row index per table; true when both sides are equal. */
function compare(source, target) {
  let bEqual = true;
  for (const table of TABLES) {
    const aSource = [...(source.get(table.name) ?? [])].sort(compareKeys(table));
    const aTarget = [...(target.get(table.name) ?? [])].sort(compareKeys(table));
    const hash = (aRows) => {
      const h = createHash("sha256");
      for (const row of aRows) h.update(JSON.stringify(Object.keys(row).sort().map((s) => [s, row[s]])) + "\n");
      return h.digest("hex").slice(0, 16);
    };
    const sSource = hash(aSource);
    const sTarget = hash(aTarget);
    const bSame = aSource.length === aTarget.length && sSource === sTarget;
    let sWhere = "";
    if (!bSame) {
      const n = aSource.findIndex((row, i) => JSON.stringify(Object.keys(row).sort().map((s) => [s, row[s]])) !== JSON.stringify(Object.keys(aTarget[i] ?? {}).sort().map((s) => [s, aTarget[i][s]])));
      sWhere = ` first difference at row ${n === -1 ? aSource.length : n}`;
    }
    console.log(`${bSame ? "OK  " : "DIFF"} ${table.name.padEnd(13)} ${String(aSource.length).padStart(8)} -> ${String(aTarget.length).padStart(8)} rows  ${sSource} ${bSame ? "=" : "!="} ${sTarget}${sWhere}`);
    bEqual &&= bSame;
  }
  return bEqual;
}

/** Records per account must match too (counted, not listed). */
function perUserCounts(mRows) {
  const m = new Map();
  for (const row of mRows.get("sync_records") ?? []) m.set(row.user_id, (m.get(row.user_id) ?? 0) + 1);
  return m;
}

function samePerUser(a, b) {
  const ma = perUserCounts(a);
  const mb = perUserCounts(b);
  const bSame = ma.size === mb.size && [...ma].every(([sUser, n]) => mb.get(sUser) === n);
  console.log(`${bSame ? "OK  " : "DIFF"} records per account: ${ma.size} -> ${mb.size} accounts`);
  return bSame;
}

/** The newest record write on a side (0 when empty). */
const newest = (mRows) => Math.max(0, ...(mRows.get("sync_records") ?? []).map((r) => r.updated_at));

async function main() {
  const sMode = process.argv[2];
  if (!["check", "copy", "verify", "back"].includes(sMode)) throw new Error("mode: check | copy | verify | back");
  const sNeon = process.env.NEON_DATABASE_URL;
  const sMaria = process.env.MARIADB_URL;
  if (!sNeon || !sMaria) throw new Error("NEON_DATABASE_URL and MARIADB_URL must be set.");
  const neon = new Neon(sNeon);
  const maria = await Maria.open(sMaria);
  try {
    console.log(`Neon:    ${await neon.version()}`);
    console.log(`MariaDB: ${await maria.version()}`);
    if (sMode === "check") {
      try {
        const verified = await createConnection({ uri: sMaria, ssl: { rejectUnauthorized: true } });
        await verified.end();
        console.log("MariaDB TLS certificate: valid");
      } catch (error) {
        console.log(`MariaDB TLS certificate: not verified (${error.code ?? error.message})`);
      }
    }
    const t0 = Date.now();
    const fromNeon = await neon.readAll();
    console.log(`read Neon in ${Date.now() - t0} ms`);
    if (sMode === "check") {
      for (const table of TABLES) console.log(`Neon ${table.name.padEnd(13)} ${String(fromNeon.mRows.get(table.name).length).padStart(8)} rows`);
      const aTables = await maria.query("select table_name as t from information_schema.tables where table_schema = database()");
      console.log(`MariaDB tables: ${aTables.length === 0 ? "none yet" : aTables.map((r) => r.t).sort().join(", ")}`);
      return true;
    }
    const fromMaria = await maria.readAll();
    if (sMode === "verify") return compare(fromNeon.mRows, fromMaria.mRows) && samePerUser(fromNeon.mRows, fromMaria.mRows);
    // Never overwrite the side that has newer data (it is the live one) without FORCE=1.
    const [source, target, targetDb, sTarget] = sMode === "copy" ? [fromNeon, fromMaria, maria, "MariaDB"] : [fromMaria, fromNeon, neon, "Neon"];
    if (newest(target.mRows) > newest(source.mRows) && process.env.FORCE !== "1") {
      console.log(`STOP: ${sTarget} has newer sync records than the source, so it is probably the live database. Nothing was changed. Set FORCE=1 to overwrite anyway.`);
      return false;
    }
    const t1 = Date.now();
    await targetDb.replaceAll(source.mRows, source.nSeq);
    console.log(`wrote ${sTarget} in ${Date.now() - t1} ms`);
    const after = await targetDb.readAll();
    const bEqual = compare(source.mRows, after.mRows) && samePerUser(source.mRows, after.mRows);
    console.log(`revision counter: source ${source.nSeq}, ${sTarget} ${after.nSeq}`);
    return bEqual;
  } finally {
    await neon.end();
    await maria.end();
  }
}

main().then(
  (bOk) => {
    console.log(bOk ? "RESULT: OK" : "RESULT: FAILED");
    process.exit(bOk ? 0 : 1);
  },
  (error) => {
    // Only the message: a stack could carry connection details.
    console.error(`RESULT: ERROR ${error.code ?? ""} ${String(error.message ?? error).replace(/\/\/[^@\s]*@/g, "//***@")}`);
    process.exit(1);
  },
);
