// sites.js — where each mission's place stands in a world, and how the land lies round it. Pure, and a function of the
// world's own noise, so the terrain worker, the far field and the main thread all find the same place for any seed, and
// a new world needs no hand-placed list. world/heightAt.js shapes the land with missionGrade; missions/stamp.ts builds the
// place into the voxels; everything the player meets there reads missionSite.
//
// A site has its own frame: local (x, z) with +z facing the Hearth, turned by quarter turns so its stone stays on the
// grid. `y` is the height of the land laid flat round it, and `floor` the height its rooms' own h = 0 stands at.

import { isLandmarkChunk } from '../world/landmarks.ts';
import { SEA_LEVEL } from '../world/oceanProfile.ts';
import { BELL_SITE } from './bell/site.ts';
import { MIRROR_SITE } from './mirror/site.ts';
import { TOWER_SITE } from './tower/site.ts';
import { CHUNK_SIZE, chunkOf } from '../world/chunkLayout.ts';
import type { BuiltSite, SitePlan } from './types.ts';
import type { Flat } from '../types/place.ts';
import type { LandAt, Noise } from '../world/worldNoise.ts';

/** Where a site's frame stands and how it is turned. */
export type Frame = Pick<BuiltSite, 'x' | 'z' | 'turn'>;
/** Something a site keeps clear of; `apart` when not the usual distance. */
type Neighbour = Flat & { apart?: number };

/** Every mission built into the land (types.ts SitePlan says what each field is). Append a new one: a world places them in
 *  this order, each clear of the ones before, so an earlier one never moves. */
export const MISSION_SITES: readonly SitePlan[] = [BELL_SITE, MIRROR_SITE, TOWER_SITE];
/** The pirate sea (sea/seaSite.js) was placed after this many of them and keeps clear of those alone; every later one keeps
 *  clear of it. So a mission added here moves neither, in any world already begun. */
export const BEFORE_THE_SEA = 3;
let seaOf: ((noise2D: Noise, landAt: LandAt) => Neighbour) | null = null;
/** world/heightAt.js says where the sea lies: { x, z, apart }, `apart` how far from its middle a later site stands. */
export const keepOffSea = (find: NonNullable<typeof seaOf>) => { seaOf = find; };

/** The name a save records once the chests a mission's land buried have given their things back (missions.js clearGround); a
 *  new world has them all from the start. */
export const missionChests = (id: string) => `chests.missions.${id}`;
export const MISSION_CHESTS = Object.freeze(MISSION_SITES.map((p) => missionChests(p.id)));

/** How far a great stone's level round of bare earth reaches from its middle, and where the land is its own again. */
export const SEAL_M = 5, SEAL_EASE_M = 9;
/** How far from it no tree stands, so it is seen from the way to it. */
export const SEAL_CLEAR_M = 14;

const smooth01 = (t: number) => { const k = Math.min(1, Math.max(0, t)); return k * k * (3 - 2 * k); };

/** A point of the site's local frame in the world, and back. Quarter turns: 0 leaves +z as +z. */
export function toWorld(site: Frame, lx: number, lz: number): Flat {
  switch (site.turn) {
    case 1: return { x: site.x + lz, z: site.z - lx };
    case 2: return { x: site.x - lx, z: site.z - lz };
    case 3: return { x: site.x - lz, z: site.z + lx };
    default: return { x: site.x + lx, z: site.z + lz };
  }
}
export function toLocal(site: Frame, wx: number, wz: number): Flat {
  const dx = wx - site.x, dz = wz - site.z;
  switch (site.turn) {
    case 1: return { x: -dz, z: dx };
    case 2: return { x: -dx, z: -dz };
    case 3: return { x: dz, z: -dx };
    default: return { x: dx, z: dz };
  }
}
/** The turn about y (radians) that carries a model built in the local frame into the world. */
export const siteYaw = (site: Pick<Frame, 'turn'>) => site.turn * (Math.PI / 2);

