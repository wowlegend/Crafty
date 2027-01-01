// voices.ts: the sounds that play through a chain of their own and not as the bank's do (giantStep.ts, hooves.ts, iceSings.ts). The helper makes them (voice.job.ts): written on the page, a
// herd's thunder was a seventh of a second in the frame it set off.

const STEP_S = 2.2, THUNDER_S = 4, CALL_S = 3.4;

/** A foot of the Wanderer comes down: one low blow, the earth under it giving, and a few stones that settle. No two are of one pitch. */
const giantStep = (k: number) => (ctx: BaseAudioContext) => {
  const rate = ctx.sampleRate, n = Math.floor(rate * STEP_S), b = ctx.createBuffer(1, n, rate), out = b.getChannelData(0);
  let turn = 0, earth = 0, deep = 0;
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    turn += ((30 + k * 2.5 + 34 * Math.exp(-t * 16)) * Math.PI * 2) / rate;
    earth += (Math.random() * 2 - 1 - earth) * 0.035; deep += (earth - deep) * 0.08;
    // A phone plays nothing under 200 Hz, and hears it by its overtones.
    const knock = Math.sin(turn) + 0.5 * Math.sin(turn * 3) * Math.exp(-t * 7) + 0.34 * Math.sin(turn * 5) * Math.exp(-t * 11);
    out[i] = (knock * Math.exp(-t * 4.6) + (earth * 2.2 * Math.exp(-t * 5) + deep * 9 * Math.exp(-t * 2.2))) * Math.min(1, i / 90);
  }
  for (let s = 0; s < 9; s++) { // what it broke loose
    const from = Math.floor(rate * (0.12 + Math.random() * 1.1)), hz = 420 + Math.random() * 900, loud = 0.05 + Math.random() * 0.07;
    for (let i = 0; i < rate * 0.05 && from + i < n; i++) out[from + i]! += Math.sin((i / rate) * hz * Math.PI * 2) * Math.exp((-i / rate) * 110) * loud * (1 - from / n);
  }
  return b;
};

/** Hooves on turf: each a low knock that falls in pitch, with a little earth thrown up after it; in threes and a rest, as a gallop has them. */
function hooves(ctx: BaseAudioContext) {
  const rate = ctx.sampleRate, n = Math.floor(rate * THUNDER_S), buffer = ctx.createBuffer(2, n, rate), sides = [buffer.getChannelData(0), buffer.getChannelData(1)] as const;
  const knock = (at: number, pitch: number, loud: number, pan: number) => {
    const from = Math.floor(at * rate), last = Math.floor(rate * 0.13);
    let turn = 0, earth = 0;
    for (let i = 0; i < last; i++) {
      const t = i / rate, fall = Math.exp(-t * 34);
      turn += (pitch * (1 + 1.4 * Math.exp(-t * 70)) * Math.PI * 2) / rate;
      earth += (Math.random() * 2 - 1 - earth) * 0.16;
      const v = (Math.sin(turn) * fall + earth * Math.exp(-t * 52) * 1.1) * loud * Math.min(1, i / 40), k = (from + i) % n;
      sides[0][k]! += v * (1 - pan); sides[1][k]! += v * pan;
    }
  };
  // Eleven that one can make out, each at a stride of its own that fits the round, so nothing stops where it begins again.
  for (let beast = 0; beast < 11; beast++) {
    const strides = 9 + (beast % 3), first = Math.random() * 0.4, pitch = 58 + Math.random() * 42, loud = 0.1 + Math.random() * 0.16, pan = 0.15 + Math.random() * 0.7;
    for (let s = 0; s < strides; s++) for (const [i, foot] of [0, 0.11, 0.24, 0.36].entries()) knock(first + ((s + foot) / strides) * THUNDER_S + Math.random() * 0.012, pitch * (1 + i * 0.05), loud * (0.7 + Math.random() * 0.5), pan);
  }
  return buffer;
}

/** One call of the great wave's ice, or a groan: the sound at the ice itself, from -1 to 1. */
export function iceCall(rate: number, k: number, random = Math.random): Float32Array {
  const n = Math.floor(rate * CALL_S), dry = new Float32Array(n), groan = k === 3, top = 2600 + 1500 * random(), runs = 5 + 5 * random();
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

const ice = (k: number) => (ctx: BaseAudioContext) => { const call = iceCall(ctx.sampleRate, k), b = ctx.createBuffer(1, call.length, ctx.sampleRate); b.getChannelData(0).set(call); return b; };

export const GIANT_STEPS = ['giantStep:0', 'giantStep:1', 'giantStep:2'] as const;
export const ICE_CALLS = ['iceCall:0', 'iceCall:1', 'iceCall:2', 'iceCall:3'] as const;
export const CHAIN_VOICES = { [GIANT_STEPS[0]]: giantStep(0), [GIANT_STEPS[1]]: giantStep(1), [GIANT_STEPS[2]]: giantStep(2), hooves, [ICE_CALLS[0]]: ice(0), [ICE_CALLS[1]]: ice(1), [ICE_CALLS[2]]: ice(2), [ICE_CALLS[3]]: ice(3) };
