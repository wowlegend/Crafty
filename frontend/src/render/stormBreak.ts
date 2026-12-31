// A storm has an end: some kilometres off, on the side the light comes from, its deck of cloud stops in a dark lip, and under it lies a band of
// clear bright sky. All of a storm's light comes in there: along the deck's underside, onto wet ground, into the rain. This says how much of it
// there is, which way and in what colour; the dome, the clouds, the air and the shadows of the clouds each read it.
import * as THREE from 'three';
import type { SkyFrame } from './mood.ts';
import type { skyWeather } from './skyWeather.ts';

/** `much` 0 to 1; `x`, `z` the level way to it; `color` linear light, as bright as the sky there. */
export const makeBreak = () => ({ much: 0, x: 1, z: 0, color: new THREE.Color() });
export type StormBreak = ReturnType<typeof makeBreak>;

/** The sun's height at which the moon takes over as what lights the clouds (skyDriver.ts). */
export const MOON_TAKES = -0.13;
const MOONLIT = new THREE.Color(0.1, 0.15, 0.27), GOLD = new THREE.Color(1.12, 0.97, 0.74), WHITE = new THREE.Color(1, 1, 1);
const smooth = (a: number, b: number, x: number) => THREE.MathUtils.smoothstep(x, a, b);

export function stormBreak(f: Pick<SkyFrame, 'sunDir' | 'moonDir' | 'sunColor' | 'glowColor' | 'daylight'>, w: Pick<typeof skyWeather, 'anvil' | 'storm' | 'deck' | 'dust' | 'snow' | 'fog'>, boss: number, out: StormBreak) {
  const s = f.sunDir[1], moonlit = s < MOON_TAKES, [x, , z] = moonlit ? f.moonDir : f.sunDir, long = Math.hypot(x, z) || 1;
  out.x = x / long; out.z = z / long;
  // It goes out while the light changes hands, for it would leap across the sky.
  out.much = Math.max(w.anvil, w.storm * 0.6) * Math.min(1, w.deck * 1.4) * (1 - boss) * (1 - w.dust) * (1 - 0.75 * w.snow) * (1 - Math.min(1, w.fog) * 0.8) * smooth(0.01, 0.07, Math.abs(s - MOON_TAKES));
  const low = 1 - smooth(0.05, 0.4, s);
  out.color.copy(f.sunColor).lerp(WHITE, 0.3 * (1 - low)).lerp(f.glowColor, low * 0.5).multiply(GOLD).multiplyScalar(0.25 + 0.85 * f.daylight);
  if (moonlit) out.color.copy(MOONLIT);
  return out;
}
