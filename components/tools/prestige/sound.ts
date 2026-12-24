/* Small own synth for the Manchester Prestige effects (no audio files). Silent where Web Audio is missing. */
type SoundName = "w" | "m" | "w0" | "m0" | "fin" | "spirit";

let ctx: AudioContext | null = null;

function tone(nFreq: number, nAt: number, nDur: number, type: OscillatorType = "triangle", nVol = 0.14): void {
  if (!ctx) return;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const t0 = ctx.currentTime + nAt;
  osc.type = type;
  osc.frequency.value = nFreq;
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(nVol, t0 + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + nDur);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t0);
  osc.stop(t0 + nDur + 0.05);
}

const M_SOUNDS: Record<SoundName, () => void> = {
  w: () => [660, 880].forEach((f, i) => tone(f, i * 0.09, 0.25)),
  m: () => [587, 523].forEach((f, i) => tone(f, i * 0.1, 0.28, "sawtooth", 0.06)),
  w0: () => {
    [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, i * 0.09, 0.5));
    [1047, 1319, 1568].forEach((f) => tone(f, 0.6, 1.4, "triangle", 0.09));
  },
  m0: () => [1175, 1109, 932, 880, 784, 698, 622, 587].forEach((f, i) => tone(f, i * 0.11, 0.35, "sawtooth", 0.05)),
  spirit: () => [440, 554, 659, 880, 1109].forEach((f, i) => tone(f, i * 0.18, 0.9, "sine", 0.1)),
  fin: () => {
    [392, 523, 659, 784].forEach((f, i) => tone(f, i * 0.16, 0.4));
    [523, 659, 784, 1047].forEach((f) => tone(f, 0.75, 1.8, "triangle", 0.08));
  },
};

export function playSound(name: SoundName): void {
  try {
    ctx ??= new AudioContext();
    // Started outside a tap (another player's legend), the context may still be suspended.
    if (ctx.state === "suspended") void ctx.resume();
    M_SOUNDS[name]();
  } catch (cause: unknown) {
    // No Web Audio here (old browser, blocked): the effect stays silent.
    console.warn("Prestige sound failed:", cause);
  }
}
