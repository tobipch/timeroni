/**
 * Minimal ZIP writer (stored entries, no compression). Enough for ODS (whose "mimetype" entry must be
 * the first one and uncompressed) and for bundling several CSV files.
 */

export interface ZipEntry {
  sName: string;
  data: Uint8Array;
}

const A_CRC_TABLE = (() => {
  const a = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    a[n] = c >>> 0;
  }
  return a;
})();

export function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (const nByte of data) c = (A_CRC_TABLE[(c ^ nByte) & 0xff] as number) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** DOS date/time of the entries (local time, 2 s resolution). */
function dosDateTime(date: Date): { nTime: number; nDate: number } {
  const nYear = Math.max(1980, date.getFullYear());
  return {
    nTime: (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2),
    nDate: ((nYear - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate(),
  };
}

export function createZip(aEntries: readonly ZipEntry[], date: Date = new Date()): Uint8Array {
  const encoder = new TextEncoder();
  const { nTime, nDate } = dosDateTime(date);
  const aLocal: Uint8Array[] = [];
  const aCentral: Uint8Array[] = [];
  let nOffset = 0;

  for (const entry of aEntries) {
    const name = encoder.encode(entry.sName);
    const nCrc = crc32(entry.data);
    const nSize = entry.data.length;

    const local = new Uint8Array(30 + name.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true); // version needed
    lv.setUint16(6, 0x0800, true); // UTF-8 names
    lv.setUint16(8, 0, true); // stored
    lv.setUint16(10, nTime, true);
    lv.setUint16(12, nDate, true);
    lv.setUint32(14, nCrc, true);
    lv.setUint32(18, nSize, true);
    lv.setUint32(22, nSize, true);
    lv.setUint16(26, name.length, true);
    local.set(name, 30);
    aLocal.push(local, entry.data);

    const central = new Uint8Array(46 + name.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true); // version made by
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, nTime, true);
    cv.setUint16(14, nDate, true);
    cv.setUint32(16, nCrc, true);
    cv.setUint32(20, nSize, true);
    cv.setUint32(24, nSize, true);
    cv.setUint16(28, name.length, true);
    cv.setUint32(42, nOffset, true);
    central.set(name, 46);
    aCentral.push(central);

    nOffset += local.length + nSize;
  }

  const nCentralSize = aCentral.reduce((n, a) => n + a.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, aEntries.length, true);
  ev.setUint16(10, aEntries.length, true);
  ev.setUint32(12, nCentralSize, true);
  ev.setUint32(16, nOffset, true);

  const aParts = [...aLocal, ...aCentral, end];
  const out = new Uint8Array(aParts.reduce((n, a) => n + a.length, 0));
  let nPos = 0;
  for (const part of aParts) {
    out.set(part, nPos);
    nPos += part.length;
  }
  return out;
}
