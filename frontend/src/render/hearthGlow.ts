import { Color } from 'three';

// The Hearth's flame this frame, 0 cold to 1 full, eased by HubRender.tsx: the fire, its sparks and its light on the village's walls read it.
export const hearthGlowRef = { current: 1 };
/** Which flame it burns with, 0 to 4: one more for each fifth step of the dark that was held (game/dark.ts marksOf), eased by HubRender.tsx. */
export const hearthMarksRef = { current: 0 };
/** What it throws on the stones and the walls about it, by the same: each flame's own light, and warm for as long as it can be. */
const LIGHTS = ['#FFA23C', '#FF8A5C', '#F07AA8', '#6FB4FF', '#C9C0FF'].map((c) => new Color(c));
export const hearthLight = LIGHTS[0].clone();
/** One frame of it, toward `marks`, by the share `k` of what is left. */
export function hearthTurns(marks: number, k: number) {
  const at = hearthMarksRef.current += (marks - hearthMarksRef.current) * k, a = Math.min(LIGHTS.length - 1, Math.max(0, Math.floor(at)));
  hearthLight.lerpColors(LIGHTS[a], LIGHTS[Math.min(LIGHTS.length - 1, a + 1)], at - a);
}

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
