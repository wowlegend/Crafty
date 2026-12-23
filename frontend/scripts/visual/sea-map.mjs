#!/usr/bin/env node
/**
 * sea-map.mjs: a top-down relief map of a world, drawn from the column formula alone (no browser, about a second), for
 * judging the shape of a coast or an island before looking at it in the game (local-eyes.mjs).
 *
 * Usage: node scripts/visual/sea-map.mjs [--seed 12345] [--view sea|home|cove|<island id>|x/z/half] [--step metres] [--out file.png] [--marks]
 *   sea is the whole pirate sea, home the walk from the Hearth to it. Home is down in the sea's own views (its +z).
 *   Water darkens with depth, a line every five metres of height, and --marks dots the named spots, the palms and berths.
 */
import { writeFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { columnSurface } from '../../src/world/columnSurface.js';
import { landBeforeMissions } from '../../src/world/heightAt.js';
import { makeWorldNoise } from '../../src/world/worldNoise.ts';
import { BIOME_TINT, BIOME_ID } from '../../src/world/biomeTable.ts';
import { SEA_LEVEL } from '../../src/world/oceanProfile.js';
import { missionSites, toWorld, toLocal } from '../../src/missions/sites.ts';
import { pirateSea, palmSpots } from '../../src/sea/pirateSea.js';

const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? fallback : process.argv[i + 1]; };
const seed = Number(arg('seed', 12345));
const view = arg('view', 'sea');
const { noise2D } = makeWorldNoise(seed);
const landAt = landBeforeMissions(noise2D);
const sea = pirateSea(noise2D, landAt);

// The view: a square of the sea's frame, or of the world for `home`.
let frame = sea, cx = 0, cz = 0, half = 620;
const isle = sea.islands.find((i) => i.id === view);
if (isle) { const p = toLocal(sea, isle.x, isle.z); cx = p.x; cz = p.z; half = isle.id === 'sleeper' || isle.id === 'reef' ? 95 : isle.r + 34; }
else if (view === 'cove') { cz = 430; half = 130; }
else if (view === 'home') { frame = { x: 0, z: 0, turn: 0 }; cx = sea.x / 2; cz = sea.z / 2; half = Math.max(Math.abs(sea.x), Math.abs(sea.z)) / 2 + 420; }
else if (view.includes('/')) { frame = { x: 0, z: 0, turn: 0 }; [cx, cz, half] = view.split('/').map(Number); }
const step = Number(arg('step', Math.max(0.25, (half * 2) / 900)));
const size = Math.floor((half * 2) / step);

const GROUND = { 1: [0.36, 0.56, 0.22], 2: [0.5, 0.36, 0.24], 3: [0.5, 0.5, 0.52], 4: [0.9, 0.82, 0.6], 5: [0.95, 0.97, 1] };
const cache = new Map();
const column = (x, z) => {
  const key = x * 65536 + z;
  let c = cache.get(key);
  if (!c) { const s = columnSurface(noise2D, x, z); c = { y: s.groundY + 0.5, block: s.surfaceBlock, biome: BIOME_ID[s.biome.name] ?? 0 }; cache.set(key, c); }
  return c;
};
const image = new PNG({ width: size, height: size });
const put = (px, pz, rgb) => {
  if (px < 0 || pz < 0 || px >= size || pz >= size) return;
  const o = (pz * size + px) * 4;
  for (let k = 0; k < 3; k++) image.data[o + k] = Math.max(0, Math.min(255, Math.round(rgb[k] * 255)));
  image.data[o + 3] = 255;
};
for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
  const w = toWorld(frame, cx - half + (i + 0.5) * step, cz - half + (j + 0.5) * step);
  const x = Math.floor(w.x), z = Math.floor(w.z);
  const c = column(x, z);
  const up = c.y - SEA_LEVEL;
  // Light from the picture's upper left.
  const a = toWorld(frame, 1, 0), o = toWorld(frame, 0, 0), b = toWorld(frame, 0, 1);
  const gx = column(x + a.x - o.x, z + a.z - o.z).y - c.y, gz = column(x + b.x - o.x, z + b.z - o.z).y - c.y;
  const lit = Math.max(0.35, Math.min(1.5, 1 - (-(gx * 0.55 + gz * 0.55)) / Math.sqrt(1 + gx * gx + gz * gz)));
  let rgb;
  if (up < 0) {
    const k = Math.min(1, -up / 20);
    rgb = [0.5 - 0.46 * Math.sqrt(k), 0.84 - 0.5 * k, 0.82 - 0.26 * k].map((v) => v * (0.75 + 0.25 * lit));
  } else {
    rgb = (GROUND[c.block] || [1, 0, 1]).map((v, k) => v * (c.block === 1 ? BIOME_TINT[c.biome * 3 + k] : 1) * lit);
  }
  if (Math.floor(up / 5) !== Math.floor((up + gx) / 5) || Math.floor(up / 5) !== Math.floor((up + gz) / 5)) rgb = rgb.map((v) => v * 0.82);
  put(i, j, rgb);
}
const dot = (wx, wz, rgb, r = 2) => {
  const p = toLocal(frame, wx, wz);
  const px = Math.floor((p.x - cx + half) / step), pz = Math.floor((p.z - cz + half) / step);
  for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) if (dx * dx + dz * dz <= r * r + 1) put(px + dx, pz + dz, rgb);
};
if (process.argv.includes('--marks')) {
  for (const p of palmSpots(sea)) dot(p.x, p.z, [0.05, 0.3, 0.08], 2);
  for (const i of sea.islands) {
    for (const s of Object.values(i.spots)) dot(s.x, s.z, [1, 0.3, 0.1], 3);
    dot(i.land.x, i.land.z, [1, 1, 0.2], 3);
  }
  const { dock, berth, tavern, oldMan } = sea.cove;
  for (let k = 0; k <= 20; k++) dot(dock.from.x + (dock.to.x - dock.from.x) * k / 20, dock.from.z + (dock.to.z - dock.from.z) * k / 20, [0.45, 0.25, 0.1], 1);
  dot(berth.x, berth.z, [1, 1, 0.2], 3);
  dot(tavern.x, tavern.z, [0.8, 0.1, 0.5], 4);
  dot(oldMan.x, oldMan.z, [1, 0.3, 0.1], 3);
  for (const s of Object.values(missionSites(noise2D, landAt))) dot(s.x, s.z, [1, 0, 1], 5);
  dot(0, 0, [1, 0, 0], 6);
  dot(725, 725, [0.4, 0, 0], 6);
}
const out = arg('out', '/tmp/sea-map.png');
writeFileSync(out, PNG.sync.write(image));
console.log(`${out}: seed ${seed}, ${view}, ${step.toFixed(2)} m a pixel; the sea's middle (${sea.x}, ${sea.z}), turn ${sea.turn}`);
