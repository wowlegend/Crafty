/**
 * Plays the fight's sounds (fightSound.ts says what they are made of) where they happen, and makes room for them: on a heavy
 * blow the music and the rest of the world drop for a blink and come back, which is most of why one hit sounds bigger than
 * the last. One fight sound is a few short sources into one panner, all of it gone when the longest ends.
 */
import { canSound } from './audioRecovery.ts';
import type { Dip, Force, Grain, Layer, Sound } from './fightSound.ts';
import type { Triple } from '../types/place.ts';

export type Grains = Partial<Record<Grain, { takes: AudioBuffer[]; last?: number }>>;
/** What the mixer plays through. `music` and `world` are the two gains a heavy blow dips; `out` is past both. */
export interface Desk { ctx: AudioContext; out: AudioNode; music: AudioParam | null; world: AudioParam | null; grains: Grains }

const gainOf = (db: number) => 10 ** (db / 20);
const NEAR = 2.5;          // metres: inside a sword's reach a fight is at full level
const FAR = 45;            // beyond this nothing is played at all
const VOICES = 36;         // sources at once. Past it only the crack and the body of a blow are played
const CROWD_MS = 70;       // blows this close together are one swing meeting many
const DIP_IN = 0.006;      // the drop has to be down before the body of the hit is
const FORGET = 1.5;        // seconds: how long a blow counts toward a fight being busy

/** The take to play: never the one before it. */
function take(grains: Grains, grain: Grain, random: () => number): AudioBuffer | null {
  const g = grains[grain];
  if (!g?.takes.length) return null;
  const n = g.takes.length;
  const i = n < 2 || g.last === undefined ? Math.floor(random() * n) : (g.last + 1 + Math.floor(random() * (n - 1))) % n;
  g.last = i;
  return g.takes[i];
}

/** A sound under way. `hush` ends it early: the air of a swing stops on the body it meets. */
export interface Playing {
  /** Down to `to` (0 is gone) within about `ms`. */
  hush(ms?: number, to?: number): void;
  readonly since: number;
}
/** What a light blow in a crowded fight gives up, in dB: the low end, a little of the thump, never the crack. */
const YIELDS: Partial<Record<Grain, number>> = { low: 9, drum: 9, 'knock:heavy': 3, 'knock:light': 3 };
const NOTHING: Playing = { hush() {}, since: 0 };

/**
 * The fight's own ceiling, just under where the master limiter wakes: that one takes 250 ms to let go, and a hit pushed into it
 * is pressed flat with everything after it. A soft knee keeps the first milliseconds of a hit and makes the rest denser.
 */
function presser(ctx: BaseAudioContext, out: AudioNode): AudioNode {
  const shape = ctx.createWaveShaper();
  const n = 1025, top = 0.68, drive = 3.2;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) curve[i] = top * Math.tanh((((i * 2) / (n - 1) - 1) * drive) / top);
  shape.curve = curve;
  shape.oversample = '2x';
  const lift = ctx.createGain();
  lift.gain.value = 1 / drive;
  lift.connect(shape); shape.connect(out);
  return lift;
}

/**
 * The place answering a heavy blow: a slap off the nearest wall or hillside, then a short dark tail. Made here, not recorded:
 * it is half a second of noise dying away. It goes out under the same ceiling, so it is heard once the blow has let go.
 */
function placeAround(ctx: BaseAudioContext, out: AudioNode, random: () => number): AudioNode {
  const room = ctx.createConvolver();
  const rate = ctx.sampleRate, n = Math.floor(rate * 0.9);
  const answer = ctx.createBuffer(2, n, rate);
  for (let c = 0; c < 2; c++) {
    const wave = answer.getChannelData(c);
    let dark = 0;
    for (let i = Math.floor(rate * 0.045); i < n; i++) {
      const t = i / rate;
      dark += ((random() * 2 - 1) - dark) * (0.08 + 0.5 * Math.exp(-t * 9)); // the far end of a tail has no treble left
      wave[i] = dark * Math.exp(-t * 7);
    }
    for (const [ms, db] of [[52 + c * 9, -3], [97 - c * 13, -7], [151 + c * 17, -11]]) wave[Math.floor((rate * ms) / 1000)] += gainOf(db) * 2;
  }
  room.buffer = answer;
  room.connect(out);
  return room;
}

