// site.ts — where the Ember Rift hangs: an island of stone and gold in the sky near the Hearth, with a beam of light up to it. It
// takes no land, so it moves no other place and leaves what a player built on the ground. The terrain worker lays its rock
// (missions/stamp.js) and keeps the beam's foot clear of trees; the main thread asks where it is. Pure.
//
// Its frame is a mission site's (missions/sites.js): +z faces home. `floor` is the height walked on, h = 0.
import { BLOCK_ID } from '../../world/blockIds.js';
import { isLandmarkChunk } from '../../world/landmarks.js';
import { CHUNK_SIZE, chunkOf } from '../../world/chunkLayout.js';
import { seaAt } from '../../sea/seaColumn.js';
import { missionSites, toLocal, toWorld } from '../sites.ts';
import { AIR, UNTOUCHED } from '../blueprint.ts';

type Noise2D = (x: number, y: number) => number;
type LandAt = (x: number, z: number) => number;
export interface RiftSite { id: 'rift'; x: number; z: number; turn: number; y: number; floor: number }

/** The height walked on: over every hill near home. */
const TOP_Y = 98;
const FROM_HOME_M = 104;
/** The mean radius of the island, and how far down its rock goes in the middle. */
export const RADIUS = 21;
const DEEP = 9;
/** Under all of its rock, and over whatever stands on the land there. */
export const UNDER_Y = TOP_Y - DEEP - 1;
/** The beam stands off the island's lip, on the side toward home; the lip runs out to it. */
export const BEAM = Object.freeze({ x: 0, z: 29, r: 2.1 });
export const LIP = Object.freeze({ half: 2.6, from: 16, to: 26 });
/** Two places' middles keep this between them. */
const APART_M = 131;

/** How far the rock reaches from the middle, along the local bearing of (x, z). */
export function edgeAt(x: number, z: number): number {
  const a = Math.atan2(x, z);
  return RADIUS + 1.1 * Math.sin(3 * a + 0.7) + 0.8 * Math.sin(5 * a + 2) + 0.4 * Math.sin(9 * a);
}
/** Whether there is rock under a local point; `pad` metres in from the edge when more than 0, out from it when less. */
export function overRock(x: number, z: number, pad = 0): boolean {
  if (Math.abs(x) < LIP.half - pad && z > LIP.from && z < LIP.to - pad) return true;
  return Math.hypot(x, z) < edgeAt(x, z) - pad;
}

const byNoise = new WeakMap<Noise2D, RiftSite>();
/** The Rift of the world of `noise2D`: of the bearings round home, the one whose beam stands on the best ground. */
export function riftSite(noise2D: Noise2D, landAt: LandAt): RiftSite {
  let site = byNoise.get(noise2D);
  if (site) return site;
  const others = Object.values(missionSites(noise2D, landAt)) as { x: number; z: number }[];
  let best = Infinity;
  for (let k = 0; k < 24; k++) {
    // First where a new player looks when the game begins, and then further round from there.
    const side = (k % 2 ? 1 : -1) * Math.ceil(k / 2), a = -Math.PI / 2 + side * (Math.PI / 12);
    const x = Math.round(Math.cos(a) * FROM_HOME_M), z = Math.round(Math.sin(a) * FROM_HOME_M);
    const turn = ((Math.round(Math.atan2(-x, -z) / (Math.PI / 2)) % 4) + 4) % 4;
    const at: RiftSite = { id: 'rift', x, z, turn, y: TOP_Y, floor: TOP_Y };
    const foot = toWorld(at, BEAM.x, BEAM.z), y = landAt(foot.x, foot.z);
    let cost = Math.abs(side) * 2;
    if (y < 34) cost += 1000;
    for (const [dx, dz] of [[4, 0], [-4, 0], [0, 4], [0, -4]]) cost += Math.abs(landAt(foot.x + dx, foot.z + dz) - y) * 4;
    if (seaAt(noise2D, foot.x, foot.z, landAt) !== null) cost += 1000;
    if (isLandmarkChunk(chunkOf(foot.x), chunkOf(foot.z))) cost += 100;
    if (others.some((o) => Math.hypot(o.x - x, o.z - z) < APART_M)) cost += 200;
    if (cost < best) { best = cost; site = Object.freeze(at); }
  }
  byNoise.set(noise2D, site!);
  return site!;
}