/** Metres from local (x, z) to the mission's flat land, 0 on it. */
function boxDistance(box: SitePlan['box'], x: number, z: number) {
  return Math.hypot(Math.max(box.x0 - x, 0, x - box.x1), Math.max(box.z0 - z, 0, z - box.z1));
}

const SECTORS = 16;
/** Land lower than this is beach or sea: a site keeps clear of it. */
const DRY_Y = 34;

/** Open water an island keeps between its own shore and any other, metres. */
const OFFSHORE_M = 8;

/** How far from its site any of a plan's land reaches, metres. */
const reachOf = (plan: SitePlan) => Math.max(Math.abs(plan.box.x0), plan.box.x1, Math.abs(plan.box.z0), plan.box.z1) + plan.blend;
/** Two missions' middles keep at least this between them. */
const APART_M = 190;

/** Whether a shrine or an arch (world/landmarks.js, one to a chunk, at its middle) may stand on the site's own land; on a
 *  mountain's slopes it may. */
function landmarkOn(plan: SitePlan, site: Frame) {
  const c = toWorld(site, (plan.box.x0 + plan.box.x1) / 2, (plan.box.z0 + plan.box.z1) / 2);
  const pcx = chunkOf(c.x), pcz = chunkOf(c.z);
  for (let cz = pcz - 4; cz <= pcz + 4; cz++) {
    for (let cx = pcx - 4; cx <= pcx + 4; cx++) {
      if (!isLandmarkChunk(cx, cz)) continue;
      const p = toLocal(site, (cx + 0.5) * CHUNK_SIZE, (cz + 0.5) * CHUNK_SIZE);
      if (boxDistance(plan.box, p.x, p.z) < (plan.rise ? 8 : plan.blend + 6)) return true;
    }
  }
  return false;
}

/** A place found: on dry land or not, out in deep water or not, and what it cost against the others. */
export interface FoundSite extends BuiltSite { id: string; dry: boolean; afloat: boolean; cost: number }

/**
 * Find the plan's place: of every ring and bearing, the one whose land is driest and levellest, nearest first. The first
 * bearing comes from the noise, so two worlds do not both bury their bell due north.
 */
export function findSite(plan: SitePlan, noise2D: Noise, landAt: LandAt, others: readonly Neighbour[]) {
  const salt = plan.salt * 53.9;
  // Open sea is rarer than level ground, so an island looks along more bearings.
  const sectors = plan.sea ? SECTORS * 3 : SECTORS;
  const first = Math.floor((noise2D(917.3 + salt, 411.7) * 0.5 + 0.5) * sectors);
  let best: FoundSite | null = null;
  for (let ring = 0; ring < plan.rings.length; ring++) {
    const r = plan.rings[ring];
    for (let k = 0; k < sectors; k++) {
      const a = ((first + k) % sectors) * (2 * Math.PI / sectors);
      const x = Math.round(Math.cos(a) * r), z = Math.round(Math.sin(a) * r);
      // +z faces home: of the four quarter turns, the one nearest the way back to the origin.
      const turn = ((Math.round(Math.atan2(-x, -z) / (Math.PI / 2)) % 4) + 4) % 4;
      const site = { x, z, turn };
      let sum = 0, n = 0, lo = Infinity, hi = -Infinity;
      // An island looks wider, so it has open water all round.
      const { box } = plan, blend = plan.blend + (plan.sea ? OFFSHORE_M : 0);
      for (let i = 0; i <= 4; i++) {
        for (let j = 0; j <= 4; j++) {
          const lx = box.x0 - blend + (box.x1 - box.x0 + 2 * blend) * (i / 4);
          const lz = box.z0 - blend + (box.z1 - box.z0 + 2 * blend) * (j / 4);
          const p = toWorld(site, lx, lz);
          const h = landAt(p.x, p.z);
          sum += h; n++;
          if (h < lo) lo = h;
          if (h > hi) hi = h;
        }
      }
      const mean = sum / n;
      const y = plan.sea ? SEA_LEVEL : Math.min(plan.maxY ?? Infinity, Math.max(plan.minY ?? -Infinity, Math.round(mean)));
      // Metres of earth moved at the worst corner, and a fine for wet ground no nearby dry place should lose to.
      const crowded = others.some((o) => Math.hypot(o.x - x, o.z - z) < (o.apart ?? APART_M));
      const ground = plan.sea ? (hi > SEA_LEVEL - 9 ? 200 + hi - SEA_LEVEL : 0) : Math.max(hi - y, y - lo) + (lo < DRY_Y ? 200 + (DRY_Y - lo) : 0);
      const cost = ground + (crowded ? 400 : 0) + (landmarkOn(plan, site) ? 100 : 0) + ring * 1.5 + k * 0.05;
      if (!best || cost < best.cost) best = { id: plan.id, x, z, turn, y: y + plan.rise, floor: y + plan.rise - plan.depth, dry: lo >= DRY_Y, afloat: hi < SEA_LEVEL, cost };
    }
  }
  if (!best) throw new RangeError(`missions: ${plan.id} has no ring to stand on`);
  return Object.freeze(best);
}

