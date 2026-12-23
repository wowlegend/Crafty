/**
 * Plays the fight's sounds (fightSound.ts says what they are made of) where they happen, and makes room for them: on a heavy
 * blow the music and the rest of the world drop for a blink and come back, which is most of why one hit sounds bigger than
 * the last. One fight sound is a few short sources into one panner, all of it gone when the longest ends.
 */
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
const DIP_OUT = 0.13;      // time constant of the way back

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
export interface Playing { hush(ms?: number): void; readonly since: number }
const NOTHING: Playing = { hush() {}, since: 0 };

export function createFightMixer(desk: Desk, { random = Math.random, ear = () => null as Triple | null } = {}) {
  const { ctx, out, grains } = desk;
  let live = 0;
  let lastBlow = -1;
  let dippedUntil = 0;
  let dippedBy = 0;

  function dip({ music, world, ms }: Dip) {
    const t = ctx.currentTime;
    // A smaller blow inside a bigger one's dip leaves it alone: two ramps on one gain would pump.
    if (t < dippedUntil && music > dippedBy) return;
    dippedUntil = t + ms / 1000;
    dippedBy = music;
    for (const [param, db] of [[desk.music, music], [desk.world, world]] as const) {
      if (!param) continue;
      param.cancelScheduledValues(t);
      param.setTargetAtTime(gainOf(db), t, DIP_IN);
      param.setTargetAtTime(1, dippedUntil, DIP_OUT);
    }
  }

  /**
   * `at` is where it happens; none means in the player's own head. `blow` marks a contact, so that the third body a swing
   * meets is quieter than the first and the low end is not piled three deep.
   */
  function play(sound: Sound | null, at: Triple | null = null, { db = 0, blow = false } = {}): Playing {
    if (!sound?.layers.length) return NOTHING;
    const t = ctx.currentTime;
    const e = at && ear();
    const away = at && e ? Math.hypot(at[0] - e[0], at[1] - e[1], at[2] - e[2]) : 0;
    if (away > FAR) return NOTHING;
    const crowded = blow && t - lastBlow < CROWD_MS / 1000;
    if (blow && !crowded) lastBlow = t;

    const mix = ctx.createGain();
    mix.gain.value = gainOf(db + (crowded ? -5 : 0));
    let head: AudioNode = mix;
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
    head.connect(out);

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
      g.gain.value = gainOf(l.db + (random() - 0.5) * 2);
      src.connect(g); g.connect(mix);
      src.onended = () => { live--; g.disconnect(); if (--playing === 0) { mix.disconnect(); head.disconnect(); } };
      src.start(t + l.at / 1000);
      live++; playing++; sources.push(src);
    };
    let playing = 0;
    for (const [i, l] of sound.layers.entries()) {
      if (i > 1 && live >= VOICES) break;
      if (crowded && (l.grain === 'low' || l.grain === 'drum')) continue;
      start(l);
    }
    if (playing === 0) { mix.disconnect(); head.disconnect(); return NOTHING; }
    if (sound.dip && away < 14) dip(sound.dip);
    return {
      since: t,
      hush(ms = 25) {
        const n = ctx.currentTime;
        mix.gain.cancelScheduledValues(n);
        mix.gain.setTargetAtTime(0, n, ms / 3000);
        for (const s of sources) try { s.stop(n + (ms * 2) / 1000); } catch { /* it had ended */ }
      },
    };
  }

  return { play, dip, get live() { return live; } };
}
export type FightMixer = ReturnType<typeof createFightMixer>;
export type { Force };
