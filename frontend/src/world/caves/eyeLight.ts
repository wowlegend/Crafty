// eyeLight.ts: how much of the sky's light comes to where the player is, 0 to 1: the terrain worker's own answer (light.ts), so what stands in a
// cave darkens by the same number as its walls. The page asks a few times a second, and the light follows as an eye does.
import { CHUNK_SIZE, chunkOf } from '../chunkLayout.ts';
import { useGameStore } from '../../store/useGameStore.jsx';
import type { ToLand } from '../landMessages.ts';

const ASK_EVERY_MS = 180;
/** Outside its light is whole by here, so nothing that is seen from the open is ever dimmed. */
const WHOLE = 0.42;
/** The least of the sky that is left where none comes. */
export const LEAST = 0.07;

export const eyeLight = {
  /** What the worker last said. */
  told: 1,
  /** What it is drawn as now, LEAST to 1. */
  open: 1,
};
let asked = 0;

/** Asks for the player's place, now and then. */
export function askEyeLight(post: (msg: ToLand) => void, now: number) {
  const p = useGameStore.getState().playerPosition;
  if (!p || now - asked < ASK_EVERY_MS) return;
  asked = now;
  const x = Math.floor(p.x), y = Math.floor(p.y + 0.6), z = Math.floor(p.z), cx = chunkOf(x), cz = chunkOf(z);
  post({ type: 'light_at', payload: { cx, cz, x: x - cx * CHUNK_SIZE, y, z: z - cz * CHUNK_SIZE } });
}

/** Follows it, `delta` seconds on; answers what the sky's light is times. */
export function followEyeLight(delta: number) {
  const to = LEAST + (1 - LEAST) * Math.min(1, eyeLight.told / WHOLE);
  eyeLight.open += (to - eyeLight.open) * Math.min(1, delta * 2.6);
  if (Math.abs(to - eyeLight.open) < 0.002) eyeLight.open = to;
  return eyeLight.open;
}
/** How deep in the dark the player is, 0 in the open to 1. */
export const inTheDark = () => 1 - (eyeLight.open - LEAST) / (1 - LEAST);
