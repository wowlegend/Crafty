// motePresence.ts — when the light motes exist, what they look like, and how they keep off the lens. PURE: no scene.
//
// The motes are fireflies: the colour script gives them a presence by the hour (render/colourScript.ts `motes`: 1 at
// night, a share at dusk and before dawn, 0 by day), and the sky frame carries it with the boss overlay applied
// (render/mood.ts sampleMood). By day there are none, so the mesh is not drawn at all. They drift in a box centred on
// the camera, so a mote can pass right in front of the eye; each one fades out as it nears the camera instead.

import type { SkyFrame } from './mood.ts';

/** A firefly's colour: a warm yellow-green, readable on the night key's blue-violet. */
export const FIREFLY_COLOR = '#C8F07A';

/** What they are on a blood moon's night: embers off a fire nobody lit (linear light over 1, so they still glow small). */
export const EMBER_MOTE = Object.freeze({ color: '#FF2E12', gain: 1.8, scale: 0.62 });

/** Opacity at full presence. */
export const FIREFLY_OPACITY = 0.6;

/** Below this presence the mote mesh is not drawn. */
export const MOTE_MIN_PRESENCE = 0.01;

/** The near-camera fade, metres: invisible inside the first, full beyond the second. */
export const MOTE_NEAR = Object.freeze([2.5, 6.0]);

/** Presence 0..1 from a sky frame (render/mood.ts skyFrameRef.current). A missing or non-finite value is 0. */
export function motePresence(frame: Partial<SkyFrame> | null | undefined) {
  const m = Number(frame?.motes);
  return Number.isFinite(m) ? Math.min(1, Math.max(0, m)) : 0;
}
