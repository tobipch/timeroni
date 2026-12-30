import { describe, expect, it } from "vitest";
import type { Session, Solve } from "@/lib/db/schema";
import { backupJson, buildExport, csTimerJson, dayCsvFile, odsContentXml, safeFileName, secondsText, sessionCsv, type ExportSession } from "@/lib/export/formats";
import { crc32, createZip } from "@/lib/export/zip";
import { parseImport } from "@/lib/import/parse";
import { afterBackup, isBackupDue, lastBackupText, N_BACKUP_INTERVAL_MS, N_DAY_MS, snoozeBackup, startBackupClock } from "@/lib/export/backupReminder";

const N_T0 = Date.UTC(2024, 4, 1, 12, 0, 0);

function session(sName: string, patch: Partial<Session> = {}): Session {
  return {
    id: crypto.randomUUID(),
    name: sName,
    event: "333",
    type: "standard",
    settings: { nHoldMs: 500, bInspection: false, bManualEntry: false },
    sortOrder: 0,
    createdAt: N_T0,
    updatedAt: N_T0,
    deleted: false,
    ...patch,
  };
}

function solve(sSessionId: string, timeMs: number, patch: Partial<Solve> = {}): Solve {
  return {
    id: crypto.randomUUID(),
    sessionId: sSessionId,
    timeMs,
    penalty: "none",
    scramble: "R U R' U'",
    event: "333",
    createdAt: N_T0,
    updatedAt: N_T0,
    deleted: false,
    ...patch,
  };
}

function exported(sName: string, aTimes: { timeMs: number; patch?: Partial<Solve> }[], sessionPatch: Partial<Session> = {}): ExportSession {
  const s = session(sName, sessionPatch);
  return { session: s, solves: aTimes.map((t) => solve(s.id, t.timeMs, t.patch)) };
}

/** Reads a stored (uncompressed) zip: entry names in order and their bytes, checking the CRCs. */
function readZip(data: Uint8Array): { sName: string; data: Uint8Array }[] {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const aEntries: { sName: string; data: Uint8Array }[] = [];
  let nPos = 0;
  while (view.getUint32(nPos, true) === 0x04034b50) {
    expect(view.getUint16(nPos + 8, true)).toBe(0);
    const nSize = view.getUint32(nPos + 18, true);
    const nNameLength = view.getUint16(nPos + 26, true);
    const sName = new TextDecoder().decode(data.subarray(nPos + 30, nPos + 30 + nNameLength));
    const body = data.subarray(nPos + 30 + nNameLength, nPos + 30 + nNameLength + nSize);
    expect(crc32(body)).toBe(view.getUint32(nPos + 14, true));
    aEntries.push({ sName, data: body });
    nPos += 30 + nNameLength + nSize;
  }
  const nEnd = data.length - 22;
  expect(view.getUint32(nEnd, true)).toBe(0x06054b50);
  expect(view.getUint16(nEnd + 10, true)).toBe(aEntries.length);
  expect(view.getUint32(nEnd + 16, true)).toBe(nPos);
  return aEntries;
}

const text = (data: Uint8Array) => new TextDecoder().decode(data);

describe("zip", () => {
  it("crc32 matches the standard check value", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
  });
  it("writes stored entries in order with a central directory", () => {
    const zip = createZip([
      { sName: "a.txt", data: new TextEncoder().encode("hello") },
      { sName: "dir/b.txt", data: new Uint8Array() },
    ]);
    expect(readZip(zip).map((e) => [e.sName, text(e.data)])).toEqual([
      ["a.txt", "hello"],
      ["dir/b.txt", ""],
    ]);
  });
});

describe("helpers", () => {
  it("secondsText is exact for whole milliseconds", () => {
    expect(secondsText(12345)).toBe("12.345");
    expect(secondsText(5)).toBe("0.005");
    expect(secondsText(61000)).toBe("61.000");
  });
  it("safeFileName replaces characters file systems reject", () => {
    expect(safeFileName('a/b:c*"d')).toBe("a_b_c__d");
    expect(safeFileName("  ")).toBe("Session");
  });
});

describe("CSV", () => {
  it("has CubeTime's columns plus the penalty, quoted where needed", () => {
    const e = exported("S", [
      { timeMs: 12345 },
      { timeMs: 9000, patch: { penalty: "plus2", comment: 'good, "fast"' } },
      { timeMs: 0, patch: { penalty: "dnf", comment: "=HYPERLINK(1)" } },
    ]);
    expect(sessionCsv(e).split("\r\n")).toEqual([
      "Time,Penalty,Comment,Scramble,Date",
      "12.345,OK,,R U R' U',2024-05-01T12:00:00.000Z",
      '9.000,+2,"good, ""fast""",R U R\' U\',2024-05-01T12:00:00.000Z',
      "0.000,DNF,\"'=HYPERLINK(1)\",R U R' U',2024-05-01T12:00:00.000Z",
      "",
    ]);
  });
  it("one session is one file; several are zipped with unique names; trashed solves are left out", () => {
    const one = buildExport("csv", [exported("My/Session", [{ timeMs: 1000 }, { timeMs: 2000, patch: { deleted: true } }])], N_T0);
    expect(one.sName).toBe("Timeroni - My_Session.csv");
    expect(text(one.data).trim().split("\r\n")).toHaveLength(2);

    const many = buildExport("csv", [exported("A", [{ timeMs: 1000 }]), exported("a", [{ timeMs: 2000 }]), exported("B", [])], N_T0);
    expect(many.sName).toBe("Timeroni Export (CSV).zip");
    expect(readZip(many.data).map((e) => e.sName)).toEqual(["A.csv", "a (2).csv", "B.csv"]);
  });
});

