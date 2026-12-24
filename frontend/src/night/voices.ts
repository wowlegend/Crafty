// voices.ts — the First Night's own voices (W3-A S1): a windup voice for each hostile archetype, played at the mob the
// moment its windup starts, plus the kindle, the wave call and the dawn swell, and the blood moon's: its horn
// (ui/DayNightAudio.jsx), its lords' roar (night/bloodPay.ts), and the thud and clink of what they drop (night/spoils.ts). The buffers are synth, registered into the
// sound bank when the night chunk installs (night.js); the mix by ear is Kevin's.
import { limitPeak } from '../audio/headroom.ts';
import { makePhaseAccumulator, sawFromPhase as saw } from '../audio/phase.ts';
import type { Mob } from '../ecs/entity.ts';
import { EVENTS, type on as busOn } from '../game/eventBus.ts';
import type { Place, Point, Triple } from '../types/place.ts';
import { HEARTH_BRAZIER, HEARTH_Y } from '../world/homeAnchor.ts';

/** At most this many windup voices sound at once: a siege of twenty husks is a few clear tells, not a wall of noise. */
export const MAX_WINDUP_VOICES = 3;
/** One voice does not start again within this of its last start: two husks winding up together sound once. */
export const VOICE_COOLDOWN_MS = 300;

/** Each hostile type's windup voice; both husks share theirs. A type not named here winds up silently. */
export const WINDUP_VOICE_OF_TYPE: Readonly<Record<string, NightVoice>> = {
  zombie: 'windupHusk',
  emberhusk: 'windupHusk',
  skitterling: 'windupSkitterling',
  duskhound: 'windupDuskhound',
  spider: 'windupSpider',
  moss_brute: 'windupMossBrute',
  skeleton: 'windupBowDraw',
};

const TAU = 2 * Math.PI;
const noise = () => Math.random() * 2 - 1;

// One mono buffer of `seconds`, each sample `fn(t, k, turn)` (k runs 0..1 over the voice; `turn(f)` is the phase of a pitch
// that moves, once a sample), guarded to `peak`.
export function synth(ctx: BaseAudioContext, seconds: number, fn: (t: number, k: number, turn: (f: number) => number) => number, peak = 0.9) {
  if (!ctx) return null;
  const rate = ctx.sampleRate;
  const n = Math.floor(rate * seconds);
  const buffer = ctx.createBuffer(1, n, rate);
  const d = buffer.getChannelData(0);
  const turn = makePhaseAccumulator(rate);
  for (let i = 0; i < n; i++) d[i] = fn(i / rate, i / n, turn);
  limitPeak(d, peak);
  return buffer;
}

// Each voice's length in seconds: the makers read it, and the cap counts a voice as sounding for this long.
const SECONDS = Object.freeze({
  windupHusk: 0.42, windupSkitterling: 0.3, windupDuskhound: 0.4, windupSpider: 0.36, windupMossBrute: 0.5,
  windupBowDraw: 0.4, kindleFlare: 1.2, waveCall: 1.1, dawnSwell: 2.4,
  bloodHorn: 4.4, lordRoar: 1.9, crateThud: 0.7, coin: 0.34,
});
type BloodVoice = 'bloodHorn' | 'lordRoar' | 'crateThud' | 'coin';
type NightVoice = Exclude<keyof typeof SECONDS, BloodVoice>;
type Maker = (ctx: BaseAudioContext) => AudioBuffer | null;

// A one-pole low-pass, a filter a sample: `lp(x, hz)`.
export function lowpass(rate: number) {
  let y = 0;
  return (x: number, hz: number) => (y += (x - y) * (1 - Math.exp((-TAU * hz) / rate)));
}

