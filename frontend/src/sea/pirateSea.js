// pirateSea.js — THE PIRATE SEA: a kilometre of open water with islands in it, and a cove on its home shore, that every
// world has. Pure, and a function of the world's own noise (as missions/sites.js is): the terrain worker, the far field and
// the main thread each ask pirateSea(noise, landAt) and are told the same sea.
//
// world/heightAt.js asks two things of it, a column at a time: seaAt (is this column the sea's, and how) and then either
// seaColumn (the open water and the islands, where nothing of the world's own land shows) or coastColumn (the shore, where
// the world's land is brought down to meet it). Both answer a computeHeight record, so whatever reads a column reads the
// sea with no word of its own. A column far from the sea costs a few compares and allocates nothing.
//
// THE FRAME is missions/sites.js's: local (x, z) with +z toward the Hearth, turned by quarter turns.
import { siteYaw, toLocal, toWorld } from '../missions/sites.js';
import { SEA_LEVEL, oceanGroundY, OCEAN_CONTINENT_THRESHOLD } from '../world/oceanProfile.js';
import { BLOCK_ID } from '../world/blockIds.js';
import { findSea, HOME_KEEP, SEA_FAR, SEA_R, SHORE_EDGE, SHORE_WANDER } from './seaSite.js';
import {
  BERTH, DOCK, ISLANDS, OLD_MAN, REEF_GAPS, SLEEPER_SHELF, TAVERN,
  armRock, coveArms, coveBeach, coveHold, coveSand, coveShore, dredged, ease, islandAt, mix, seabedOff, smax, smin,
} from './seaLand.js';

const { sand: SAND, stone: STONE, dirt: PATH } = BLOCK_ID;
/** What a foot stands on is the smooth surface, half a cell over a column's ground height (world/smoothMesher.js). */
const FOOT = 0.5;
/** A height over the still water, as the ground height of a column, and back. */
const groundOf = (up) => SEA_LEVEL + up - FOOT;

/** How far from the sea's middle its hand is felt: the shore at its furthest, and the land it lowers behind it. */
const RIM = SEA_R + SHORE_WANDER + SHORE_EDGE + 60;
/** No sea is ever wider than this from the origin: past it no column asks. */
const OUTERMOST = SEA_FAR + RIM + 1;
/** The land behind the shore is a place of its own again by this far inland, metres. */
const INLAND = SHORE_EDGE + 60;
/** Inside the open sea by this much, no shore shows and the column is water or island: nothing of the land is asked. */
const OFFING = -46;

// The islands' air is warm and wet, so their ground is lush in every world, whatever region the sea lies in.
const WARM = 0.86;
const WET = 0.74;
const NO_RIVER = Object.freeze({ dist: Infinity, halfWidth: 0, strength: 0, reach: Infinity });
/** What the sea's columns give as their continent: deep water, and ground whose height is already the finished one. */
const OPEN = -0.6;
const FINISHED = OCEAN_CONTINENT_THRESHOLD + 0.001;

// ---- The record ------------------------------------------------------------------------------------------------------------

const at = (sea, lx, lz) => { const p = toWorld(sea, lx, lz); return { x: p.x, z: p.z }; };

/** The ground's height at a point of the sea's frame on an island or the cove's own beach, world y. */
function builtGround(lx, lz) {
  const isle = islandAt(lx, lz);
  if (isle) return SEA_LEVEL + isle.up;
  return SEA_LEVEL + coveBeach(lx, lz, coveShore(lx, lz));
}
const spot = (sea, lx, lz) => { const p = toWorld(sea, lx, lz); return Object.freeze({ x: p.x, y: builtGround(lx, lz), z: p.z }); };

/** Where the walk ends in the sea's frame: on the cove's beach. */
const WALK_END = 460;
/** A ship's middle stands this far from the sand her bow is on. */
const BOW_TO_MIDDLE = 11;

