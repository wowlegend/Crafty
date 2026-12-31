// afterglow.ts: what the sky does to the land while the sun is near its edge. The sun is still on what stands high: the peaks burn, from a line that climbs as the
// sun sinks, and before sunrise comes down from the summits. And the low land has the red sky's own light on it, where the hours either side give it the blue one's.
import * as THREE from 'three';

const { smoothstep } = THREE.MathUtils;
/** The last sun on a summit, and the light of a sky at its reddest from over the land and from low down. */
const PEAK = new THREE.Color('#FF7048'), OVER = new THREE.Color('#D6A2D6'), UNDER = new THREE.Color('#B07A86'), LOW = new THREE.Color('#FF7A54');
/** The sun on a peak as against the sun of the hour before (render/colourScript.ts), whose place it takes. */
const STRONG = 9;
/** Metres up where the light begins with the sun on the horizon, how far it climbs as `s` goes down by one, and never lower than this: the hills round home are 40 to 90
 *  high, the mountains 110 to 190 and the great one's crown twice that. */
const LINE = 78, CLIMB = 800, LOWEST = 72;

export interface Afterglow { /** The light on a peak, on what faces the sun. */ peak: THREE.Color; /** Metres up from where it is there. */ line: number; /** And on the great range past the land (world/farRange.ts), as the sine of the angle over the horizon. */ high: number; /** How red the sky is, 0 to 1. */ red: number }
export const makeAfterglow = (): Afterglow => ({ peak: new THREE.Color(0, 0, 0), line: LINE, high: 0, red: 0 });

/** The afterglow with the sun at `s` (colourScript.ts solarPhase) in a sky that is `clear`, 0 to 1. */
export function afterglowAt(s: number, clear: number, out = makeAfterglow()): Afterglow {
  out.red = clear * smoothstep(s, -0.13, -0.03) * (1 - smoothstep(s, 0.02, 0.1));
  out.peak.copy(PEAK).multiplyScalar(STRONG * clear * smoothstep(s, -0.17, -0.07) * (1 - smoothstep(s, 0.02, 0.105)));
  out.line = Math.max(LOWEST, LINE - CLIMB * s);
  out.high = Math.max(0, -s) * 1.7 - 0.03;
  return out;
}

/** Turns the hour's light on the land to that of the red sky: from above, from below, and from low on the sun's side. */
export function redden(red: number, f: { hemiSky: THREE.Color; hemiGround: THREE.Color; glowColor: THREE.Color; glowStrength: number }) {
  if (red <= 0) return;
  f.hemiSky.lerp(OVER, red * 0.75);
  f.hemiGround.lerp(UNDER, red * 0.7);
  f.glowColor.lerp(LOW, red);
  f.glowStrength += (0.62 - f.glowStrength) * red;
}
