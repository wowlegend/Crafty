import { texture, fract, floor, mix, vec2 } from 'three/tsl';
import * as THREE from 'three';
import type { GameState } from '../store/gameState.ts';
import type { Vec2 } from '../types/nodes.ts';
import { SEA_LEVEL } from '../world/oceanProfile.ts';

// How high the ground, a roof or a treetop stands round the player, one height a metre, for what falls and drifts in the
// air: rain stops at a roof, splashes lie on the ground, fireflies keep to the grass. Each height is one probe of the
// world, asked a few a frame and nearest first; a cell keeps its answer until the player has walked it out of range.

export const GROUND_SPAN = 48;
const UNKNOWN = -900;
const cells = new Uint16Array(GROUND_SPAN * GROUND_SPAN).fill(THREE.DataUtils.toHalfFloat(UNKNOWN));
const owner = new Int32Array(GROUND_SPAN * GROUND_SPAN * 2).fill(1 << 30);
const map = new THREE.DataTexture(cells, GROUND_SPAN, GROUND_SPAN, THREE.RedFormat, THREE.HalfFloatType);
map.wrapS = map.wrapT = THREE.RepeatWrapping;
map.needsUpdate = true;

const order = (() => {
  const at: [x: number, z: number][] = [];
  const half = GROUND_SPAN / 2;
  for (let z = -half; z < half; z++) for (let x = -half; x < half; x++) at.push([x, z]);
  return at.sort((a, b) => a[0] ** 2 + a[1] ** 2 - b[0] ** 2 - b[1] ** 2);
})();
let walk = 0;
let recheck = 0;

/** The village's roofs, a height a metre: they are models and no ground (world/structureColliders.ts), so nobody's probe finds them, and without them it
 *  rained in the lodge. `at` holds their triangles, three corners each, in the world. */
const roofs = new Map<string, number>();
export function setRoofs(at: ArrayLike<number> | null | undefined) {
  roofs.clear();
  for (let i = 0; at && i + 8 < at.length; i += 9) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = Array.from({ length: 9 }, (_, k) => at[i + k]), d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    if (Math.abs(d) < 1e-4) continue; // it stands upright: a gable
    for (let x = Math.floor(Math.min(ax, bx, cx)); x < Math.max(ax, bx, cx); x++) for (let z = Math.floor(Math.min(az, bz, cz)); z < Math.max(az, bz, cz); z++) {
      const px = x + 0.5 - cx, pz = z + 0.5 - cz, a = ((bz - cz) * px + (cx - bx) * pz) / d, b = ((cz - az) * px + (ax - cx) * pz) / d;
      if (a >= 0 && b >= 0 && a + b <= 1) roofs.set(`${x} ${z}`, Math.max(roofs.get(`${x} ${z}`) ?? -Infinity, a * ay + b * by + (1 - a - b) * cy));
    }
  }
  owner.fill(1 << 30); // all of it is asked anew
}

/** Ask up to `probes` heights round (x, z). `groundAt(x, z)` answers a height, or null where the world is not in yet. */
export function readGround(groundAt: GameState['getMobGroundLevel'], x: number, z: number, probes: number) {
  if (!groundAt) return;
  const cx = Math.round(x);
  const cz = Math.round(z);
  const ask = ([dx, dz]: [x: number, z: number], stale: boolean) => {
    const wx = cx + dx;
    const wz = cz + dz;
    const i = (((wz % GROUND_SPAN) + GROUND_SPAN) % GROUND_SPAN) * GROUND_SPAN + (((wx % GROUND_SPAN) + GROUND_SPAN) % GROUND_SPAN);
    if (stale && owner[i * 2] === wx && owner[i * 2 + 1] === wz) return false;
    const y = groundAt(wx + 0.5, wz + 0.5);
    const known = y !== null && Number.isFinite(y);
    cells[i] = THREE.DataUtils.toHalfFloat(known ? Math.max(y, SEA_LEVEL, roofs.get(`${wx} ${wz}`) ?? SEA_LEVEL) : UNKNOWN);
    owner[i * 2] = known ? wx : 1 << 30;
    owner[i * 2 + 1] = wz;
    map.needsUpdate = true;
    return true;
  };
  let left = probes;
  // Cells the walk has brought into range, nearest first; a full look at the list a frame is only comparisons.
  if (walk >= order.length) walk = 0;
  for (let n = 0; n < order.length && left > 1; n++) {
    if (ask(order[walk], true)) left -= 1;
    walk = (walk + 1) % order.length;
  }
  // And one it already knows, so a wall just built is met by the rain.
  ask(order[recheck], false);
  recheck = (recheck + 7) % order.length;
}

/** The height at a world (x, z) within GROUND_SPAN / 2 of the player, far below everything where it is not known. */
export const groundNode = (xz: Vec2) => texture(map, fract(xz.div(GROUND_SPAN))).level(0).r;

/** The same, eased between the four nearest cells: for what hangs over the ground and must not hop from step to step. */
export const groundEasedNode = (xz: Vec2) => {
  const p = xz.sub(0.5);
  const i = floor(p).add(0.5);
  const f = p.sub(floor(p));
  const at = (x: number, z: number) => groundNode(i.add(vec2(x, z)));
  return mix(mix(at(0, 0), at(1, 0), f.x), mix(at(0, 1), at(1, 1), f.x), f.y);
};