function recordOf(found) {
  const sea = { x: found.x, z: found.z, turn: found.turn };
  const yaw = siteYaw(sea);
  const islands = ISLANDS.map((it) => {
    const spots = {};
    for (const [name, [u, v]] of Object.entries(it.spots)) spots[name] = spot(sea, it.x + u, it.z + v);
    if (it.id === 'reef') REEF_GAPS.forEach(([u, v], i) => { spots[`gap${i + 1}`] = Object.freeze({ ...at(sea, it.x + u * 52, it.z + v * 52), y: SEA_LEVEL }); });
    const { u, v } = it.land;
    return Object.freeze({
      id: it.id, ...at(sea, it.x, it.z), r: it.r,
      top: SEA_LEVEL + it.top,
      land: Object.freeze({ ...at(sea, it.x + u, it.z + v + BOW_TO_MIDDLE), yaw, shore: spot(sea, it.x + u, it.z + v - 2) }),
      spots: Object.freeze(spots),
      ...(it.id === 'sleeper' ? { flat: 8, shelf: SLEEPER_SHELF } : null),
    });
  });
  const dock = Object.freeze({ ...DOCK, yaw, from: Object.freeze(at(sea, DOCK.x, DOCK.z0)), to: Object.freeze(at(sea, DOCK.x, DOCK.z1)) });
  const cove = Object.freeze({
    ...at(sea, 0, 446), y: builtGround(0, 446), yaw, dock,
    berth: Object.freeze({ ...at(sea, BERTH.x, BERTH.z), yaw }),
    tavern: Object.freeze({ ...spot(sea, TAVERN.x, TAVERN.z), half: TAVERN.half, yaw }),
    oldMan: spot(sea, OLD_MAN.x, OLD_MAN.z),
  });
  return Object.freeze({ ...sea, yaw, hearth: Object.freeze(toLocal(sea, 0, 0)), r: SEA_R, edge: SHORE_EDGE, share: found.share, wet: found.wet, cove, islands: Object.freeze(islands) });
}

// Keyed by the noise itself, as the mission sites are. The last one asked for is kept beside the map: one world is read
// millions of times before another.
const byNoise = new WeakMap();
let lastNoise = null;
let lastSea = null;

/**
 * The world's pirate sea: { x, z, turn, yaw, hearth, r, edge, cove, islands, share, wet }. `landAt` is the world's land before any
 * mission or sea shapes it (world/heightAt.js landBeforeMissions).
 */
export function pirateSea(noise2D, landAt) {
  if (noise2D === lastNoise) return lastSea;
  let sea = byNoise.get(noise2D);
  if (!sea) {
    sea = recordOf(findSea(noise2D, landAt));
    byNoise.set(noise2D, sea);
  }
  lastNoise = noise2D;
  lastSea = sea;
  return sea;
}

/** A point of the sea's frame in the world, and back (the mission sites' own frame). */
export const seaToWorld = toWorld;
export const worldToSea = toLocal;

