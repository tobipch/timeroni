import type { LearnState } from "@/lib/algs/learn";
import type { Session, Solve } from "@/lib/db/schema";
import type { EventId } from "@/lib/scramble/events";
import type { Penalty } from "@/lib/timer/time";
import { createZip } from "./zip";

/** A session with its solves (oldest first) as it goes into an export. */
export interface ExportSession {
  session: Session;
  solves: readonly Solve[];
}

export interface ExportFile {
  sName: string;
  sMime: string;
  data: Uint8Array;
}

/** CubeTime's export formats plus Timeroni's own backup (spec: "contains everything"). */
export type ExportFormatId = "csv" | "ods" | "cstimer" | "backup";

export const A_EXPORT_FORMATS: readonly { id: ExportFormatId; sName: string }[] = [
  { id: "csv", sName: "CSV (generic)" },
  { id: "ods", sName: "ODF (MS Excel/Google Sheets)" },
  { id: "cstimer", sName: "JSON (csTimer)" },
  { id: "backup", sName: "JSON (Timeroni backup)" },
];

const encoder = new TextEncoder();

/** Raw time in seconds with 3 decimals ("12.345"): exact for integer milliseconds. */
export function secondsText(nMs: number): string {
  return `${Math.floor(nMs / 1000)}.${String(nMs % 1000).padStart(3, "0")}`;
}

const M_PENALTY_NAME: Record<Penalty, string> = { none: "OK", plus2: "+2", dnf: "DNF" };

/** File names without characters that file systems reject. */
export function safeFileName(sName: string): string {
  return sName.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").trim() || "Session";
}

// ---------- Phases ----------

/** Number of phase columns of a session: the most phases any of its solves has (0 = none). */
function phaseCount({ solves }: { solves: readonly Solve[] }): number {
  return solves.reduce((n, s) => (s.phasesMs && s.phasesMs.length > 1 ? Math.max(n, s.phasesMs.length) : n), 0);
}

/** Phase durations (ms) of a solve, padded to nCount with null; cumulative split points in, durations out. */
function phaseDurationsOf(solve: Solve, nCount: number): (number | null)[] {
  const aSplits = solve.phasesMs && solve.phasesMs.length > 1 ? solve.phasesMs : [];
  return Array.from({ length: nCount }, (_, i) => {
    const nEnd = aSplits[i];
    return nEnd === undefined ? null : nEnd - (i === 0 ? 0 : (aSplits[i - 1] as number));
  });
}

/** MultiBLD sessions get "Solved" and "Attempted" columns (the time is the attempt's time). */
function hasMulti({ solves }: { solves: readonly Solve[] }): boolean {
  return solves.some((s) => s.multi !== undefined);
}
const A_MULTI_HEADERS = ["Solved", "Attempted"];
const multiValues = (solve: Solve): [string, string] => (solve.multi ? [String(solve.multi.solved), String(solve.multi.attempted)] : ["", ""]);

function phaseHeaders(nCount: number): string[] {
  return Array.from({ length: nCount }, (_, i) => `Phase ${i + 1}`);
}

// ---------- CSV ----------

