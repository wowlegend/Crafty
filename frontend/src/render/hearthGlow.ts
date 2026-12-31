// The Hearth's flame this frame, 0 cold to 1 full, eased by HubRender.tsx: the fire, its sparks and its light on the village's walls read it.
export const hearthGlowRef = { current: 1 };

/** The village's lanterns and windows: they go out with the last fire, one after the other from the fire outward, and take light again the same way.
 *  `to` is what they turn to, 0 dark or 1, as far out as `front`, metres from the fire; past that they are still what they were. */
export const villageLamps = { front: 999, to: 1 };
const RUNS_MS = 13, VILLAGE_M = 90;
let world = -1;
/** One frame of it, `dt` seconds, in the `loaded`th world of this page: one that comes with its fire out has its lanterns out. */
export function lampsFollow(burn: 0 | 1, dt: number, loaded: number) {
  if (world !== loaded) { world = loaded; villageLamps.to = burn; villageLamps.front = 999; return; }
  if (villageLamps.to === burn) { if (villageLamps.front < VILLAGE_M) villageLamps.front += RUNS_MS * dt; else villageLamps.front = 999; return; }
  // Turned while it ran: it runs back the way it came.
  if (villageLamps.front < VILLAGE_M) { villageLamps.front -= RUNS_MS * dt; if (villageLamps.front > 0) return; villageLamps.to = burn; villageLamps.front = 999; } else { villageLamps.to = burn; villageLamps.front = 0; }
}