/** Half the width of the land that carries the walk to the cove, metres. */
const NECK = 30;
/** Metres from (lx, lz) to the straight walk between the Hearth and the cove's back. */
function offTheWalk(hearth, lx, lz) {
  const dx = hearth.x, dz = hearth.z - WALK_END, t = Math.min(1, Math.max(0, (lx * dx + (lz - WALK_END) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(lx - dx * t, lz - WALK_END - dz * t);
}

// ---- A column of it --------------------------------------------------------------------------------------------------------

// The column being asked about, in the sea's frame; one object, rewritten, so asking costs no garbage. `shore`: metres
// inland of the sea's edge, negative on the water. `open`: none of the world's own land shows here.
const col = { lx: 0, lz: 0, shore: 0, open: false };

/**
 * What the sea makes of a column, or null where it makes nothing (everywhere but its own kilometre). The answer is one
 * shared object: pass it on to seaColumn or coastColumn before the next ask.
 */
export function seaAt(noise2D, wx, wz, landAt) {
  const d2 = wx * wx + wz * wz;
  if (d2 < HOME_KEEP * HOME_KEEP || d2 > OUTERMOST * OUTERMOST) return null;
  const sea = noise2D === lastNoise ? lastSea : pirateSea(noise2D, landAt);
  const dx = wx + 0.5 - sea.x, dz = wz + 0.5 - sea.z;
  if (dx > RIM || dx < -RIM || dz > RIM || dz < -RIM) return null;
  const r = Math.sqrt(dx * dx + dz * dz);
  if (r > RIM) return null;
  switch (sea.turn) {
    case 1: col.lx = -dz; col.lz = dx; break;
    case 2: col.lx = -dx; col.lz = -dz; break;
    case 3: col.lx = dz; col.lz = -dx; break;
    default: col.lx = dx; col.lz = dz;
  }
  // The cove's tongue of land and its arms stand inside the water's round.
  const nearCove = col.lz > 320 && col.lx < 170 && col.lx > -170;
  if (r < SEA_R + OFFING && !nearCove) { col.shore = OFFING * 2; col.open = true; return col; }
  // Bays and heads: the shore wanders by SHORE_WANDER in all, outward only.
  const fine = 4 * noise2D(wx / 23 + 12.7, wz / 23 + 5.1);
  let shore = r - (SEA_R + SHORE_WANDER / 2
    + 43 * noise2D(wx / 250 + 91.3, wz / 250 - 17.9) + 15 * noise2D(wx / 78 - 44.1, wz / 78 + 63.7) + fine);
  // The home valley keeps its ground: the sea never comes nearer the Hearth than a shore's width past it.
  shore = Math.max(shore, HOME_KEEP + SHORE_EDGE + 6 + fine - Math.sqrt(d2));
  if (shore > INLAND) return null;
  if (nearCove) shore = smax(shore, coveShore(col.lx, col.lz), 14);
  // The walk from the Hearth comes in dry: where it would cross an inlet, a neck of land carries it.
  if (col.lz > 380) shore = smax(shore, NECK + 2 * fine - offTheWalk(sea.hearth, col.lx, col.lz), 14);
  col.shore = shore;
  col.open = shore < OFFING && !nearCove;
  return col;
}

/** The continent a coast column has: a land's edge, so the ranges and the rivers behind the shore ease down to it. */
export const coastContinent = (c, own) => Math.min(own, FINISHED + 0.004 * Math.max(0, c.shore) + (c.shore > SHORE_EDGE ? 1.4 * ease((c.shore - SHORE_EDGE) / (INLAND - SHORE_EDGE)) : 0));

/** How far (0..1) the sea's own warm air has a column: all of the open water, and the land about the cove. */
function warmth(c) {
  const offshore = ease((-12 - c.shore) / 34);
  const byCove = 1 - ease((Math.hypot(c.lx, c.lz - 450) - 85) / 120);
  return Math.max(offshore, byCove);
}

/** The computeHeight record of a column of open water or an island. `n` is its height noise. */
export function seaColumn(c, n) {
  const isle = islandAt(c.lx, c.lz);
  const bed = oceanGroundY(0, n, OPEN);
  const ground = isle ? groundOf(isle.up) : bed;
  if (ground <= bed) return { continent: OPEN, moisture: WET, temperature: WARM, n, baseHeight: 40 + n * 18, river: NO_RIVER, block: 0 };
  return { continent: FINISHED, moisture: WET, temperature: WARM, n, baseHeight: ground, river: NO_RIVER, block: isle.paint };
}

/** How high the ground may stand `s` metres inland of the shore, over the water: a beach, or where `bluff` is 1 a cliff. */
function shoreRise(s, bluff) {
  const back = Math.max(0, s - 15) / 38;
  const beach = 0.15 * s + back * back * 13;
  const cliff = 1.7 * s;
  return beach + (cliff - beach) * bluff + (s > SHORE_EDGE ? (s - SHORE_EDGE) * 2 : 0);
}

/**
 * The computeHeight record of a column on the sea's shore. `own` is the world's own record for it, its river cut and its
 * ocean ramp still to come; the land is brought down to the shore, never raised, so a sea already there stays as it was,
 * and only the cove stands on ground of its own.
 */
export function coastColumn(c, noise2D, wx, wz, own) {
  const { lx, lz, shore } = c;
  const natural = own.continent < OCEAN_CONTINENT_THRESHOLD ? oceanGroundY(own.baseHeight, own.n, own.continent) : own.baseHeight;
  const bluff = ease(noise2D(wx / 150 - 71.7, wz / 150 + 38.3) * 1.6 - 0.1);
  let ground = smin(natural, groundOf(shore < 0 ? seabedOff(-shore) : shoreRise(shore, bluff)), 3);
  let block = 0;
  if (bluff > 0.45 && shore > 1.5 && natural > ground + 1.5) block = STONE;
  const warm = warmth(c);
  let river = own.river;
  if (lz > 260 && lx < 170 && lx > -170) {
    const hold = coveHold(lx, lz);
    if (hold > 0) {
      const q = coveShore(lx, lz);
      ground = mix(ground, groundOf(coveBeach(lx, lz, q)), hold);
      if (hold > 0.5) river = NO_RIVER;
      block = q > 0 && coveSand(lx, lz, hold) ? SAND : 0;
    }
    const arms = coveArms(lx, lz);
    if (groundOf(arms) > ground - 2.5) block = armRock(lx, lz, arms) ? STONE : 0;
    if (arms > -40) ground = smax(ground, groundOf(arms), 4);
    ground = Math.min(ground, groundOf(dredged(lx, lz)));
  }
  const bed = oceanGroundY(0, own.n, OPEN);
  return {
    continent: FINISHED, n: own.n, river, block, baseHeight: Math.max(ground, bed),
    moisture: mix(own.moisture, WET, warm), temperature: mix(own.temperature, WARM, warm),
  };
}

// ---- What keeps off it ---------------------------------------------------------------------------------------------------

/** Ground this far inland of the shore has no cave in it, metres: one would open in a cliff's foot, under the water. */
const SOUND = 35;
/** A shrine or an arch keeps this far back from the water, metres. */
const SHRINE_BACK = 10;

/** Whether a column (seaAt's answer) is the sea's own `inland` metres in from its shore: water, islands, beach, and all the cove. */
const holds = (c, inland) => c !== null && (c.shore < inland || (c.lx < 75 && c.lx > -75 && c.lz < 522));

/** Whether a column's ground is the sea's to keep whole: no cave is dug and no room is buried under it. */
export const seaKeepsWhole = (noise2D, wx, wz, landAt) => holds(seaAt(noise2D, wx, wz, landAt), SOUND);

/** Whether the sea keeps a place clear of what the world sets down by itself: a shrine, an arch. */
export const seaKeepsClear = (noise2D, wx, wz, landAt) => holds(seaAt(noise2D, wx, wz, landAt), SHRINE_BACK);

/** Whether a column is the open sea's, water or island: out where none of the world's own land shows. */
export function onOpenSea(noise2D, wx, wz, landAt) {
  const c = seaAt(noise2D, wx, wz, landAt);
  return c !== null && c.open;
}

/** Whether the sea keeps a column clear of the trees the world grows: its beaches, its paths, the cove, and all but the
 *  islands' groves. */
export function seaTreeless(noise2D, wx, wz, landAt) {
  const c = seaAt(noise2D, wx, wz, landAt);
  if (!holds(c, SOUND)) return false;
  if (c.open) return !islandAt(c.lx, c.lz)?.grove;
  return c.lz > 260 && Math.abs(c.lx) < 110 && (coveHold(c.lx, c.lz) > 0.15 || coveArms(c.lx, c.lz) > 0);
}

// ---- What grows ------------------------------------------------------------------------------------------------------------

/** Each place's palms: metres between two of them (before each is shaken off its grid), the share of those places that
 *  has one, and the most there may be. */
const PALMS = Object.freeze({
  wreck: [5.4, 0.5, 38], skull: [5.4, 0.55, 13], reef: [5.4, 0.35, 11], sleeper: [5.4, 0.32, 22], cove: [5.4, 0.62, 26],
  secret1: [3.6, 0.5, 5], secret2: [3.6, 0.4, 2], secret3: [3.6, 0.4, 4], secret4: [3.2, 0.8, 5], secret5: [3.4, 0.7, 5],
});
/** A steady 0..1 for a place: the palms are the same on every machine. */
const toss = (i, j, salt) => {
  let h = (Math.imul(i | 0, 0x27d4eb2d) ^ Math.imul(j | 0, 0x165667b1) ^ Math.imul(salt, 0x9e3779b9)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/** The points about a palm's foot that must lie nearly level with it, metres. */
const AROUND = [[1.8, 0], [-1.8, 0], [0, 1.8], [0, -1.8]];

/** Every palm in the sea's own frame, found once: the islands are the same in every world. */
let palms = null;
function growPalms() {
  const out = [];
  const grow = (key, x0, x1, z0, z1, groundAt, clear, salt) => {
    const [step, share, most] = PALMS[key];
    const found = [];
    for (let i = Math.ceil(x0 / step); i * step <= x1; i++) for (let j = Math.ceil(z0 / step); j * step <= z1; j++) {
      const luck = toss(i, j, salt);
      if (luck > share) continue;
      const x = (i + (toss(i, j, salt + 1) - 0.5) * 0.8) * step, z = (j + (toss(i, j, salt + 2) - 0.5) * 0.8) * step;
      const up = groundAt(x, z);
      if (!(up >= 0.8 && up <= 7) || clear(x, z)) continue;
      if (!(Math.max(...AROUND.map(([dx, dz]) => Math.abs(groundAt(x + dx, z + dz) - up))) < 1.05)) continue; // a slope, or a rock's foot
      found.push({ luck, x, z, up, scale: 0.8 + 0.45 * toss(i, j, salt + 3), yaw: toss(i, j, salt + 4) * Math.PI * 2 });
    }
    out.push(...found.sort((a, b) => a.luck - b.luck).slice(0, most));
  };
  ISLANDS.forEach((it, k) => {
    const spots = Object.values(it.spots);
    const near = (x, z) => spots.some(([u, v]) => Math.hypot(x - it.x - u, z - it.z - v) < 5)
      || (Math.abs(x - it.x - it.land.u) < 5 && z - it.z > it.land.v - 14); // the way in from the bow
    grow(it.id, it.x - it.r - 14, it.x + it.r + 14, it.z - it.r - 14, it.z + it.r + 14, (x, z) => {
      const isle = islandAt(x, z);
      return isle && isle.paint !== STONE && isle.paint !== PATH ? isle.up : NaN;
    }, near, 11 + k * 7);
  });
  // The cove's beach is kept open: palms stand along its back and its sides, off the tavern and the dock's walk.
  grow('cove', -40, 40, 426, 477, (x, z) => coveBeach(x, z, coveShore(x, z)), (x, z) => (Math.abs(x) < 30 && z < 467)
    || Math.max(Math.abs(x - TAVERN.x), Math.abs(z - TAVERN.z)) < TAVERN.half + 3 || Math.abs(x) < 4, 97);
  return out;
}

/** Where palms stand: { x, y, z, scale, yaw } each in the world, on every island and round the cove. The same every time. */
export function palmSpots(sea) {
  palms ??= growPalms();
  return palms.map((p) => ({ ...at(sea, p.x, p.z), y: SEA_LEVEL + p.up, scale: p.scale, yaw: p.yaw }));
}
