// stamp.js — a mission's rooms laid into the voxels a chunk is generated with, and the ward that keeps their stone. The
// terrain worker stamps (after the trees, before the player's own edits); the main thread asks wardAt before a pick, a
// block or a blast touches a cell.
import { CHUNK_SIZE, CHUNK_HEIGHT, voxelIndex } from '../world/chunkLayout.js';
import { AIR, UNTOUCHED, planCell, wardOf, type Blueprint } from './blueprint.ts';
import { missionSites, toLocal, MISSION_SITES } from './sites.ts';
import { bellPlan } from './bell/plan.ts';
import { mirrorPlan } from './mirror/plan.ts';
import { towerPlan } from './tower/plan.ts';
import { carveCave, CAVE_FLOOR, hollow } from './maps/cave.ts';
import { seaPlace } from '../sea/seaColumn.js';
import { riftMadeAt, riftRockAt, riftSite, stampRift } from './rift/site.ts';
import type { BuiltSite } from './types.ts';
import type { LandAt, Noise } from '../world/worldNoise.ts';

/** Each mission's rooms, by id. */
const PLANS: Readonly<Record<string, () => Blueprint>> = { bell: bellPlan, mirror: mirrorPlan, tower: towerPlan };
/** The rooms of the mission `id`, a blueprint (blueprint.ts), or null where it is land alone. */
export const missionRooms = (id: string) => PLANS[id]?.() ?? null;

/** What was made with no blueprint, as numbers by which two copies of the game are compared (net/sameGame.ts): where the Rift's island hangs, and which cells
 *  of Skull Rock are hollow. */
export function otherRooms(noise2D: Noise, landAt: LandAt): number[] {
  const { x, z, turn, y } = riftSite(noise2D, landAt), out = [x, z, turn, y].map((v) => Math.round(v * 16));
  for (let u = -10; u <= 10; u++) for (let v = -14; v <= 14; v++) for (let h = 0; h < 9; h++) out.push(hollow(u, CAVE_FLOOR + h, v) ? 1 : 0);
  return out;
}

/** A world column's and height's cell in the site's own frame. */
function localCell(site: BuiltSite, wx: number, y: number, wz: number) {
  const p = toLocal(site, wx + 0.5, wz + 0.5);
  return { x: Math.floor(p.x), h: y - site.floor, z: Math.floor(p.z) };
}

const reaches: Record<string, number> = {};
/** How far a blueprint reaches from its site, metres: past it a chunk is never asked cell by cell. */
const reachOf = (id: string) => {
  if (!reaches[id]) {
    const p = PLANS[id]();
    reaches[id] = Math.max(-p.x0, p.x0 + p.nx, -p.z0, p.z0 + p.nz) + 1;
  }
  return reaches[id];
};

/**
 * Write the missions' rooms into chunk (cx, cz). With `terrainPass`, clear each cell written there too, so a wall that
 * matches the rock it replaced is still a wall and not ground (world/smoothChunk.js groundMask). Answers whether a hollow of theirs that
 * daylight comes into by its mouth lies in the chunk.
 */
export function stampMissions(blocks: Uint8Array, cx: number, cz: number, terrainPass: Uint8Array | null, noise2D: Noise, landAt: LandAt): boolean {
  const sites = missionSites(noise2D, landAt);
  const baseX = cx * CHUNK_SIZE, baseZ = cz * CHUNK_SIZE;
  const hollow = carveCave(blocks, cx, cz, terrainPass, seaPlace(noise2D, landAt));
  for (const { id } of MISSION_SITES) {
    const site = sites[id];
    const REACH = reachOf(id);
    if (baseX > site.x + REACH || baseX + CHUNK_SIZE < site.x - REACH) continue;
    if (baseZ > site.z + REACH || baseZ + CHUNK_SIZE < site.z - REACH) continue;
    const plan = PLANS[id]();
    for (let lz = 0; lz < CHUNK_SIZE; lz++) {
      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        const c = localCell(site, baseX + lx, site.floor, baseZ + lz);
        if (planCell(plan, c.x, 0, c.z) === UNTOUCHED && !columnTouched(plan, c.x, c.z)) continue;
        for (let h = plan.h0; h < plan.h0 + plan.nh; h++) {
          const block = planCell(plan, c.x, h, c.z);
          const y = site.floor + h;
          if (block === UNTOUCHED || y < 1 || y >= CHUNK_HEIGHT) continue;
          const i = voxelIndex(lx, y, lz);
          blocks[i] = block;
          if (terrainPass) terrainPass[i] = 0;
        }
      }
    }
  }
  stampRift(blocks, cx, cz, terrainPass, noise2D, landAt, voxelIndex);
  return hollow;
}

