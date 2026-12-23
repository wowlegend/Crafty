// sites.js — where each mission's place stands in a world, and how the land lies round it. Pure, and a function of the
// world's own noise, so the terrain worker, the far field and the main thread all find the same place for any seed, and
// a new world needs no hand-placed list. world/heightAt.js shapes the land with missionGrade; missions/stamp.js builds the
// place into the voxels; everything the player meets there reads missionSite.
//
// A site has its own frame: local (x, z) with +z facing the Hearth, turned by quarter turns so its stone stays on the
// grid. `y` is the height of the land laid flat round it, and `floor` the height its rooms' own h = 0 stands at.

import { isLandmarkChunk } from '../world/landmarks.js';
import { CHUNK_SIZE, chunkOf } from '../world/chunkLayout.js';

/** The land a mission lays flat, in its local frame, and the bowl sunk in it, if it has one. */
const BELL = Object.freeze({
  id: 'bell',
  /** Metres from the Hearth: far enough to be a walk, near enough to see from the pad. */
  rings: Object.freeze([150, 170, 190, 215, 245]),
  box: Object.freeze({ x0: -24, x1: 20, z0: -47, z1: 9 }),
  rise: 0, blend: 18, bare: -Infinity,
  /** The bowl over the buried stair: flat to `flat` metres, back at the land's height by `rim`. */
  bowl: Object.freeze({ depth: 3, flat: 6, rim: 14 }),
  /** Round these local points no tree stands: the well's mouth. */
  clear: Object.freeze([Object.freeze({ x: 0.5, z: -41.5, r: 6 })]),
  /** The rooms' floor lies this far under the land, and the sea's level must stay under it. */
  depth: 24,
  minY: 54, maxY: 66,
});
/** The Mirror Shrine stands on a mountain of its own, raised here: the first glide home is off its back. */
const MIRROR = Object.freeze({
  id: 'mirror',
  rings: Object.freeze([290, 330, 370, 410]),
  box: Object.freeze({ x0: -17, x1: 23, z0: -42, z1: 22 }),
  // The hill climbs `rise` over the land in `blend` metres: 33 degrees at its steepest over level ground, which feet still walk.
  rise: 36, blend: 82,
  clear: Object.freeze([]), bare: 5,
  depth: -1,
  minY: 40, maxY: 90,
});
export const MISSION_SITES = Object.freeze([BELL, MIRROR]);


const smooth01 = (t) => { const k = Math.min(1, Math.max(0, t)); return k * k * (3 - 2 * k); };

/** A point of the site's local frame in the world, and back. Quarter turns: 0 leaves +z as +z. */
export function toWorld(site, lx, lz) {
  switch (site.turn) {
    case 1: return { x: site.x + lz, z: site.z - lx };
    case 2: return { x: site.x - lx, z: site.z - lz };
    case 3: return { x: site.x - lz, z: site.z + lx };
    default: return { x: site.x + lx, z: site.z + lz };
  }
}
export function toLocal(site, wx, wz) {
  const dx = wx - site.x, dz = wz - site.z;
  switch (site.turn) {
    case 1: return { x: -dz, z: dx };
    case 2: return { x: -dx, z: -dz };
    case 3: return { x: dz, z: -dx };
    default: return { x: dx, z: dz };
  }
}
/** The turn about y (radians) that carries a model built in the local frame into the world. */
export const siteYaw = (site) => site.turn * (Math.PI / 2);

/** Metres from local (x, z) to the mission's flat land, 0 on it. */
function boxDistance(box, x, z) {
  return Math.hypot(Math.max(box.x0 - x, 0, x - box.x1), Math.max(box.z0 - z, 0, z - box.z1));
}

const SECTORS = 16;
/** Land lower than this is beach or sea: a site keeps clear of it. */
const DRY_Y = 34;

/** How far from its site any of a plan's land reaches, metres. */
const reachOf = (plan) => Math.max(Math.abs(plan.box.x0), plan.box.x1, Math.abs(plan.box.z0), plan.box.z1) + plan.blend;
/** Two missions' middles keep at least this between them. */
const APART_M = 190;

/** Whether a shrine or an arch (world/landmarks.js, one to a chunk, at its middle) may stand on the site's own land; on a
 *  mountain's slopes it may. */
