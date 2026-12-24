// voices.ts: what a drop sounds like: a wisp breathed in, a rare thing come down, and what each kind of thing strikes the ground with.
import type { LootDrop } from '../ecs/entity.ts';
import { limitPeak } from '../audio/headroom.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { lookOfItem } from './look.ts';

const TAU = Math.PI * 2;
function made(ctx: BaseAudioContext, seconds: number, at: (t: number) => number, peak: number) {
  const rate = ctx.sampleRate, n = Math.floor(rate * seconds), buffer = ctx.createBuffer(1, n, rate), d = buffer.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = at(i / rate) * Math.min(1, (seconds - i / rate) * 40);
  limitPeak(d, peak);
  return buffer;
}
/** A glass bell struck with a finger: `hz` and its own high partials, the higher the sooner gone. */
const bell = (t: number, hz: number, dies: number) => (t < 0 ? 0 : Math.min(1, t * 260) * (Math.sin(TAU * hz * t) * Math.exp(-t * dies) + 0.3 * Math.sin(TAU * hz * 2.003 * t) * Math.exp(-t * dies * 1.6) + 0.14 * Math.sin(TAU * hz * 4.18 * t) * Math.exp(-t * dies * 3.4)));

export const DROP_VOICES = {
  // A soft bell with a breath in front of it. Each of a run is played a step higher (SoundManager.tsx playWisp).
  wisp: (ctx: BaseAudioContext) => {
    let air = 0;
    return made(ctx, 0.62, (t) => {
      air += ((Math.random() * 2 - 1) - air) * 0.32;
      return bell(t - 0.012, 587.33, 7.5) * 0.5 + bell(t - 0.02, 880, 10) * 0.16 + air * Math.min(1, t * 60) * Math.exp(-t * 17) * 0.24;
    }, 0.5);
  },
  // Three swallows out of a narrow neck, each a little higher as the bottle empties, a breath, and what it gives going down warm.
  drink: (ctx: BaseAudioContext) => {
    let air = 0, turn = 0;
    return made(ctx, 1.25, (t) => {
      const n = Math.min(2, Math.floor(t / 0.19)), u = t - n * 0.19, rate = ctx.sampleRate;
      const hz = u < 0.13 ? 150 + 26 * n + 300 * (u / 0.13) ** 2 : 0;
      turn += (TAU * hz) / rate;
      const gulp = t < 0.57 && u < 0.13 ? Math.sin(Math.PI * (u / 0.13)) ** 1.5 * (Math.sin(turn) + 0.35 * Math.sin(turn * 2.02)) : 0;
      air += ((Math.random() * 2 - 1) - air) * 0.12;
      const slosh = t < 0.6 ? 0.25 * Math.sin(Math.PI * Math.min(1, t / 0.6)) : 0;
      const at = t - 0.66, breath = at > 0 ? 0.55 * Math.sin(Math.PI * Math.min(1, at / 0.4)) ** 2 * (at < 0.4 ? 1 : 0) : 0;
      return gulp * 0.55 + air * (slosh + breath) * 0.75 + bell(t - 0.6, 329.63, 4.6) * 0.2 + bell(t - 0.68, 493.88, 4.8) * 0.15 + bell(t - 0.77, 659.26, 5) * 0.11;
    }, 0.32);
  },
  // Four bells up an open chord over a hum that swells and goes: heard across a field, and never mistaken for a coin.
  rareDrop: (ctx: BaseAudioContext) => made(ctx, 2.1, (t) => {
    const hum = Math.min(1, t * 7) * Math.exp(-t * 2.4) * (Math.sin(TAU * 146.83 * t) * 0.5 + Math.sin(TAU * 220.4 * t) * 0.34 + Math.sin(TAU * 293.2 * t) * 0.2);
    return hum * 0.55 + bell(t, 587.33, 3) * 0.42 + bell(t - 0.075, 880, 2.8) * 0.36 + bell(t - 0.15, 1174.66, 2.6) * 0.3 + bell(t - 0.235, 1480, 2.4) * 0.26;
  }, 0.72),
};

const METAL = /iron|crown|lodestone|anklet|bell|blade|last word|cup/i, GLASS = /diamond|emerald|potion|pearl|shard|glass|star|winter/i, BONE = /bone|fang|arrow|scale/i;
const STRIKES = { metal: ['clang', 1.7], glass: ['blockPlace:glass', 1.25], bone: ['blockPlace:wood', 1.3], soft: ['land:grass', 1.1] } as const;
/** `drop` came down: what it is made of is heard, and over that the light that stands up from a rare one, deeper the rarer it is. */
export function landVoice({ item, position: { x, y, z } }: LootDrop) {
  const play = useGameStore.getState().playSpatialSound, [voice, rate] = STRIKES[METAL.test(item) ? 'metal' : GLASS.test(item) ? 'glass' : BONE.test(item) ? 'bone' : 'soft'], { beam } = lookOfItem(item);
  play?.(voice, [x, y, z], rate, 12);
  if (beam) play?.('rareDrop', [x, y, z], 1.16 - beam * 0.026, 24 + beam * 4, false);
}