/** The night's voices, `(ctx) => AudioBuffer`, by name. */
export const NIGHT_VOICES: Readonly<Record<NightVoice, Maker>> = {
  // A throat-deep groan that rises into the swing: a saw climbing a third, breath over it.
  windupHusk: (ctx) => synth(ctx, SECONDS.windupHusk, (t, k, turn) => {
    const ph = turn(105 + 45 * k);
    const env = Math.min(t * 14, 1) * (1 - k * k);
    return (saw(ph) * 0.6 + saw(ph * 1.5) * 0.2 + noise() * 0.25) * env * 0.5;
  }),
  // A dry chitter: high clicks at 28 a second, quickening.
  windupSkitterling: (ctx) => synth(ctx, SECONDS.windupSkitterling, (t, k, turn) => {
    const ph = (turn(28 + 20 * k) / TAU) % 1;
    const click = ph < 0.18 ? Math.exp(-ph * 40) : 0;
    return (noise() * 0.6 + Math.sin(TAU * 2400 * t) * 0.4) * click * 0.55;
  }),
  // A snarl: a mid saw shaken by a fast growl, swelling to the lunge.
  windupDuskhound: (ctx) => synth(ctx, SECONDS.windupDuskhound, (t, k, turn) => {
    const ph = turn(170 + 60 * k);
    const growl = 0.6 + 0.4 * Math.sin(TAU * 32 * t);
    const env = Math.min(t * 10, 1) * (k < 0.85 ? 1 : (1 - k) / 0.15);
    return (saw(ph) * 0.55 + noise() * 0.3) * growl * env * 0.5;
  }),
  // A hiss that sharpens: noise with its low end taken off by differencing, rising.
  windupSpider: (ctx) => {
    let last = 0;
    return synth(ctx, SECONDS.windupSpider, (t, k) => {
      const n = noise();
      const hi = n - last * (0.6 + 0.35 * k);
      last = n;
      return hi * Math.min(t * 8, 1) * (1 - k * k * k) * 0.35;
    });
  },
  // A heave from the ground: a sub that lifts, a rumble under it, a stony grind on top.
  windupMossBrute: (ctx) => synth(ctx, SECONDS.windupMossBrute, (t, k, turn) => {
    const ph = turn(52 + 22 * k);
    const env = Math.min(t * 6, 1) * (1 - k * k);
    return (Math.sin(ph) * 0.7 + saw(ph * 2) * 0.2 + noise() * 0.2 * k) * env * 0.6;
  }),
  // A bowstring drawn: a creaking tone that rises as the string tightens, friction ticking under it.
  windupBowDraw: (ctx) => synth(ctx, SECONDS.windupBowDraw, (t, k, turn) => {
    const ph = turn(300 + 240 * k * k);
    const creak = (t * 60) % 1 < 0.3 ? 1 : 0.4;
    const env = Math.min(t * 20, 1) * (k < 0.9 ? 1 : (1 - k) / 0.1);
    return (Math.sin(ph) * 0.35 + noise() * 0.15 * creak) * env * 0.6;
  }),
  // The cold Hearth catching: a rush of air, then a warm fifth glowing up, crackles through it.
  kindleFlare: (ctx) => synth(ctx, SECONDS.kindleFlare, (t, k) => {
    const rush = noise() * Math.exp(-Math.abs(t - 0.18) * 9) * 0.5;
    const glow = (Math.sin(TAU * 196 * t) + Math.sin(TAU * 293.7 * t) * 0.7) * Math.min(t * 3, 1) * (1 - k) * 0.25;
    const crackle = Math.random() < 0.004 ? noise() * 0.8 : 0;
    return rush + glow + crackle;
  }),
  // A wave rising: two short blasts on a low horn, the second a fourth higher.
  waveCall: (ctx) => synth(ctx, SECONDS.waveCall, (t, _k, turn) => {
    const second = t >= 0.5;
    const tn = second ? t - 0.5 : t;
    const f = second ? 110 : 82.4;
    const env = Math.min(tn * 12, 1) * Math.exp(-Math.max(tn - 0.25, 0) * 6);
    const ph = turn(f * (1 + 0.03 * Math.sin(TAU * 6 * t)));
    return (saw(ph) * 0.5 + saw(ph * 1.005) * 0.3 + Math.sin(ph * 0.5) * 0.3) * env * 0.4;
  }),
  // The night breaking: a major chord that swells from nothing and settles, the bright fifth arriving last.
  dawnSwell: (ctx) => synth(ctx, SECONDS.dawnSwell, (t, k) => {
    const env = Math.sin(Math.PI * Math.min(k * 1.4, 1)) * (k < 0.7 ? 1 : (1 - k) / 0.3);
    const fifth = Math.min(Math.max((t - 0.5) * 2, 0), 1);
    return (Math.sin(TAU * 261.6 * t) + Math.sin(TAU * 329.6 * t) * 0.8 + Math.sin(TAU * 392 * t) * 0.6 * fifth
      + Math.sin(TAU * 523.3 * t) * 0.25) * env * 0.22;
  }),
};

