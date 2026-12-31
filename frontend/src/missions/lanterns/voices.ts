import { synth } from '../../audio/synth.ts';
import { bell } from '../voices.ts';
import type { Voices } from '../types.ts';

export const VOICES = {
  /** A singing stone: a bell of glass, played higher or lower for each. */
  lanternNote: (ctx) => synth(ctx, 1.5, (t, k) => (bell(440, t, 1.5) * 0.7 + bell(880, t, 1) * 0.25 + Math.sin(Math.PI * 2 * 220 * t) * 0.25 * Math.exp(-t * 4)) * Math.min(1, t * 200) * (1 - k) ** 0.5),
} satisfies Voices;
