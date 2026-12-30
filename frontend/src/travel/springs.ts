// springs.ts: the swamp's mushrooms throw whoever lands on them, or runs against a low one, back into the air (world/caps.ts). The harder they come
// down the higher they go, so low ones are the way up to the tall ones and a tall one the way over the wood.
import { BODY_OVER_FEET_M } from '../combat/swingOrigin.ts';
import { GameMethods } from '../GameMethods.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import type { Point } from '../types/place.ts';
import { capOf, type Cap } from '../world/caps.ts';
import { CHUNK_SIZE } from '../world/chunkLayout.ts';
import { loadedTrees } from '../world/loadedTrees.ts';
import { TREE_KIND, TREE_STRIDE } from '../world/treeKinds.ts';

/** m/s off a low one and off a tall one, the most of all, and how much of a fall comes back. */
const LOW = 20, TALL = 24, MOST = 30, BACK = 0.95;
/** So far under a tall one's skin the soles may have come, metres. A runner's foot meets the rim of a low one at any height. */
const INTO_M = 0.7;

export interface Spring extends Cap, Point { up: number }
let near: Spring[] = [], from = '', version = -1;
/** The caps of the chunks round (x, z), read again when the player or the trees have moved on. */
export function capsNear(x: number, z: number): readonly Spring[] {
  const cx = Math.floor(x / CHUNK_SIZE), cz = Math.floor(z / CHUNK_SIZE), key = `${cx}_${cz}`;
  if (key === from && version === loadedTrees.version) return near;
  from = key; version = loadedTrees.version; near = [];
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
    const trees = loadedTrees.chunks.get(`${cx + dx}_${cz + dz}`);
    if (trees) near.push(...springsOf(trees));
  }
  return near;
}
/** The caps among a chunk's trees. */
export function springsOf(trees: Float32Array): Spring[] {
  const out: Spring[] = [];
  for (let i = 0; i < trees.length; i += TREE_STRIDE) {
    const kind = trees[i + 3] === TREE_KIND.bigcap ? 'bigcap' : trees[i + 3] === TREE_KIND.stool ? 'stool' : null;
    if (kind) out.push({ x: trees[i]!, y: trees[i + 1]!, z: trees[i + 2]!, up: kind === 'stool' ? LOW : TALL, ...capOf(kind, trees[i + 4]!) });
  }
  return out;
}
/** How fast a body whose soles are at `feet` and that falls at `vy` is thrown up by one of `caps`, m/s, or 0. `dt` is the frame's: a slow one falls far in it. */
export function thrownBy(caps: readonly Spring[], feet: Readonly<Point>, vy: number, dt: number): number {
  if (vy > 1) return 0;
  for (const s of caps) {
    const d = Math.hypot(feet.x - s.x, feet.z - s.z) / (s.wide * 1.04);
    if (d >= 1) continue;
    const skin = s.y + s.top - s.deep * (1 - Math.sqrt(1 - d * d));
    if (feet.y < skin + 0.12 && feet.y > skin - Math.max(s.up === LOW ? s.top + 0.3 : INTO_M, -vy * dt * 1.6)) return Math.min(MOST, Math.max(s.up, -vy * BACK));
  }
  return 0;
}

const feet = { x: 0, y: 0, z: 0 };
/** This frame's throw for the player, whose body's middle is at `pos`, m/s, or 0; heard and seen. */
export function sprung(pos: Readonly<Point>, vy: number, dt: number): number {
  const caps = capsNear(pos.x, pos.z);
  if (!caps.length) return 0;
  feet.x = pos.x; feet.y = pos.y - BODY_OVER_FEET_M; feet.z = pos.z;
  const up = thrownBy(caps, feet, vy, dt);
  if (up) {
    useGameStore.getState().playSpatialSound?.('capSpring', [feet.x, feet.y, feet.z], 1.25 - (up - LOW) * 0.025, 30);
    GameMethods.spawnLootPop?.({ x: feet.x, y: feet.y, z: feet.z }, '#FFE7B0');
  }
  return up;
}