// Keyed by the noise function itself: each side of the game builds one per seed (world/worldNoise.js), so a re-seed
// finds its own sites and an old world's go with its noise.
const byNoise = new WeakMap<Noise, Record<string, FoundSite>>();

/** The world's mission sites, by id. `landAt(x, z)` is the land's height before any mission shapes it. */
export function missionSites(noise2D: Noise, landAt: LandAt) {
  let sites = byNoise.get(noise2D);
  if (!sites) {
    const found: Record<string, FoundSite> = sites = {};
    // Set before the search: landAt never asks for a site, and if it ever did this would answer none, not recurse.
    byNoise.set(noise2D, found);
    MISSION_SITES.forEach((plan, i) => {
      const others: Neighbour[] = Object.values(found);
      if (i >= BEFORE_THE_SEA && seaOf) others.push(seaOf(noise2D, landAt));
      found[plan.id] = findSite(plan, noise2D, landAt, others);
    });
  }
  return sites;
}

const REACHES = Object.fromEntries(MISSION_SITES.map((p) => [p.id, reachOf(p)]));
const planOf = (id: string) => MISSION_SITES.find((p) => p.id === id);
/** How far from the origin any site's land reaches: past it no column asks. */
const REACH = Math.max(...MISSION_SITES.map((p) => p.rings[p.rings.length - 1] + reachOf(p) * 1.5));
const NEAR = Math.min(...MISSION_SITES.map((p) => p.rings[0] - reachOf(p) * 1.5));

/** The height `plan` standing at `site` gives a column whose own is `land`, or null past its reach. On a site's flat the
 *  land keeps a seventh of its own shape, so it reads as ground and not a table. */
export function shape(plan: SitePlan, site: Frame & { y: number }, land: number, wx: number, wz: number) {
  const p = toLocal(site, wx + 0.5, wz + 0.5);
  const d = boxDistance(plan.box, p.x, p.z);
  if (d >= plan.blend) return null;
  const flat = site.y + 0.5 + (plan.rise ? 0 : Math.min(1, Math.max(-1, (land - site.y) / 7)) * 0.9);
  let y = flat + (land - flat) * smooth01(d / plan.blend);
  const b = plan.bowl;
  if (b) {
    const r = Math.hypot(p.x, p.z);
    if (r < b.rim) {
      // The bowl's floor is exact, so the stair's top step under it is too.
      const k = smooth01((r - b.flat) / (b.rim - b.flat));
      y = (site.y - b.depth + 0.5) * (1 - k) + y * k;
    }
  }
  if (plan.seal) {
    // Level under a stone's steps, and eased into the ground round them.
    const r = Math.hypot(p.x - plan.seal.x, p.z - plan.seal.z);
    if (r < SEAL_EASE_M) y += (site.y + 0.5 - y) * (1 - smooth01((r - SEAL_M) / (SEAL_EASE_M - SEAL_M)));
  }
  return y;
}