/** The blood moon's, by name: longer to make and not needed for days, so night.js makes them when the page is idle. */
export const BLOOD_VOICES: Readonly<Record<BloodVoice, Maker>> = {
  // The blood moon's nightfall: two war horns a semitone apart, so they grind against each other, blown twice, the second
  // call falling a tone, over a slow double drum. An octave under the siege's own horn.
  bloodHorn: (ctx) => {
    if (!ctx) return null;
    const a = lowpass(ctx.sampleRate), b = lowpass(ctx.sampleRate), skin = lowpass(ctx.sampleRate);
    return synth(ctx, SECONDS.bloodHorn, (t, k) => {
      const second = t >= 2.05;
      const tn = second ? t - 2.05 : t, long = second ? 1.55 : 1.45;
      const f = (second ? 61.74 : 69.3) * (1 - 0.05 * Math.exp(-tn * 9)); // each call bends up into its note
      const env = Math.min(tn * 3.4, 1) * Math.exp(-Math.max(tn - long, 0) * (second ? 2.6 : 9));
      const reeds = saw(f * t) + saw(f * 1.0595 * t) * 0.85 + saw(f * 2.003 * t) * 0.3;
      const open = 260 + 1500 * env * env;
      const horn = b(a(reeds, open), open * 1.6) * env;
      const beat = t % 1.1, two = beat - 0.24;
      const hit = (x: number, hz: number) => (x < 0 ? 0 : Math.sin(TAU * (hz * x + 6 * (1 - Math.exp(-x * 16)) / 6)) * Math.exp(-x * 7));
      const drum = t < 3.6 ? hit(beat, 52) + hit(two, 47) * 0.7 + skin(noise(), 700) * (Math.exp(-beat * 60) + (two > 0 ? Math.exp(-two * 60) * 0.6 : 0)) : 0;
      return (Math.tanh(horn * 0.75) * 0.44 + drum * 0.34) * Math.min((1 - k) * 12, 1);
    });
  },
  // A blood lord coming out of the dark: a chest-deep roar that tears open, holds, and falls away.
  lordRoar: (ctx) => {
    if (!ctx) return null;
    const throat = lowpass(ctx.sampleRate), air = lowpass(ctx.sampleRate);
    let ph = 0;
    return synth(ctx, SECONDS.lordRoar, (t, k) => {
      const f = 58 + 62 * Math.sin(Math.PI * Math.min(k * 1.7, 1)) - 14 * k;
      ph += f / ctx.sampleRate;
      const shake = 0.62 + 0.38 * Math.sin(TAU * (31 - 9 * k) * t);
      const env = Math.min(t * 7, 1) * (k < 0.55 ? 1 : ((1 - k) / 0.45) ** 1.5);
      const voice = (saw(ph) + saw(ph * 1.52) * 0.55 + saw(ph * 0.5) * 0.6) * shake;
      const mouth = 380 + 1250 * Math.sin(Math.PI * Math.min(k * 1.35, 1));
      return Math.tanh((throat(voice, mouth) * 1.7 + air(noise(), 2600) * 0.55 * shake) * env) * 0.52;
    });
  },
  // A crate coming down: the weight in the ground, the boards' knock, the irons settling after it.
  crateThud: (ctx) => {
    if (!ctx) return null;
    const boards = lowpass(ctx.sampleRate);
    return synth(ctx, SECONDS.crateThud, (t) => {
      const weight = Math.sin(TAU * (44 * t + 1.9 * (1 - Math.exp(-t * 22)))) * Math.exp(-t * 9);
      const knock = boards(noise(), 900) * Math.exp(-t * 38) * 1.6 + Math.sin(TAU * 212 * t) * Math.exp(-t * 30) * 0.4;
      const ring = (at: number, hz: number) => (t < at ? 0 : (Math.sin(TAU * hz * (t - at)) + Math.sin(TAU * hz * 1.51 * (t - at)) * 0.6) * Math.exp(-(t - at) * 26));
      return (weight * 0.9 + knock + (ring(0.07, 1850) + ring(0.16, 2240) * 0.7 + ring(0.23, 1630) * 0.5) * 0.09) * Math.min(t * 900, 1);
    });
  },
  // A coin landing in the purse: a bright double clink.
  coin: (ctx) => synth(ctx, SECONDS.coin, (t) => {
    const clink = (at: number, hz: number) => (t < at ? 0 : (Math.sin(TAU * hz * (t - at)) + Math.sin(TAU * hz * 2.76 * (t - at)) * 0.35) * Math.exp(-(t - at) * 19) * Math.min((t - at) * 900, 1));
    return (clink(0, 1568) * 0.7 + clink(0.055, 2093)) * 0.4;
  }),
};

