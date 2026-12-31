// The one call of the Isleback (world/isleback.ts), heard across the valley as it comes over the ridge: low, long, and quiet enough to miss.
import { getAudioBridge } from '../audio/audioBridge.ts';
import { ahead } from '../render/ahead/ahead.ts';

/** How loud it is close by, and the metres over which that halves. */
const LOUD = 0.15, HALF = 420;
/** Its pitch, Hz, at these seconds: it swells up a fifth, hangs, and sinks lower than it began. */
const PITCH = [[0, 66], [2.2, 97], [4.1, 99], [6.4, 74], [8.6, 55]] as const, LASTS = 9.2;
/** The strengths of its overtones: a phone plays nothing under 200 Hz, and must sing it by these. */
const TONES = [0, 1, 0.62, 0.55, 0.4, 0.3, 0.16, 0.1, 0.05];

let echoes: Float32Array<ArrayBuffer>[] | null = null;
/** Has the valley's answer made, for one call. It takes a frame's time and more, so it is asked for as the beast comes into the haze, a minute before it calls. */
export function readyCall() { if (!echoes) void ahead('valley', true).then((made) => { echoes = made; }); }
function valley(ctx: BaseAudioContext) {
  if (!echoes) return null; // then it calls over a still valley
  const b = ctx.createBuffer(2, echoes[0]!.length, ctx.sampleRate);
  echoes.forEach((e, c) => b.copyToChannel(e, c));
  echoes = null;
  return b;
}

/** It calls, `away` metres from who hears it. Nothing where there is no sound yet. */
export function callOver(away: number) {
  const { ctx, busInput } = getAudioBridge();
  if (!ctx || !busInput || ctx.state !== 'running') return;
  const now = ctx.currentTime + 0.05, out = ctx.createGain(), dry = ctx.createGain(), echo = ctx.createConvolver(), dull = ctx.createBiquadFilter(), swell = ctx.createGain();
  out.gain.value = LOUD * 2 ** (-away / HALF);
  dry.gain.value = 0.35; echo.buffer = valley(ctx); dull.type = 'lowpass'; dull.frequency.setValueAtTime(260, now); dull.frequency.linearRampToValueAtTime(620, now + 3); dull.frequency.linearRampToValueAtTime(230, now + LASTS);
  swell.gain.setValueAtTime(0, now); swell.gain.linearRampToValueAtTime(0.5, now + 1.6); swell.gain.linearRampToValueAtTime(1, now + 3.6); swell.gain.linearRampToValueAtTime(0.55, now + 6.6); swell.gain.linearRampToValueAtTime(0, now + LASTS);
  const wave = ctx.createPeriodicWave(new Float32Array(TONES.length), new Float32Array(TONES));
  const throats = [0, 7, -5].map((cents) => { // three voices a hair apart, so it beats slowly as a great chest does
    const o = ctx.createOscillator(); o.setPeriodicWave(wave); o.detune.value = cents;
    for (const [i, [at, hz]] of PITCH.entries()) if (i) o.frequency.exponentialRampToValueAtTime(hz, now + at); else o.frequency.setValueAtTime(hz, now);
    o.connect(swell); o.start(now); o.stop(now + LASTS + 0.1);
    return o;
  });
  swell.connect(dull); dull.connect(dry); dull.connect(echo); dry.connect(out); echo.connect(out); out.connect(busInput);
  throats[0]!.onended = () => { setTimeout(() => { out.disconnect(); echo.disconnect(); }, 4500); };
}
