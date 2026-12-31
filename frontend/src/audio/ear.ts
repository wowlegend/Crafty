// ear.ts: by itself, because it takes three, and the title's own sounds (glide.ts) wait for nothing of the scene's.
import { AudioListener } from 'three';
import { ahead } from './glide.ts';

const STEP_S = 0.1;
/**
 * The game's ears. three glides them, and whatever sounds in the world, to where they stand, over as long as the page's last step was: back in time where
 * that clock is set by hand (scripts/visual/media.mjs), and minutes long after another tab, at whose end the ears are for a blink where they were before it.
 */
export function makeEar() {
  // oxlint-disable-next-line crafty/never -- and this
  const ear = new AudioListener();
  let step = 0;
  Object.defineProperty(ear, 'timeDelta', { get: () => step, set: (s: number) => { step = Math.min(STEP_S, ahead(s)); } });
  return ear;
}