function columnTouched(plan: Blueprint, x: number, z: number) {
  for (let h = plan.h0; h < plan.h0 + plan.nh; h++) if (planCell(plan, x, h, z) !== UNTOUCHED) return true;
  return false;
}

/** What a mission made of a cell: 'stone', 'crack' or 'soft' (blueprint.js wardOf), 'air' where it carved the cell out, or
 *  null where the ground is the world's. */
export function madeAt(noise2D: Noise, landAt: LandAt, wx: number, y: number, wz: number) {
  const rift = riftMadeAt(noise2D, landAt, wx, y, wz);
  if (rift !== null) return rift === AIR ? 'air' : wardOf(rift);
  const sites = missionSites(noise2D, landAt);
  for (const { id } of MISSION_SITES) {
    const site = sites[id];
    if (!site || !PLANS[id] || Math.abs(wx - site.x) > reachOf(id) || Math.abs(wz - site.z) > reachOf(id)) continue;
    const c = localCell(site, wx, y, wz);
    const block = planCell(PLANS[id](), c.x, c.h, c.z);
    if (block !== UNTOUCHED) return block === AIR ? 'air' : wardOf(block);
  }
  return null;
}

/** Between which heights something of a mission's, or the Rift's rock, may lie in a world column: [lowest, highest], or null where none does. */
export function madeBetween(noise2D: Noise, landAt: LandAt, wx: number, wz: number): [number, number] | null {
  const out: [number, number][] = [], sites = missionSites(noise2D, landAt), rock = riftRockAt(noise2D, landAt, wx, wz);
  if (rock) out.push(rock);
  for (const { id } of MISSION_SITES) {
    const site = sites[id];
    if (!site || !PLANS[id] || Math.abs(wx - site.x) > reachOf(id) || Math.abs(wz - site.z) > reachOf(id)) continue;
    const plan = PLANS[id](), c = localCell(site, wx, site.floor, wz);
    if (columnTouched(plan, c.x, c.z)) out.push([site.floor + plan.h0, site.floor + plan.h0 + plan.nh - 1]);
  }
  return out.length ? [Math.min(...out.map(([lo]) => lo)), Math.max(...out.map(([, hi]) => hi))] : null;
}

/** The ward on a cell: 'stone', 'crack' or 'soft', or null where the ground is the world's own to dig. */
export function wardAt(noise2D: Noise, landAt: LandAt, wx: number, y: number, wz: number) {
  const made = madeAt(noise2D, landAt, wx, y, wz);
  return made === 'air' ? null : made;
}

/** What says whether a column lies over a mission's own halls, whose light is their own (world/caves/light.ts); null for a square of land that none reaches. */
export function missionsOver(noise2D: Noise, landAt: LandAt, x0: number, z0: number, side: number): ((wx: number, wz: number) => boolean) | null {
  const sites = missionSites(noise2D, landAt), mid = side / 2;
  const near = MISSION_SITES.filter(({ id, box }) => Math.hypot(sites[id].x - x0 - mid, sites[id].z - z0 - mid) < Math.hypot(Math.max(-box.x0, box.x1) + 3, Math.max(-box.z0, box.z1) + 3) + side * 0.71);
  if (near.length === 0) return null;
  const over = (wx: number, wz: number) => near.some(({ id, box }) => { const p = toLocal(sites[id], wx, wz); return p.x > box.x0 - 3 && p.x < box.x1 + 3 && p.z > box.z0 - 3 && p.z < box.z1 + 3; });
  for (let z = 0; z <= side; z += 6) for (let x = 0; x <= side; x += 6) if (over(x0 + x, z0 + z)) return over;
  return null;
}
