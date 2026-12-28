/**
 * GAN Smart Timer / GAN Halo Smart Timer Bluetooth LE protocol (own implementation from the public
 * packet layout). The timer notifies its state on characteristic fff5 of service fff0:
 * [0xFE, length, 0x01, state, ...payload, crc16 LE]. The STOPPED packet carries the measured time
 * (minutes u8, seconds u8, milliseconds u16 LE), so the time comes from the timer, not from the phone.
 */

export const S_GAN_SERVICE = "0000fff0-0000-1000-8000-00805f9b34fb";
export const S_GAN_STATE_CHARACTERISTIC = "0000fff5-0000-1000-8000-00805f9b34fb";

type GanState = "get-set" | "hands-off" | "running" | "stopped" | "idle" | "hands-on" | "finished";

const M_STATES: Record<number, GanState> = {
  1: "get-set",
  2: "hands-off",
  3: "running",
  4: "stopped",
  5: "idle",
  6: "hands-on",
  7: "finished",
};

export interface GanPacket {
  state: GanState;
  /** For "stopped" the time shown on the timer (a Stackmat also sends it with "running"). */
  nTimeMs?: number;
}

/** CRC-16/CCITT-FALSE (poly 0x1021, init 0xFFFF). */
export function crc16Ccitt(aBytes: Uint8Array): number {
  let nCrc = 0xffff;
  for (const nByte of aBytes) {
    nCrc ^= nByte << 8;
    for (let n = 0; n < 8; n++) nCrc = nCrc & 0x8000 ? (nCrc << 1) ^ 0x1021 : nCrc << 1;
  }
  return nCrc & 0xffff;
}

/** Parses one state notification; null for anything that is not a valid GAN timer packet. */
export function parseGanPacket(aBytes: Uint8Array): GanPacket | null {
  if (aBytes.length < 6) return null;
  const view = new DataView(aBytes.buffer, aBytes.byteOffset, aBytes.byteLength);
  if (view.getUint8(0) !== 0xfe) return null;
  if (crc16Ccitt(aBytes.subarray(2, aBytes.length - 2)) !== view.getUint16(aBytes.length - 2, true)) return null;
  const state = M_STATES[view.getUint8(3)];
  if (!state) return null;
  if (state !== "stopped") return { state };
  if (aBytes.length < 10) return null;
  return { state, nTimeMs: view.getUint8(4) * 60_000 + view.getUint8(5) * 1000 + view.getUint16(6, true) };
}
