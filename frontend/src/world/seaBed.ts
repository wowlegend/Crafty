// seaBed.ts: what grows on the bed of the sea and of deep lakes, a column at a time (world/coverProps.ts calls it in the terrain worker). Warm water
// builds reefs, gardens of coral on the shelf where the light comes down; cooler water grows kelp, forests of it that rise to just under the
// waves; meadows of eelgrass lie between, and bare sand between those, so that each is a place one swims to. Pure.
import { hash01 } from '../game/grassVariation.ts';
import { BIOME_NAMES, type BiomeName } from './biomeTable.ts';
import { COVER_KIND as K, KELP_TALL } from './coverKinds.ts';
import { SEA_LEVEL } from './oceanProfile.ts';
import type { Noise } from './worldNoise.ts';
import { smoothstep } from '../utils/maths.ts';

const linear = (h: string) => [1, 3, 5].map((i) => { const c = parseInt(h.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const CORALS = ['#FF5F7E', '#FF8A3C', '#C45BFF', '#FFD23C', '#FF6FD0', '#5CE0FF', '#8CFF7A'].map(linear);
const GREEN = [linear('#FFFFFF'), linear('#E8FFC0'), linear('#FFE9A0')], STARS = ['#FF7A3C', '#FF4F6A', '#B07CFF', '#FFC24A'].map(linear), ROCK = linear('#9FA79C');

/** How warm the water is by the land's climate over it: 1 builds reefs, 0 grows kelp, and `murk` grows next to nothing. */
const WARM: Readonly<Record<BiomeName, number>> = { jungle: 1, savanna: 1, desert: 1, mesa: 0.9, meadow: 0.55, plains: 0.4, forest: 0.2, taiga: 0, snow: 0, swamp: 0.3 };
const warmth = BIOME_NAMES.map((n) => WARM[n]), COLD = BIOME_NAMES.indexOf('snow'), SWAMP = BIOME_NAMES.indexOf('swamp');

/** `put(kind, size, tint, sink)` stands one on this column. */
export function seaBed({ wx, wz, h, noise2D, shares, put }: {
  wx: number; wz: number; h: number; noise2D: Noise; shares: ArrayLike<number>; put: (kind: number, scale: number, tint: readonly number[], sink?: number) => void;
}) {
  const depth = SEA_LEVEL - h, roll = (salt: number) => hash01(wx, wz, 880 + salt), murk = shares[SWAMP]!;
  if (murk > 0.6) return;
  let warm = 0;
  for (let b = 0; b < warmth.length; b++) warm += shares[b]! * warmth[b]!;
  const live = 1 - murk, size = (lo: number, hi: number, salt: number) => lo + (hi - lo) * roll(salt) ** 2;
  // Broad patches, whose edges break up at arm's length.
  const patch = (wave: number, shift: number) => noise2D(wx / wave + shift, wz / wave - shift) * 0.8 + noise2D(wx / 6.5 - shift, wz / 6.5 + shift) * 0.2;

  const reef = smoothstep(0.02, 0.32, patch(31, 5.3)) * smoothstep(0.3, 0.6, warm) * smoothstep(1.4, 2.4, depth) * (1 - 0.7 * smoothstep(12, 18, depth)) * live;
  if (reef > 0) {
    // A garden has its own few colours, and passes slowly into the next one's.
    const drift = (noise2D(wx / 23 + 40, wz / 23 - 17) * 0.5 + 0.5) * CORALS.length, hue = (salt: number) => CORALS[Math.floor(drift + roll(salt) * 2.6) % CORALS.length]!;
    const deep = Math.min(1, depth / 3.2); // none of them stands out of the water at the edge of the shelf
    if (roll(0) < 0.09 * reef) put(roll(1) < 0.5 ? K.boulderA : K.boulderB, size(0.6, 1.9, 2) * deep, ROCK, 0.1);
    if (roll(3) < 0.26 * reef) put(K.staghorn, size(0.7, 1.9, 4) * deep, hue(5));
    if (roll(6) < 0.16 * reef) put(K.braincoral, size(0.6, 1.8, 7) * deep, hue(8));
    if (roll(9) < 0.17 * reef) put(K.seafan, size(0.7, 1.7, 10) * deep, hue(11));
    if (roll(12) < 0.1 * reef) put(K.tablecoral, size(0.8, 2.1, 13) * deep, hue(14));
    if (roll(15) < 0.13 * reef) put(K.spongetubes, size(0.7, 1.8, 16) * deep, hue(17));
    if (roll(18) < 0.34 * reef) put(K.anemone, size(0.7, 1.6, 19), hue(20));
  }

  const cool = 1 - smoothstep(0.35, 0.75, warm);
  const forest = smoothstep(0.04, 0.34, patch(47, -9.1)) * cool * smoothstep(3.4, 5, depth) * live;
  // It grows until a metre or so under the waves, and lies down there: here it stops short of them, each by its own.
  if (forest > 0 && roll(21) < 0.3 * forest) put(K.kelp, Math.min(3.6, (depth - 0.9 - roll(22) * 1.6) / KELP_TALL), GREEN[Math.floor(roll(23) * 3)]!);

  const meadow = smoothstep(0.0, 0.35, patch(24, 21.7)) * smoothstep(1.3, 2, depth) * (1 - smoothstep(9, 14, depth)) * (1 - 0.8 * shares[COLD]!) * live * (1 - 0.8 * Math.max(reef, forest));
  if (roll(24) < 0.6 * meadow) put(K.eelgrass, size(0.7, 1.5, 25), GREEN[Math.floor(roll(26) * 3)]!);

  if (roll(27) < 0.012) put(K.starfish, size(0.6, 1.4, 28), STARS[Math.floor(roll(29) * 4)]!);
  if (roll(30) < 0.006) put(K.boulderB, size(0.4, 1.3, 31), ROCK, 0.1);
  if (roll(32) < 0.02) put(K.pebbles, size(0.8, 1.6, 33), ROCK);
}