/** Quotes a CSV field; text starting like a formula is prefixed with ' so spreadsheets do not run it. */
function csvField(sValue: string, bText = true): string {
  const sSafe = bText && /^[=+\-@\t\r]/.test(sValue) ? `'${sValue}` : sValue;
  return /[",\r\n]/.test(sSafe) || sSafe !== sValue ? `"${sSafe.replace(/"/g, '""')}"` : sSafe;
}

/**
 * CubeTime's generic CSV (Time, Comment, Scramble, Date) plus a Penalty column and, for multiphase
 * solves, "Phase 1" ... "Phase n" (durations in seconds), so nothing is lost. Time = raw seconds,
 * Date = ISO 8601 (UTC).
 */
export function sessionCsv(exported: ExportSession): string {
  const nPhases = phaseCount(exported);
  const bMulti = hasMulti(exported);
  const aLines = [["Time", "Penalty", "Comment", "Scramble", "Date", ...phaseHeaders(nPhases), ...(bMulti ? A_MULTI_HEADERS : [])].join(",")];
  for (const solve of exported.solves) {
    aLines.push(
      [
        secondsText(solve.timeMs),
        M_PENALTY_NAME[solve.penalty],
        csvField(solve.comment ?? ""),
        csvField(solve.scramble, false),
        new Date(solve.createdAt).toISOString(),
        ...phaseDurationsOf(solve, nPhases).map((nMs) => (nMs === null ? "" : secondsText(nMs))),
        ...(bMulti ? multiValues(solve) : []),
      ].join(","),
    );
  }
  return `${aLines.join("\r\n")}\r\n`;
}

/**
 * One day's solves (Stats > DAILY, user request): the generic CSV with the session and its event in front,
 * so a day of "All sessions" stays readable. Solves in the trash are left out; oldest first.
 */
export function dayCsvFile(aSolves: readonly Solve[], aSessions: readonly Session[], sDay: string, sSessionName?: string): ExportFile {
  const solves = aSolves.filter((s) => !s.deleted).sort((a, b) => a.createdAt - b.createdAt);
  const mNames = new Map(aSessions.map((s) => [s.id, s.name]));
  const nPhases = phaseCount({ solves });
  const bMulti = hasMulti({ solves });
  const aLines = [["Session", "Event", "Time", "Penalty", "Comment", "Scramble", "Date", ...phaseHeaders(nPhases), ...(bMulti ? A_MULTI_HEADERS : [])].join(",")];
  for (const solve of solves) {
    aLines.push(
      [
        csvField(mNames.get(solve.sessionId) ?? ""),
        csvField(solve.event),
        secondsText(solve.timeMs),
        M_PENALTY_NAME[solve.penalty],
        csvField(solve.comment ?? ""),
        csvField(solve.scramble, false),
        new Date(solve.createdAt).toISOString(),
        ...phaseDurationsOf(solve, nPhases).map((nMs) => (nMs === null ? "" : secondsText(nMs))),
        ...(bMulti ? multiValues(solve) : []),
      ].join(","),
    );
  }
  const sWhat = sSessionName === undefined ? "All sessions" : safeFileName(sSessionName);
  return { sName: `Timeroni - ${sWhat} - ${sDay}.csv`, sMime: "text/csv", data: encoder.encode(`${aLines.join("\r\n")}\r\n`) };
}

// ---------- ODS ----------

function xmlEscape(sValue: string): string {
  return sValue.replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[c] ?? c).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/** Local date and time as ODF wants it ("2024-05-01T13:04:05") and a readable form ("5/1/2024 1:04 PM"). */
function odsDate(nMs: number): { sValue: string; sShown: string } {
  const d = new Date(nMs);
  const sValue = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
  const nHour12 = d.getHours() % 12 === 0 ? 12 : d.getHours() % 12;
  const sShown = `${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()} ${nHour12}:${pad2(d.getMinutes())} ${d.getHours() < 12 ? "AM" : "PM"}`;
  return { sValue, sShown };
}

/** A text cell; every line is its own paragraph (MultiBLD and relay scrambles have one line per cube). */
function textCell(sValue: string): string {
  return sValue === ""
    ? '<table:table-cell office:value-type="string" calcext:value-type="string"/>'
    : `<table:table-cell office:value-type="string" calcext:value-type="string">${sValue.split(/\r?\n/).map((sLine) => `<text:p>${xmlEscape(sLine)}</text:p>`).join("")}</table:table-cell>`;
}

/** Unique sheet names (spreadsheets reject duplicates and some characters; 31 characters max). */
function sheetNames(aExported: readonly ExportSession[]): string[] {
  const used = new Set<string>();
  return aExported.map(({ session }) => {
    const sBase = session.name.replace(/[[\]*?:/\\']/g, "_").slice(0, 28) || "Session";
    let sName = sBase;
    for (let n = 2; used.has(sName.toLowerCase()); n++) sName = `${sBase} ${n}`;
    used.add(sName.toLowerCase());
    return sName;
  });
}

const S_ODS_NS =
  'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:number="urn:oasis:names:tc:opendocument:xmlns:datastyle:1.0" xmlns:calcext="urn:org:documentfoundation:names:experimental:calc:xmlns:calcext:1.0"';

function secondsCell(nMs: number): string {
  const sTime = secondsText(nMs);
  return `<table:table-cell office:value-type="float" office:value="${sTime}" calcext:value-type="float"><text:p>${sTime}</text:p></table:table-cell>`;
}

/** content.xml of the ODS: one sheet per session with Time (number), Penalty, Comment, Scramble, Date (and phases). */
export function odsContentXml(aExported: readonly ExportSession[]): string {
  const aNames = sheetNames(aExported);
  const aTables = aExported.map((exported, i) => {
    const nPhases = phaseCount(exported);
    const bMulti = hasMulti(exported);
    const aRows = exported.solves.map((solve) => {
      const date = odsDate(solve.createdAt);
      const sTime = secondsText(solve.timeMs);
      return (
        "<table:table-row>" +
        `<table:table-cell office:value-type="float" office:value="${sTime}" calcext:value-type="float"><text:p>${sTime}</text:p></table:table-cell>` +
        textCell(M_PENALTY_NAME[solve.penalty]) +
        textCell(solve.comment ?? "") +
        textCell(solve.scramble) +
        `<table:table-cell table:style-name="CELL_DATE" office:value-type="date" office:date-value="${date.sValue}" calcext:value-type="date"><text:p>${date.sShown}</text:p></table:table-cell>` +
        phaseDurationsOf(solve, nPhases)
          .map((nMs) => (nMs === null ? "<table:table-cell/>" : secondsCell(nMs)))
          .join("") +
        (bMulti ? multiValues(solve).map((s) => (s === "" ? "<table:table-cell/>" : `<table:table-cell office:value-type="float" office:value="${s}" calcext:value-type="float"><text:p>${s}</text:p></table:table-cell>`)).join("") : "") +
        "</table:table-row>"
      );
    });
    const sHeader = `<table:table-row>${["Time", "Penalty", "Comment", "Scramble", "Date", ...phaseHeaders(nPhases), ...(bMulti ? A_MULTI_HEADERS : [])].map(textCell).join("")}</table:table-row>`;
    return (
      `<table:table table:name="${xmlEscape(aNames[i] ?? "Session")}">` +
      '<table:table-column table:number-columns-repeated="3"/><table:table-column table:style-name="COL_SCR"/><table:table-column table:style-name="COL_DATE"/>' +
      sHeader +
      aRows.join("") +
      "</table:table>"
    );
  });
  return (
    '<?xml version="1.0" encoding="UTF-8"?>' +
    `<office:document-content ${S_ODS_NS} office:version="1.2">` +
    "<office:automatic-styles>" +
    '<number:date-style style:name="NUMFMT_DATE"><number:month/><number:text>/</number:text><number:day/><number:text>/</number:text><number:year number:style="long"/><number:text> </number:text><number:hours/><number:text>:</number:text><number:minutes number:style="long"/><number:text> </number:text><number:am-pm/></number:date-style>' +
    '<style:style style:name="COL_DATE" style:family="table-column"><style:table-column-properties style:column-width="100pt"/></style:style>' +
    '<style:style style:name="COL_SCR" style:family="table-column"><style:table-column-properties style:column-width="200pt"/></style:style>' +
    '<style:style style:name="CELL_DATE" style:family="table-cell" style:data-style-name="NUMFMT_DATE"/>' +
    "</office:automatic-styles>" +
    '<office:body><office:spreadsheet><table:calculation-settings table:use-regular-expressions="false"/>' +
    aTables.join("") +
    "</office:spreadsheet></office:body></office:document-content>"
  );
}

const S_ODS_MIME = "application/vnd.oasis.opendocument.spreadsheet";
const S_ODS_MANIFEST =
  '<?xml version="1.0" encoding="UTF-8"?><manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.2">' +
  `<manifest:file-entry manifest:full-path="/" manifest:version="1.2" manifest:media-type="${S_ODS_MIME}"/>` +
  '<manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/>' +
  '<manifest:file-entry manifest:full-path="styles.xml" manifest:media-type="text/xml"/></manifest:manifest>';
// Excel needs a styles.xml even when it is empty.
const S_ODS_STYLES = `<?xml version="1.0" encoding="UTF-8"?><office:document-styles ${S_ODS_NS} office:version="1.2"><office:styles/></office:document-styles>`;

// ---------- csTimer ----------

/** csTimer's scramble type ids per event. */
const M_CSTIMER_TYPE: Record<EventId, string> = {
  "333": "333",
  "222": "222so",
  "444": "444wca",
  "555": "555wca",
  "666": "666wca",
  "777": "777wca",
  "333bf": "333ni",
  "444bf": "444bld",
  "555bf": "555bld",
  "333fm": "333fm",
  "333mbf": "r3ni",
  "333oh": "333oh",
  clock: "clkwca",
  minx: "mgmp",
  pyram: "pyrso",
  skewb: "skbso",
  sq1: "sqrs",
  fto: "ftoso",
  relay: "r234",
};

/**
 * csTimer's export JSON: "session<n>" arrays of [[penalty, timeMs, ...splits], scramble, comment,
 * unixSeconds] (penalty 0, 2000 or -1 for DNF) and properties.sessionData (a JSON string) with name and
 * scramble type. Multiphase solves add their split points as csTimer does: cumulative, newest first,
 * without the final time (phases 10 / 25 / 40 s -> [0, 40000, 25000, 10000]).
 */
export function csTimerJson(aExported: readonly ExportSession[]): string {
  const result: Record<string, unknown> = {};
  const mSessionData: Record<string, { name: string; scrType: string }> = {};
  aExported.forEach(({ session, solves }, i) => {
    result[`session${i + 1}`] = solves.map((solve) => [
      [solve.penalty === "dnf" ? -1 : solve.penalty === "plus2" ? 2000 : 0, solve.timeMs, ...(solve.phasesMs && solve.phasesMs.length > 1 ? solve.phasesMs.slice(0, -1).reverse() : [])],
      solve.scramble,
      solve.comment ?? "",
      Math.floor(solve.createdAt / 1000),
    ]);
    mSessionData[String(i + 1)] = { name: session.name, scrType: M_CSTIMER_TYPE[session.event] };
  });
  result.properties = { sessionData: JSON.stringify(mSessionData) };
  return JSON.stringify(result);
}

// ---------- Timeroni backup ----------

export const S_BACKUP_FORMAT = "timeroni-backup";
export const N_BACKUP_VERSION = 1;

/**
 * Timeroni's own format: sessions and all their solves (also those in the trash), every field, and the
 * user's own Alg Trainer algorithms and learn progress (optional fields, older backups have none).
 */
export function backupJson(aExported: readonly ExportSession[], nNow: number, algEdits: Readonly<Record<string, string>> = {}, algLearn: LearnState = {}): string {
  return JSON.stringify(
    {
      format: S_BACKUP_FORMAT,
      version: N_BACKUP_VERSION,
      exportedAt: nNow,
      sessions: aExported.map((e) => e.session),
      solves: aExported.flatMap((e) => e.solves),
      ...(Object.keys(algEdits).length ? { algEdits, bOhAlgsSplit: true } : {}),
      ...(Object.keys(algLearn).length ? { algLearn } : {}),
    },
    null,
    1,
  );
}

// ---------- files ----------

/**
 * The file for one format: CSV is one file per session (several are zipped, as CubeTime's folder).
 * Only the backup keeps solves that are in the trash.
 */
export function buildExport(format: ExportFormatId, aAll: readonly ExportSession[], nNow: number, algEdits: Readonly<Record<string, string>> = {}, algLearn: LearnState = {}): ExportFile {
  const aExported = format === "backup" ? aAll : aAll.map((e) => ({ ...e, solves: e.solves.filter((s) => !s.deleted) }));
  switch (format) {
    case "csv": {
      const aFiles = aExported.map((e) => ({ sName: `${safeFileName(e.session.name)}.csv`, data: encoder.encode(sessionCsv(e)) }));
      if (aFiles.length === 1 && aFiles[0]) return { sName: `Timeroni - ${aFiles[0].sName}`, sMime: "text/csv", data: aFiles[0].data };
      const used = new Set<string>();
      const aUnique = aFiles.map((f) => {
        let sName = f.sName;
        for (let n = 2; used.has(sName.toLowerCase()); n++) sName = f.sName.replace(/\.csv$/, ` (${n}).csv`);
        used.add(sName.toLowerCase());
        return { ...f, sName };
      });
      return { sName: "Timeroni Export (CSV).zip", sMime: "application/zip", data: createZip(aUnique, new Date(nNow)) };
    }
    case "ods":
      return {
        sName: "Timeroni Export.ods",
        sMime: S_ODS_MIME,
        data: createZip(
          [
            { sName: "mimetype", data: encoder.encode(S_ODS_MIME) },
            { sName: "content.xml", data: encoder.encode(odsContentXml(aExported)) },
            { sName: "styles.xml", data: encoder.encode(S_ODS_STYLES) },
            { sName: "META-INF/manifest.xml", data: encoder.encode(S_ODS_MANIFEST) },
          ],
          new Date(nNow),
        ),
      };
    case "cstimer":
      return { sName: "Timeroni Export (csTimer).json", sMime: "application/json", data: encoder.encode(csTimerJson(aExported)) };
    case "backup":
      return { sName: "Timeroni Backup.json", sMime: "application/json", data: encoder.encode(backupJson(aExported, nNow, algEdits, algLearn)) };
  }
}
