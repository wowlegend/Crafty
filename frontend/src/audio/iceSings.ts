// The wave that never fell sings (world/standingWave.ts). Ice that is under a strain lets go of it somewhere, and the crack's high notes run through the sheet faster than its low ones: from afar it is a
// call that falls, as of some bird of glass, with the hall's own echo after it; and now and then the whole of it groans.
import { getAudioBridge } from './audioBridge.ts';

/** From how far off it is heard, metres; from one call to the next, seconds, as it comes out over many. */
export const SINGS_M = 190;
const MEAN_S = 9, LONG_S = 3.4, LOUD = 0.2;

/** One call, or a groan: the sound at the ice itself, from -1 to 1. */
export function iceCall(rate: number, k: number, random = Math.random): Float32Array {
  const n = Math.floor(rate * LONG_S), dry = new Float32Array(n), groan = k === 3, top = 2600 + 1500 * random(), runs = 5 + 5 * random();
  let turn = 0, second = 0, rough = 0, peak = 1e-6;
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    if (groan) {
      rough += (random() * 2 - 1 - rough) * 0.02;
      turn += ((64 + 20 * Math.sin(t * 1.9) + 90 * rough) * Math.PI * 2) / rate;
      dry[i] = (Math.sin(turn) + 0.6 * Math.sin(turn * 2.01) + 0.45 * Math.sin(turn * 3.98) + 0.25 * Math.sin(turn * 7.03)) * Math.sin(Math.min(1, t / 2.6) * Math.PI) ** 2;
    } else {
      // How late a note comes goes by the root of its height: so the height falls with the square of the time.
      const hz = 92 + top / (1 + t * runs) ** 2;
      turn += (hz * Math.PI * 2) / rate; second += (hz * 1.52 * Math.PI * 2) / rate;
      dry[i] = (Math.sin(turn) + 0.35 * Math.sin(second)) * Math.exp(-t * 3.1) * Math.min(1, t * 900) + (random() * 2 - 1) * Math.exp(-t * 190) * 0.5;
    }
  }
  // The hall gives it back, each time duller and later.
  const out = new Float32Array(dry);
  for (const [late, much] of [[0.083, 0.5], [0.197, 0.38], [0.371, 0.27], [0.62, 0.17], [0.94, 0.1]] as const) {
    let dull = 0;
    for (let i = Math.floor(late * rate), j = 0; i < n; i++, j++) { dull += (dry[j]! - dull) * (0.5 - late * 0.4); out[i]! += dull * much * 1.6; }
  }
  for (const v of out) peak = Math.max(peak, Math.abs(v));
  for (let i = 0; i < n; i++) out[i] = (out[i]! / peak) * Math.min(1, (n - i) / (rate * 0.4));
  return out;
}

let made: AudioBuffer[] | null = null;
/** Asked each frame, `dt` seconds on, with the ice `away` metres off and `side` (-1 to 1) of where the listener looks. */
export function makeIceSings(random = Math.random) {
  let left = 3;
  return (dt: number, away: number, side: number) => {
    if (away > SINGS_M || !(dt > 0) || (left -= dt) > 0) return;
    left = -MEAN_S * Math.log(1 - random() * 0.98);
    const { ctx, busInput } = getAudioBridge(), near = 1 - away / SINGS_M;
    if (!ctx || !busInput || ctx.state !== 'running') return;
    made ??= [0, 1, 2, 3].map((k) => { const call = iceCall(ctx.sampleRate, k), b = ctx.createBuffer(1, call.length, ctx.sampleRate); b.getChannelData(0).set(call); return b; });
    const from = ctx.createBufferSource(), dull = ctx.createBiquadFilter(), gain = ctx.createGain(), pan = ctx.createStereoPanner();
    from.buffer = made[Math.floor(random() * made.length)]!; from.playbackRate.value = 0.7 + random() * 0.55;
    dull.type = 'lowpass'; dull.frequency.value = 500 + 6500 * near * near;
    gain.gain.value = LOUD * near ** 1.6 * (0.35 + 0.65 * random()); pan.pan.value = Math.max(-0.8, Math.min(0.8, side + (random() - 0.5) * 0.9));
    from.connect(dull).connect(gain).connect(pan).connect(busInput);
    from.start();
    from.onended = () => pan.disconnect();
  };
}
