// grassBend.js: what the meadow's shader bends its grass around. It has 8 `entityPositions`: everyone playing first, then
// the mobs and villagers nearest the one at this browser.
import { EYE_HEIGHT_M } from '../combat/swingOrigin.js';

/** Slot count the shader declares (`uniform vec3 entityPositions[8]`). */
export const BEND_SLOTS = 8;

/** The height the shader skips (`pos.y > 9990.0`), for a slot nobody fills. */
export const INACTIVE = 9999;

/** From a player's point (net/players.js, the eye) down to where a mob's position stands over its floor, half a metre up,
 *  so a person parts the grass as a boar does. The body's centre is 0.95 m over the ground. */
export const EYE_TO_BEND_M = EYE_HEIGHT_M + 0.95 - 0.5;

const far = new Float64Array(BEND_SLOTS); // each filled slot's squared distance on the ground, for the mobs' order

/**
 * Write the bend sources into `slots`, BEND_SLOTS {x, y, z} the caller keeps (the uniform's own vectors). `mobs` is a list
 * of { position }, an {x, y, z} or an [x, y, z]; one with a coordinate that is no number is left out, since the shader's
 * skip test is false for NaN and the slot would bend nothing.
 */
export function writeBendSources(people, mobs, slots) {
  let n = 0;
  const put = (i, x, y, z) => { const s = slots[i]; s.x = x; s.y = y; s.z = z; };
  for (let i = 0; i < people.length && n < BEND_SLOTS; i++) {
    const p = people[i];
    if (Number.isFinite(p.x + p.y + p.z)) put(n++, p.x, p.y - EYE_TO_BEND_M, p.z);
  }
  const first = n, here = people[0];
  for (let m = 0; m < mobs.length && first < BEND_SLOTS; m++) {
    const p = mobs[m]?.position;
    if (!p) continue;
    const listed = Array.isArray(p);
    const x = listed ? p[0] : p.x, y = listed ? p[1] : p.y, z = listed ? p[2] : p.z;
    if (!Number.isFinite(x + y + z)) continue;
    const d = here ? (x - here.x) ** 2 + (z - here.z) ** 2 : 0;
    if (n === BEND_SLOTS && !(d < far[n - 1])) continue;
    let i = n < BEND_SLOTS ? n++ : n - 1;
    for (; i > first && far[i - 1] > d; i--) {
      far[i] = far[i - 1];
      put(i, slots[i - 1].x, slots[i - 1].y, slots[i - 1].z);
    }
    far[i] = d;
    put(i, x, y, z);
  }
  while (n < BEND_SLOTS) put(n++, INACTIVE, INACTIVE, INACTIVE);
}