describe("day CSV (Stats > DAILY)", () => {
  it("lists the day's solves oldest first with session and event, without trashed ones", () => {
    const a = session("Main");
    const b = session("OH, slow", { event: "333oh" });
    const aSolves = [
      solve(b.id, 20000, { event: "333oh", createdAt: N_T0 + 2000 }),
      solve(a.id, 12345, { createdAt: N_T0 }),
      solve(a.id, 9999, { createdAt: N_T0 + 1000, deleted: true }),
    ];
    const all = dayCsvFile(aSolves, [a, b], "2024-05-01");
    expect(all.sName).toBe("Timeroni - All sessions - 2024-05-01.csv");
    expect(all.sMime).toBe("text/csv");
    expect(text(all.data).split("\r\n")).toEqual([
      "Session,Event,Time,Penalty,Comment,Scramble,Date",
      "Main,333,12.345,OK,,R U R' U',2024-05-01T12:00:00.000Z",
      "\"OH, slow\",333oh,20.000,OK,,R U R' U',2024-05-01T12:00:02.000Z",
      "",
    ]);
    expect(dayCsvFile([aSolves[1] as Solve], [a, b], "2024-05-01", "My/Main").sName).toBe("Timeroni - My_Main - 2024-05-01.csv");
  });
});

describe("ODS", () => {
  it("is a zip with an uncompressed mimetype first, then content, styles and manifest", () => {
    const file = buildExport("ods", [exported("S", [{ timeMs: 1000 }])], N_T0);
    expect(file.sName).toBe("Timeroni Export.ods");
    const aEntries = readZip(file.data);
    expect(aEntries.map((e) => e.sName)).toEqual(["mimetype", "content.xml", "styles.xml", "META-INF/manifest.xml"]);
    expect(text(aEntries[0]?.data ?? new Uint8Array())).toBe("application/vnd.oasis.opendocument.spreadsheet");
  });
  it("has one sheet per session (unique names), numbers as floats and escaped text", () => {
    const sXml = odsContentXml([
      exported("Main", [{ timeMs: 12345, patch: { comment: "<b>&\u0001" } }]),
      exported("Main", [{ timeMs: 1, patch: { penalty: "dnf" } }]),
    ]);
    expect(sXml).toContain('table:name="Main"');
    expect(sXml).toContain('table:name="Main 2"');
    expect(sXml).toContain('office:value-type="float" office:value="12.345"');
    expect(sXml).toContain("<text:p>&lt;b&gt;&amp;</text:p>");
    expect(sXml).toContain("<text:p>DNF</text:p>");
    expect(sXml).not.toContain("\u0001");
  });
  it("keeps the lines of a scramble with one line per cube (MultiBLD, relay)", () => {
    const sXml = odsContentXml([exported("Multi", [{ timeMs: 1000, patch: { scramble: "R U\nF2 D" } }])]);
    expect(sXml).toContain("<text:p>R U</text:p><text:p>F2 D</text:p>");
  });
});

describe("csTimer JSON", () => {
  it("uses csTimer's session layout, penalties and scramble types", () => {
    const parsed = JSON.parse(
      csTimerJson([
        exported("3x3", [{ timeMs: 12345 }, { timeMs: 9000, patch: { penalty: "plus2", comment: "c" } }, { timeMs: 7000, patch: { penalty: "dnf" } }]),
        exported("BLD", [], { event: "333bf" }),
      ]),
    ) as { session1: unknown[]; session2: unknown[]; properties: { sessionData: string } };
    expect(parsed.session1).toEqual([
      [[0, 12345], "R U R' U'", "", N_T0 / 1000],
      [[2000, 9000], "R U R' U'", "c", N_T0 / 1000],
      [[-1, 7000], "R U R' U'", "", N_T0 / 1000],
    ]);
    expect(parsed.session2).toEqual([]);
    expect(JSON.parse(parsed.properties.sessionData)).toEqual({ "1": { name: "3x3", scrType: "333" }, "2": { name: "BLD", scrType: "333ni" } });
    expect(buildExport("cstimer", [], N_T0).sName).toBe("Timeroni Export (csTimer).json");
  });
});