/** How long each voice holds a place under the cap, in ms. */
export const VOICE_MS = Object.freeze(Object.fromEntries(Object.entries(SECONDS).map(([k, s]) => [k, s * 1000]))) as Readonly<Record<NightVoice, number>>;

const at = <P extends Place | null | undefined>(p: P) => (Array.isArray(p) ? { x: p[0], y: p[1], z: p[2] } : p) as Point | Extract<P, null | undefined>;
const dist2 = (a: Point, b: Point) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2;

/**
 * The windup picker. Every windup offered in one run of the caller (the AI worker's reply walks its mobs in one loop) is
 * held until `defer` runs, then played nearest the listener first, skipping a voice inside its cooldown and stopping once
 * MAX_WINDUP_VOICES sound. `play(voice, [x, y, z])`, `listener()` a position, `now()` ms.
 */
export function makeWindupVoices({ play, listener, now, defer }: {
  play(voice: NightVoice, at: Place): void;
  listener(): Place | null | undefined;
  now(): number;
  defer(fn: () => void): void;
}) {
  let pending: { voice: NightVoice; pos: Place }[] = [];
  const sounding: number[] = []; // end times of the voices still sounding
  const lastStart = new Map<NightVoice, number>();
  function flush() {
    const batch = pending;
    pending = [];
    const t = now();
    for (let i = sounding.length - 1; i >= 0; i--) if (sounding[i] <= t) sounding.splice(i, 1);
    const l = at(listener());
    if (l) batch.sort((a, b) => dist2(at(a.pos), l) - dist2(at(b.pos), l));
    for (const w of batch) {
      if (sounding.length >= MAX_WINDUP_VOICES) break;
      if (t - (lastStart.get(w.voice) ?? -Infinity) < VOICE_COOLDOWN_MS) continue;
      lastStart.set(w.voice, t);
      sounding.push(t + VOICE_MS[w.voice]);
      play(w.voice, w.pos);
    }
  }
  return {
    windup(type: string, pos: Triple | null | undefined) {
      const voice = WINDUP_VOICE_OF_TYPE[type];
      if (!voice || !pos) return;
      if (!pending.length) defer(flush);
      pending.push({ voice, pos });
    },
  };
}

/**
 * Hang the night's voices on the bus: each windup at its mob, the kindle at the Hearth's brazier, each later wave's call
 * once at where its marchers stand, the dawn swell at the listener. `play(voice, [x, y, z], distance, jitter)` is the spatial
 * player; only the windups, heard over and over, vary their pitch.
 * Returns one unsubscribe.
 */
export function installNightVoices({ on, play, listener, mobs, now = () => performance.now(), defer = queueMicrotask }: {
  on: typeof busOn;
  play(voice: NightVoice, at: Place, distance: number, jitter: boolean): void;
  listener(): Place | null | undefined;
  mobs(): readonly Mob[];
  now?(): number;
  defer?(fn: () => void): void;
}) {
  const windups = makeWindupVoices({ play: (v, p) => play(v, p, 18, true), listener, now, defer });
  const called = new Set<string>();
  const offs = [
    on(EVENTS.windupStart, (type, pos) => windups.windup(type, pos)),
    on(EVENTS.kindle, () => play('kindleFlare', [HEARTH_BRAZIER.x, HEARTH_Y + 1.5, HEARTH_BRAZIER.z], 30, false)),
    on(EVENTS.siegeWave, (night, wave, ids) => {
      // The nightfall horn calls the first wave; a wave placed over several frames is heard as one wave.
      const key = `${night}:${wave}`;
      if (wave <= 1 || called.has(key)) return;
      called.add(key);
      const marching = mobs().filter((m) => ids?.includes(m.id));
      if (!marching.length) return;
      const c = marching.reduce((s, m) => [s[0] + m.position.x, s[1] + m.position.y, s[2] + m.position.z], [0, 0, 0]);
      play('waveCall', c.map((v) => v / marching.length), 60, false);
    }),
    on(EVENTS.dawn, () => {
      const l = at(listener());
      if (l) play('dawnSwell', [l.x, l.y, l.z], 60, false);
    }),
  ];
  return () => { for (const off of offs) off(); };
}