/** `land` at a column with the missions' ground laid in: of the sites on land, or with `sea` of the islands. */
function graded(noise2D: Noise, land: number, wx: number, wz: number, landAt: LandAt, sea: boolean) {
  const far = Math.max(Math.abs(wx), Math.abs(wz));
  if (far > REACH || wx * wx + wz * wz < NEAR * NEAR) return land;
  const sites = missionSites(noise2D, landAt);
  for (const plan of MISSION_SITES) {
    const site = sites[plan.id];
    if (!site || !!plan.sea !== sea || Math.abs(wx - site.x) > REACHES[plan.id] || Math.abs(wz - site.z) > REACHES[plan.id]) continue;
    const y = shape(plan, site, land, wx, wz);
    if (y !== null) return y;
  }
  return land;
}
/** A dry column's height with the missions' ground laid in. */
export const missionGrade = (noise2D: Noise, land: number, wx: number, wz: number, landAt: LandAt) => graded(noise2D, land, wx, wz, landAt, false);
const ISLANDS = MISSION_SITES.some((p) => p.sea);
/** A sea column's bed with the missions' islands raised from it. */
export const missionIsle = (noise2D: Noise, bed: number, wx: number, wz: number, landAt: LandAt) => (ISLANDS ? graded(noise2D, bed, wx, wz, landAt, true) : bed);

/** The local point of the mission whose site a column lies on, as { plan, p }, or null. */
function siteAt(noise2D: Noise, wx: number, wz: number, landAt: LandAt) {
  const far = Math.max(Math.abs(wx), Math.abs(wz));
  if (far > REACH || wx * wx + wz * wz < NEAR * NEAR) return null;
  const sites = missionSites(noise2D, landAt);
  for (const plan of MISSION_SITES) {
    const site = sites[plan.id];
    if (!site || Math.abs(wx - site.x) > REACHES[plan.id] || Math.abs(wz - site.z) > REACHES[plan.id]) continue;
    return { plan, p: toLocal(site, wx + 0.5, wz + 0.5) };
  }
  return null;
}

/** How firmly a mission's own ground holds a column against anything else that would shape it: 1 on its flat, 0 past its reach. */
export function missionHold(noise2D: Noise, wx: number, wz: number, landAt: LandAt): number {
  const on = siteAt(noise2D, wx, wz, landAt);
  if (!on || on.plan.sea) return 0;
  return 1 - smooth01(boxDistance(on.plan.box, on.p.x, on.p.z) / on.plan.blend);
}

/** Whether a column lies in a mission's bowl: sand there. */
export function inMissionBowl(noise2D: Noise, wx: number, wz: number, landAt: LandAt) {
  const on = siteAt(noise2D, wx, wz, landAt);
  return !!on?.plan.bowl && Math.hypot(on.p.x, on.p.z) < on.plan.bowl.rim;
}

/** Metres from a column to the middle of the great stone of the mission it lies on, or Infinity. */
export function sealDistance(noise2D: Noise, wx: number, wz: number, landAt: LandAt) {
  const on = siteAt(noise2D, wx, wz, landAt), at = on?.plan.seal;
  return at ? Math.hypot(on.p.x - at.x, on.p.z - at.z) : Infinity;
}
/** Whether a column lies under one: bare earth there. */
export const underSeal = (noise2D: Noise, wx: number, wz: number, landAt: LandAt) => sealDistance(noise2D, wx, wz, landAt) < SEAL_M;

/** Whether a mission keeps a column clear of trees: its bowl and what it leads out by. */
export function missionTreeless(noise2D: Noise, wx: number, wz: number, landAt: LandAt) {
  const on = siteAt(noise2D, wx, wz, landAt);
  if (!on) return false;
  if (on.plan.bowl && Math.hypot(on.p.x, on.p.z) < on.plan.bowl.rim + 4) return true;
  if (boxDistance(on.plan.box, on.p.x, on.p.z) < on.plan.bare) return true;
  if (on.plan.seal && Math.hypot(on.p.x - on.plan.seal.x, on.p.z - on.plan.seal.z) < SEAL_CLEAR_M) return true;
  return on.plan.clear.some((c) => Math.hypot(on.p.x - c.x, on.p.z - c.z) < c.r);
}
export { planOf as missionPlan };