/** What the Rift makes of the cell whose middle is local (x, z) and whose floor is `h` over the ground walked on. */
function cellOf(x: number, h: number, z: number): number {
  if (h >= 0 || h < -DEEP || !overRock(x, z)) return UNTOUCHED;
  const k = Math.min(1, Math.hypot(x, z) / RADIUS);
  return h >= -Math.max(2, Math.round(DEEP * Math.sqrt(1 - k * k))) ? BLOCK_ID.stone : UNTOUCHED;
}

const near = (site: RiftSite, wx: number, wz: number, m: number) => Math.abs(wx - site.x) <= m && Math.abs(wz - site.z) <= m;

/** Lay its rock into chunk (cx, cz) (missions/stamp.js stampMissions). */
export function stampRift(blocks: Uint8Array, cx: number, cz: number, terrainPass: Uint8Array | null, noise2D: Noise2D, landAt: LandAt, slot: (x: number, y: number, z: number) => number) {
  const site = riftSite(noise2D, landAt), bx = cx * CHUNK_SIZE, bz = cz * CHUNK_SIZE;
  if (!near(site, bx + CHUNK_SIZE / 2, bz + CHUNK_SIZE / 2, LIP.to + CHUNK_SIZE)) return;
  for (let lz = 0; lz < CHUNK_SIZE; lz++) for (let lx = 0; lx < CHUNK_SIZE; lx++) {
    const p = toLocal(site, bx + lx + 0.5, bz + lz + 0.5);
    for (let h = -DEEP; h < 0; h++) {
      const block = cellOf(p.x, h, p.z);
      if (block === UNTOUCHED) continue;
      const i = slot(lx, site.floor + h, lz);
      blocks[i] = block;
      if (terrainPass) terrainPass[i] = 0;
    }
  }
}

/** Which cells of chunk (cx, cz), chunk-local, are its rock, all of it under a model (rock.ts); null where none is. */
export function riftClothes(noise2D: Noise2D, landAt: LandAt, cx: number, cz: number) {
  const site = riftSite(noise2D, landAt), bx = cx * CHUNK_SIZE + 0.5, bz = cz * CHUNK_SIZE + 0.5;
  if (!near(site, bx + CHUNK_SIZE / 2, bz + CHUNK_SIZE / 2, LIP.to + CHUNK_SIZE)) return null;
  return (x: number, y: number, z: number) => {
    const p = toLocal(site, bx + x, bz + z);
    return cellOf(p.x, y - site.floor, p.z) !== UNTOUCHED;
  };
}

/** Its own cells, and the air over them a player could wall themselves up in (missions/stamp.js madeAt). */
export function riftMadeAt(noise2D: Noise2D, landAt: LandAt, wx: number, y: number, wz: number): number | null {
  if (y < TOP_Y - DEEP || y > TOP_Y + 24) return null;
  const site = riftSite(noise2D, landAt);
  if (!near(site, wx, wz, LIP.to + 1)) return null;
  const p = toLocal(site, wx + 0.5, wz + 0.5);
  const block = cellOf(p.x, y - site.floor, p.z);
  return block !== UNTOUCHED ? block : y >= TOP_Y && overRock(p.x, p.z) ? AIR : null;
}

/** Between which heights its rock may lie in a world column, or null where it has none there. */
export function riftRockAt(noise2D: Noise2D, landAt: LandAt, wx: number, wz: number): [number, number] | null {
  const site = riftSite(noise2D, landAt);
  if (!near(site, wx, wz, LIP.to + 1)) return null;
  const p = toLocal(site, wx + 0.5, wz + 0.5);
  return overRock(p.x, p.z) ? [TOP_Y - DEEP, TOP_Y - 1] : null;
}

/** Whether a column is the beam's foot, kept bare of trees. */
export function riftTreeless(noise2D: Noise2D, wx: number, wz: number, landAt: LandAt): boolean {
  const site = riftSite(noise2D, landAt);
  if (!near(site, wx, wz, BEAM.z + 8)) return false;
  const p = toLocal(site, wx + 0.5, wz + 0.5);
  return Math.hypot(p.x - BEAM.x, p.z - BEAM.z) < 7 || overRock(p.x, p.z, -1);
}
/** Whether nothing of nature's own may appear in a column: on the island, or at the beam's foot. */
export const riftCalm = riftTreeless;
