/** Makes the audio of a Stackmat's data cable (for tests): 1200 baud, 8N1, lowest bit first. */
export function stackmatBytes(sStatus: string, sDigits: string): number[] {
  const nSum = [...sDigits].reduce((n, s) => n + Number(s), 64);
  return [...`${sStatus}${sDigits}`].map((s) => s.charCodeAt(0)).concat(nSum, 10, 13);
}

export interface SignalOptions {
  nRate: number;
  bInverted?: boolean;
  nGain?: number;
  nNoise?: number;
  /** The input's high-pass (audio inputs block direct current), corner frequency in Hz. */
  nHighPassHz?: number;
}

/** Packets with a pause between them, as the timer sends them. */
export function stackmatAudio(aPackets: readonly (readonly number[])[], { nRate, bInverted = false, nGain = 0.5, nNoise = 0, nHighPassHz = 0 }: SignalOptions): Float32Array {
  const aBits: number[] = Array<number>(30).fill(1);
  for (const aBytes of aPackets) {
    for (const nByte of aBytes) aBits.push(0, ...Array.from({ length: 8 }, (_, n) => (nByte >> n) & 1), 1);
    aBits.push(...Array<number>(25).fill(1));
  }
  const nPerBit = nRate / 1200;
  const aOut = new Float32Array(Math.floor(aBits.length * nPerBit));
  const nKeep = nHighPassHz > 0 ? 1 / (1 + (2 * Math.PI * nHighPassHz) / nRate) : 1;
  let nSeed = 1;
  let nBefore = 0;
  let nFiltered = 0;
  for (let i = 0; i < aOut.length; i++) {
    const nLevel = (aBits[Math.floor(i / nPerBit)] === 1) === bInverted ? -nGain : nGain;
    nFiltered = nHighPassHz > 0 ? nKeep * (nFiltered + nLevel - nBefore) : nLevel;
    nBefore = nLevel;
    nSeed = (nSeed * 16807) % 2147483647;
    aOut[i] = nFiltered + (nSeed / 2147483647 - 0.5) * 2 * nNoise;
  }
  return aOut;
}