function landmarkOn(plan, site) {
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

/**
 * Find the plan's place: of every ring and bearing, the one whose land is driest and levellest, nearest first. The first
 * bearing comes from the noise, so two worlds do not both bury their bell due north.
 */
function findSite(plan, noise2D, landAt, others) {
  const salt = MISSION_SITES.indexOf(plan) * 53.9;
  const first = Math.floor((noise2D(917.3 + salt, 411.7) * 0.5 + 0.5) * SECTORS);
  let best = null;
  for (let ring = 0; ring < plan.rings.length; ring++) {
    const r = plan.rings[ring];
    for (let k = 0; k < SECTORS; k++) {
      const a = ((first + k) % SECTORS) * (2 * Math.PI / SECTORS);
      const x = Math.round(Math.cos(a) * r), z = Math.round(Math.sin(a) * r);
      // +z faces home: of the four quarter turns, the one nearest the way back to the origin.
      const turn = ((Math.round(Math.atan2(-x, -z) / (Math.PI / 2)) % 4) + 4) % 4;
      const site = { x, z, turn };
      let sum = 0, n = 0, lo = Infinity, hi = -Infinity;
      const { box, blend } = plan;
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
      const y = Math.min(plan.maxY, Math.max(plan.minY, Math.round(mean)));
      // Metres of earth moved at the worst corner, and a fine for wet ground no nearby dry place should lose to.
      const crowded = others.some((o) => Math.hypot(o.x - x, o.z - z) < APART_M);
      const cost = Math.max(hi - y, y - lo) + (crowded ? 400 : 0) + (lo < DRY_Y ? 200 + (DRY_Y - lo) : 0) + (landmarkOn(plan, site) ? 100 : 0) + ring * 1.5 + k * 0.05;
      if (!best || cost < best.cost) best = { id: plan.id, x, z, turn, y: y + plan.rise, floor: y + plan.rise - plan.depth, dry: lo >= DRY_Y, cost };
    }
  }
  return Object.freeze(best);
}

// Keyed by the noise function itself: each side of the game builds one per seed (world/worldNoise.js), so a re-seed
// finds its own sites and an old world's go with its noise.
const byNoise = new WeakMap();

/** The world's mission sites, by id. `landAt(x, z)` is the land's height before any mission shapes it. */
export function missionSites(noise2D, landAt) {
  let sites = byNoise.get(noise2D);
  if (!sites) {
    sites = {};
    // Set before the search: landAt never asks for a site, and if it ever did this would answer none, not recurse.
    byNoise.set(noise2D, sites);
    for (const plan of MISSION_SITES) sites[plan.id] = findSite(plan, noise2D, landAt, Object.values(sites));
  }
  return sites;
}

const REACHES = Object.fromEntries(MISSION_SITES.map((p) => [p.id, reachOf(p)]));
const planOf = (id) => MISSION_SITES.find((p) => p.id === id);
/** How far from the origin any site's land reaches: past it no column asks. */
const REACH = Math.max(...MISSION_SITES.map((p) => p.rings[p.rings.length - 1] + reachOf(p) * 1.5));
const NEAR = Math.min(...MISSION_SITES.map((p) => p.rings[0] - reachOf(p) * 1.5));

/**
 * The land's height at a column with the missions' ground laid in: `land` anywhere else. On a site's flat the land keeps a
 * seventh of its own shape, so it reads as ground and not a table.
 */
export function missionGrade(noise2D, land, wx, wz, landAt) {
  const far = Math.max(Math.abs(wx), Math.abs(wz));
  if (far > REACH || wx * wx + wz * wz < NEAR * NEAR) return land;
  const sites = missionSites(noise2D, landAt);
  for (const plan of MISSION_SITES) {
    const site = sites[plan.id];
    if (!site || Math.abs(wx - site.x) > REACHES[plan.id] || Math.abs(wz - site.z) > REACHES[plan.id]) continue;
    const p = toLocal(site, wx + 0.5, wz + 0.5);
    const d = boxDistance(plan.box, p.x, p.z);
    if (d >= plan.blend) continue;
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
    return y;
  }
  return land;
}

/** The local point of the mission whose site a column lies on, as { plan, p }, or null. */
function siteAt(noise2D, wx, wz, landAt) {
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

/** Whether a column lies in a mission's bowl: sand there. */
export function inMissionBowl(noise2D, wx, wz, landAt) {
  const on = siteAt(noise2D, wx, wz, landAt);
  return !!on?.plan.bowl && Math.hypot(on.p.x, on.p.z) < on.plan.bowl.rim;
}

/** Whether a mission keeps a column clear of trees: its bowl and what it leads out by. */
export function missionTreeless(noise2D, wx, wz, landAt) {
  const on = siteAt(noise2D, wx, wz, landAt);
  if (!on) return false;
  if (on.plan.bowl && Math.hypot(on.p.x, on.p.z) < on.plan.bowl.rim + 4) return true;
  if (boxDistance(on.plan.box, on.p.x, on.p.z) < on.plan.bare) return true;
  return on.plan.clear.some((c) => Math.hypot(on.p.x - c.x, on.p.z - c.z) < c.r);
}
export { planOf as missionPlan };
