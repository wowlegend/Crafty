// The sky as a light, worked out once a frame on the CPU: what the land throws back up under the player. Every shaded
// surface is lit by the sky above it and by this from below, so shade over grass is green and shade over sand is gold.
// PURE: the cover map's painted colours and one sky frame in, a colour out.
import * as THREE from 'three';
import { COVER_SIZE, coverMap } from './coverMap.js';

/** Metres from the eye the ground is read at, and how many frames pass between two readings. */
const REACH = 9;
const EVERY = 24;
/** How much of the light a patch of land throws up reaches the shade: the rest is under grass and in hollows. */
const BOUNCE = 0.62;

const wrap = (v: number) => ((Math.floor(v) % COVER_SIZE) + COVER_SIZE) % COVER_SIZE;
const land = new THREE.Color(0.16, 0.2, 0.09);
const seen = new THREE.Color();
const _c = new THREE.Color();
let frames = 0;

/** The land's own colour round (x, z), eased so a border between two countries is never a step. */
export function landColour(x: number, z: number): THREE.Color {
  if (frames++ % EVERY === 0) {
    const root = coverMap.textures.root.image.data as Uint8Array, tip = coverMap.textures.tip.image.data as Uint8Array;
    let n = 0;
    seen.setRGB(0, 0, 0);
    for (let i = 0; i < 9; i++) {
      const at = (wrap(z + (Math.floor(i / 3) - 1) * REACH) * COVER_SIZE + wrap(x + ((i % 3) - 1) * REACH)) * 4;
      if (root[at] + root[at + 1] + root[at + 2] === 0) continue; // no land loaded here
      _c.setRGB((root[at] + tip[at]) / 510, (root[at + 1] + tip[at + 1]) / 510, (root[at + 2] + tip[at + 2]) / 510, THREE.SRGBColorSpace);
      seen.add(_c);
      n += 1;
    }
    if (n) seen.multiplyScalar(1 / n); else seen.copy(land);
  }
  return land.lerp(seen, 0.03);
}

type Frame = { hemiSky: THREE.Color; hemiGround: THREE.Color; hemiIntensity: number; keyColor: THREE.Color; keyIntensity: number; keyDir: number[] };

/** Write the land's bounce into the frame's ground light, in place: what sun and sky put on `ground`, thrown back up.
 *  `share` is how far it takes over from the hour's authored ground colour (a boss's arena keeps its own). */
export function bounceInto(f: Frame, ground: THREE.Color, share: number): void {
  if (f.hemiIntensity <= 0 || share <= 0) return;
  const up = Math.max(0, f.keyDir[1]) * f.keyIntensity;
  const k = BOUNCE / f.hemiIntensity;
  _c.setRGB(
    ground.r * (f.keyColor.r * up + f.hemiSky.r * f.hemiIntensity) * k,
    ground.g * (f.keyColor.g * up + f.hemiSky.g * f.hemiIntensity) * k,
    ground.b * (f.keyColor.b * up + f.hemiSky.b * f.hemiIntensity) * k,
  );
  // The authored colour stays as a floor under it: light also comes round from the land beyond.
  f.hemiGround.multiplyScalar(1 - 0.6 * share).add(_c.multiplyScalar(share));
}