export function createFightMixer(desk: Desk, { random = Math.random, ear = () => null as Triple | null } = {}) {
  const { ctx, out, grains } = desk;
  let live = 0;
  let lastBlow = -1;
  let bodies = 0;   // met by the swing under way
  let heat = 0;     // blows in the last moments, fading
  let tail: Playing | null = null;
  const press = presser(ctx, out);
  let room: AudioNode | null = null;
  let dippedUntil = 0;
  let dippedBy = 0;

  /** `share` is how much of the drop to take: in a crowded fight one that came with every blow would be a flutter. */
  function dip({ music, world, ms }: Dip, share = 1, t = ctx.currentTime) {
    // A smaller blow inside a bigger one's dip leaves it alone: two ramps on one gain would pump.
    if (t < dippedUntil && music * share > dippedBy) return;
    dippedUntil = t + ms / 1000;
    dippedBy = music * share;
    for (const [param, db] of [[desk.music, music], [desk.world, world]] as const) {
      if (!param) continue;
      param.cancelScheduledValues(t);
      param.setTargetAtTime(gainOf(db * share), t, DIP_IN);
      param.setTargetAtTime(1, dippedUntil, 0.1 + ms / 1500); // the deeper it went, the slower it comes back
    }
  }

  /**
   * `at` is where it happens; none means in the player's own head. `blow` marks a contact, so that the third body a swing
   * meets is quieter than the first and the low end is not piled three deep. `gapAt` is when a swing's edge arrives, in ms.
   */
  function play(sound: Sound, at: Triple | null = null, { db = 0, blow = false, gapAt = null as number | null } = {}): Playing {
    if (!sound.layers.length || !canSound(ctx)) return NOTHING;
    const t = ctx.currentTime;
    const e = at && ear();
    const away = at && e ? Math.hypot(at[0] - e[0], at[1] - e[1], at[2] - e[2]) : 0;
    if (away > FAR) return NOTHING;
    const crowded = blow && t - lastBlow < CROWD_MS / 1000;
    if (crowded && ++bodies > 4) return NOTHING; // nobody counts past four, and the fifth would only be mud
    // A long fight against many: after the first few blows the light ones give up some weight and most of their drop, so the
    // ear is not worn out and a heavy one still opens a hole. It is all back after a breath.
    const heavy = (sound.room ?? null) !== null;
    let busy = 0;
    if (blow && !crowded) {
      heat *= Math.exp((lastBlow - t) / FORGET);
      busy = heavy ? 0 : Math.min(1, Math.max(0, (heat - 1.6) / 2.4));
      heat++;
      bodies = 1;
      lastBlow = t;
      tail?.hush(45, 0.2); // what is left of the last blow makes way for this one
    }

    const mix = ctx.createGain();
    const level = gainOf(db - (crowded ? 2 + bodies * 2 : busy * 2));
    mix.gain.value = level;
    // The breath before the hit: the air drops out just as the edge arrives, and comes back if it met nobody.
    if (gapAt !== null) {
      const g = t + gapAt / 1000;
      mix.gain.setTargetAtTime(level * 0.03, Math.max(t, g - 0.045), 0.008);
      mix.gain.setTargetAtTime(level, g + 0.05, 0.02);
      if (sound.hold && !at) dip(sound.hold, 1, Math.max(t, g - sound.hold.ms / 1000));
    }
    let head: AudioNode = mix;
    let echo: AudioNode | null = null;
    if (at) {
      if (away > 8) { // air takes the top off first
        const dull = ctx.createBiquadFilter();
        dull.type = 'lowpass';
        dull.frequency.value = 20000 / (1 + (away / 14) ** 2);
        head.connect(dull); head = dull;
      }
      const pan = ctx.createPanner();
      pan.panningModel = 'equalpower'; pan.distanceModel = 'inverse';
      pan.refDistance = NEAR; pan.rolloffFactor = 0.8;
      pan.positionX.value = at[0]; pan.positionY.value = at[1]; pan.positionZ.value = at[2];
      head.connect(pan); head = pan;
    }
    head.connect(press);
    if (heavy && !crowded) {
      room ??= placeAround(ctx, press, random);
      const send = ctx.createGain();
      send.gain.value = gainOf(sound.room ?? 0);
      head.connect(send); send.connect(room);
      echo = send;
    }

    // What is over before the second landing goes through a gate of its own, shut for the last 45 ms before it.
    let first = mix;
    if (sound.twice) {
      first = ctx.createGain();
      first.gain.setTargetAtTime(0.06, t + sound.twice / 1000 - 0.05, 0.01);
      first.gain.setTargetAtTime(0.35, t + sound.twice / 1000 + 0.02, 0.05);
      first.connect(mix);
    }

    // One pitch for the whole blow, so its layers stay one thing, and a little of their own on each.
    const pitch = 0.95 + random() * 0.1;
    const sources: AudioBufferSourceNode[] = [];
    const start = (l: Layer) => {
      const buffer = take(grains, l.grain, random);
      if (!buffer) return;
      const src = ctx.createBufferSource();
      const g = ctx.createGain();
      src.buffer = buffer;
      src.playbackRate.value = l.rate * pitch * (0.98 + random() * 0.04);
      g.gain.value = gainOf(l.db + (random() - 0.5) * 2 - busy * (YIELDS[l.grain] ?? 0));
      src.connect(g); g.connect(sound.twice && l.at < sound.twice ? first : mix);
      src.onended = () => { live--; g.disconnect(); if (--playing === 0) { mix.disconnect(); head.disconnect(); echo?.disconnect(); } };
      src.start(t + l.at / 1000);
      live++; playing++; sources.push(src);
    };
    let playing = 0;
    for (const [i, l] of sound.layers.entries()) {
      if (i > 1 && live >= VOICES) break;
      if (crowded && (l.grain === 'low' || l.grain === 'drum')) continue;
      start(l);
    }
    if (playing === 0) { mix.disconnect(); head.disconnect(); echo?.disconnect(); return NOTHING; }
    if (sound.dip && away < 14 && !crowded) dip(sound.dip, 1 - busy * 0.75);
    const playingNow: Playing = {
      since: t,
      hush(ms = 12, to = 0) {
        const n = ctx.currentTime;
        mix.gain.cancelScheduledValues(n);
        mix.gain.setTargetAtTime(level * to, n, ms / 3000);
        if (to === 0) for (const s of sources) try { s.stop(n + (ms * 2) / 1000); } catch { /* it had ended */ }
      },
    };
    if (blow && !crowded) tail = playingNow;
    return playingNow;
  }

  return { play, dip, get live() { return live; } };
}
export type FightMixer = ReturnType<typeof createFightMixer>;
export type { Force };