describe("phases", () => {
  const multi = () =>
    exported("Multi", [{ timeMs: 40000, patch: { phasesMs: [10000, 25000, 40000] } }, { timeMs: 9000 }], { type: "multiphase", nPhases: 3 });

  it("CSV and ODS get Phase 1..n columns with durations (empty for solves without phases)", () => {
    const aLines = sessionCsv(multi()).trimEnd().split("\r\n");
    expect(aLines[0]).toBe("Time,Penalty,Comment,Scramble,Date,Phase 1,Phase 2,Phase 3");
    expect(aLines[1]?.endsWith(",10.000,15.000,15.000")).toBe(true);
    expect(aLines[2]?.endsWith(",,,")).toBe(true);
    const sXml = odsContentXml([multi()]);
    expect(sXml).toContain("<text:p>Phase 3</text:p>");
    expect(sXml).toContain('office:value="15.000"');
  });

  it("sessions without phases keep the plain columns", () => {
    expect(sessionCsv(exported("S", [{ timeMs: 1000 }])).split("\r\n")[0]).toBe("Time,Penalty,Comment,Scramble,Date");
  });

  it("csTimer JSON appends the split points newest first and reads back as the same phases", async () => {
    const raw = JSON.parse(csTimerJson([multi()])) as { session1: unknown[][] };
    expect(raw.session1[0]?.[0]).toEqual([0, 40000, 25000, 10000]);
    expect(raw.session1[1]?.[0]).toEqual([0, 9000]);
    const parsed = await parseImport(csTimerJson([multi()]));
    if (parsed.format !== "cstimer") throw new Error("not csTimer");
    expect(parsed.sessions[0]?.solves.map((s) => s.phasesMs)).toEqual([[10000, 25000, 40000], undefined]);
  });
});

describe("MultiBLD", () => {
  it("CSV and ODS get Solved / Attempted columns when the session has multi results", () => {
    const multi = exported("Multi", [{ timeMs: 3130000, patch: { event: "333mbf", multi: { solved: 7, attempted: 8 } } }, { timeMs: 1000, patch: { event: "333mbf" } }], { event: "333mbf" });
    const aLines = sessionCsv(multi).trimEnd().split("\r\n");
    expect(aLines[0]).toBe("Time,Penalty,Comment,Scramble,Date,Solved,Attempted");
    expect(aLines[1]?.endsWith(",7,8")).toBe(true);
    expect(aLines[2]?.endsWith(",,")).toBe(true);
    const sXml = odsContentXml([multi]);
    expect(sXml).toContain("<text:p>Attempted</text:p>");
    expect(sXml).toContain('office:value="8"');
  });
});

describe("Timeroni backup", () => {
  it("keeps every field, also solves in the trash", () => {
    const e = exported("S", [{ timeMs: 1000, patch: { phasesMs: [400, 1000], roundId: crypto.randomUUID() } }, { timeMs: 2000, patch: { deleted: true } }]);
    const parsed = JSON.parse(text(buildExport("backup", [e], N_T0).data)) as { format: string; version: number; exportedAt: number; sessions: Session[]; solves: Solve[] };
    expect(parsed).toEqual({ format: "timeroni-backup", version: 1, exportedAt: N_T0, sessions: [e.session], solves: e.solves });
    expect(backupJson([], N_T0)).toContain('"sessions": []');
  });
});

describe("backup reminder", () => {
  const nNow = N_T0;
  it("starts the 30 days on first use only", () => {
    expect(startBackupClock({ nLastBackupAt: 0, nBackupReminderAt: 0 }, nNow)).toEqual({ nBackupReminderAt: nNow + N_BACKUP_INTERVAL_MS });
    expect(startBackupClock({ nLastBackupAt: 0, nBackupReminderAt: 5 }, nNow)).toBeNull();
  });
  it("is due after the interval and only with solves", () => {
    const state = { nLastBackupAt: 0, nBackupReminderAt: nNow };
    expect(isBackupDue(state, nNow, true)).toBe(true);
    expect(isBackupDue(state, nNow - 1, true)).toBe(false);
    expect(isBackupDue(state, nNow, false)).toBe(false);
    expect(isBackupDue({ nLastBackupAt: 0, nBackupReminderAt: 0 }, nNow, true)).toBe(false);
  });
  it("a backup restarts the 30 days, Not now waits a week", () => {
    expect(afterBackup(nNow)).toEqual({ nLastBackupAt: nNow, nBackupReminderAt: nNow + N_BACKUP_INTERVAL_MS });
    expect(snoozeBackup(nNow)).toEqual({ nBackupReminderAt: nNow + 7 * N_DAY_MS });
  });
  it("describes the last backup", () => {
    expect(lastBackupText(0, nNow)).toBe("never");
    expect(lastBackupText(nNow - 1000, nNow)).toBe("today");
    expect(lastBackupText(nNow - N_DAY_MS, nNow)).toBe("yesterday");
    expect(lastBackupText(nNow - 45 * N_DAY_MS, nNow)).toBe("45 days ago");
  });
});
