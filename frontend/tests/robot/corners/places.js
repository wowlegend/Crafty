// places.js: where in the land a scene can be played: open level ground far from everything, a shore, the ship, a shrine. Read off the same
// modules the game makes its land from, so a place is known before the hero is there.
// Never by way of the game's store: this runs beside the shipped game, and a second store would be another world.
import { climateNoise, seedClimate, surfaceBlockAt } from '../../../src/world/climate.ts';
import { landBeforeMissions } from '../../../src/world/heightAt.ts';
import { landmarkAt } from '../../../src/world/shrines.ts';
import { missionSites } from '../../../src/missions/sites.ts';
import { pupSite } from '../../../src/missions/pup/where.ts';
import { riftSite } from '../../../src/missions/rift/site.ts';
import { seaCalm } from '../../../src/sea/seaCalm.ts';
import { TREE_STRIDE } from '../../../src/world/treeKinds.ts';
import { SEA_LEVEL } from '../../../src/world/oceanProfile.ts';
import { nearestShrine } from '../../../src/world/shrines.ts';
import { dungeonSiteNear, isDungeonChunk, roomCovered } from '../../../src/world/dungeonStamp.ts';
import { seaHere } from '../../../src/sea/seaHere.ts';
import { DECK } from '../../../src/ship/shipShape.ts';

const LAND = new Map();
/** A column of the land as it was made: `y` its top, where soles stand. */
function column(x, z) { const s = surfaceBlockAt(Math.floor(x), Math.floor(z)); return { y: s.surfaceY + 1, wet: s.isWater, river: (s.river?.strength ?? 0) > 0, biome: s.biome }; }
export const landAt = column;

let sites = { noise: null, all: [] };
function sitesHere() {
  const noise = climateNoise(), land = landBeforeMissions(noise);
  if (sites.noise !== noise) sites = { noise, all: [...Object.values(missionSites(noise, land)), pupSite(noise), riftSite(noise, land)].filter(Boolean) };
  return sites.all;
}
const clear = (x, z) => {
  const cx = Math.floor(x / 16), cz = Math.floor(z / 16);
  for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) if (landmarkAt(cx + i, cz + j)) return false;
  return !seaCalm(x, z) && sitesHere().every((s) => Math.hypot(s.x - x, s.z - z) > 110);
};
/** Lands with few trees. */
const OPEN = new Set(['meadow', 'plains', 'savanna', 'desert', 'mesa', 'snow']);
/** Every spot from 100 to 420 m off where `m` metres round are dry and as good as level, the best first. */
export function levels(seed, m = 8) {
  const key = `${seed}_${m}`;
  if (LAND.has(key)) return LAND.get(key);
  seedClimate(seed);
  const out = [];
  for (let r = 100; r < 420; r += 11) {
    for (let a = 0; a < 2 * Math.PI; a += 11 / r) {
      const x = Math.round(Math.cos(a) * r), z = Math.round(Math.sin(a) * r), here = column(x, z);
      if (here.wet || here.river || here.y < 34) continue;
      let low = here.y, high = here.y, bad = false;
      for (let i = -m; i <= m && !bad; i += m / 4) for (let j = -m; j <= m && !bad; j += m / 4) { const c = column(x + i, z + j); low = Math.min(low, c.y); high = Math.max(high, c.y); bad = c.wet || c.river || high - low > 2; }
      if (!bad && clear(x, z)) out.push({ x: x + 0.5, z: z + 0.5, y: here.y, rough: high - low, biome: here.biome });
    }
  }
  out.sort((a, b) => OPEN.has(b.biome) - OPEN.has(a.biome) || a.rough - b.rough || Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z));
  LAND.set(key, out);
  return out;
}
/** A dry spot with open sea before it, and the way (`yaw`) to look at it. */
export function shore(seed) {
  seedClimate(seed);
  for (let r = 100; r < 900; r += 8) {
    for (let a = 0; a < 2 * Math.PI; a += 14 / r) {
      const x = Math.round(Math.cos(a) * r), z = Math.round(Math.sin(a) * r), here = column(x, z);
      if (here.wet || here.river || here.y > 34 || !clear(x, z)) continue;
      for (let k = 0; k < 8; k++) {
        const w = (k * Math.PI) / 4, dx = -Math.sin(w), dz = -Math.cos(w), at = (m) => column(x + dx * m, z + dz * m);
        if ([3, 6, 10, 16, 24].every((m) => at(m).wet && !at(m).river) && at(14).y < 22) return { x: x + 0.5, z: z + 0.5, y: here.y, yaw: w };
      }
    }
  }
  return null;
}
/** Metres to the nearest standing tree of the chunks that are drawn. */
export function treeNear(chunks, at) {
  let near = Infinity;
  for (const t of chunks.values()) for (let i = 0; i < t.length; i += TREE_STRIDE) near = Math.min(near, Math.hypot(t[i] - at.x, t[i + 2] - at.z));
  return near;
}

// ---- where the sea, the shrines and the sealed rooms are, for the scenes that begin there
/** The pirate sea of `seed`: its cove, her berth, its islands. */
export function sea(seed) { seedClimate(seed); return seaHere(); }
/** A point of the ship's own space in the world, for a hull at { x, z, yaw } (src/ship/shipShape.ts: z -9 is her bow, x to starboard). */
export const onHull = (h, x, z) => ({ x: h.x + Math.cos(h.yaw) * x + Math.sin(h.yaw) * z, z: h.z - Math.sin(h.yaw) * x + Math.cos(h.yaw) * z });
/** A start on her deck, `out` metres of open water before her berth, or beside her wheel; `from` is the rest of it. */
export function onDeck(seed, { out = 60, wheel = false, ...from } = {}) {
  const { x, z, yaw } = sea(seed).cove.berth, ship = { x: x - Math.sin(yaw) * out, z: z - Math.cos(yaw) * out, yaw };
  return { ...from, at: { ...onHull(ship, 0, wheel ? 6.3 : 1), y: SEA_LEVEL + (wheel ? DECK.quarter : DECK.waist), yaw }, save: (data, at) => { data.game_state.ship = ship; from.save?.(data, at, ship); } };
}
/** The dark shrine nearest to home, as { x, y, z, key }: `y` the land about it. */
export function shrineOf(seed) { seedClimate(seed); const s = nearestShrine(0, 0, 40); return { x: s.worldX, z: s.worldZ, y: s.surfaceY, key: `${s.cx}_${s.cz}` }; }
/** The middle of the sealed room under the land that is nearest to (x, z). */
export function roomOf(seed, x = 0, z = 0) {
  seedClimate(seed);
  const all = [], cx = Math.floor(x / 16), cz = Math.floor(z / 16), top = (px, pz) => surfaceBlockAt(px, pz).surfaceY;
  for (let i = -16; i <= 16; i++) for (let j = -16; j <= 16; j++) if (isDungeonChunk(cx + i, cz + j)) { const s = dungeonSiteNear((cx + i) * 16 + 8, (cz + j) * 16 + 8); if (roomCovered(s.x, s.z, top) && !seaCalm(s.x, s.z)) all.push(s); }
  return all.sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0];
}
