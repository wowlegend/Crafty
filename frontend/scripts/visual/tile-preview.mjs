#!/usr/bin/env node
/**
 * tile-preview.mjs — the block texture array on a small diorama, drawn on the CPU, for a session with no GPU.
 *
 * WHY. The lookbook (scripts/visual/lookbook.mjs) is the look's acceptance surface, but it needs a browser and a
 * real GPU. A cloud session has neither (its Playwright browser download is switched off and CI's artifacts sit on a
 * host it cannot reach), and a repaint of the tiles would otherwise be made blind. This draws the tiles the game
 * samples (world/proceduralTextures.js, the texture's own mag filter: nearest or bilinear) on a fixed diorama of
 * every block, lit by one sun and a sky ambient with the game's face-role table (world/materialGrammar.js), and a
 * contact sheet of every layer. It judges nothing, and it is not the game's lighting, grade, AO, bloom or fog: it
 * shows the albedo and its structure at a few distances. The lookbook still judges the look.
 *
 * Usage (from frontend/): node scripts/visual/tile-preview.mjs [--out <dir>] [--width 960] [--height 600]
 * Writes <out>/diorama.png, <out>/diorama-far.png and <out>/tiles.png.
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import * as THREE from 'three';
import { PNG } from 'pngjs';
import { createProceduralVoxelTextures } from '../../src/world/proceduralTextures.js';
import { BLOCK_ID } from '../../src/world/blockIds.js';
import { faceLayer, FACE_ROLE } from '../../src/world/materialGrammar.js';

const arg = (k, d) => {
  const i = process.argv.indexOf(k);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : d;
};
const OUT = resolve(arg('--out', '/tmp/crafty-tile-preview'));
const W = Number(arg('--width', 960));
const H = Number(arg('--height', 600));
mkdirSync(OUT, { recursive: true });

const tex = createProceduralVoxelTextures();
const SIZE = tex.image.width;
const DATA = tex.image.data;
const BILINEAR = tex.magFilter === THREE.LinearFilter;
const dec = (v) => Math.pow(v / 255, 2.2);
const enc = (l) => Math.max(0, Math.min(255, Math.round(Math.pow(Math.max(0, l), 1 / 2.2) * 255)));

/** Linear colour of layer at (u, v) in block units, wrapped, nearest or bilinear as the game's mag filter. */
function sample(layer, u, v) {
  const fx = (u - Math.floor(u)) * SIZE, fy = (v - Math.floor(v)) * SIZE;
  const at = (x, y) => {
    const o = ((layer * SIZE + ((y % SIZE) + SIZE) % SIZE) * SIZE + ((x % SIZE) + SIZE) % SIZE) * 4;
    return [dec(DATA[o]), dec(DATA[o + 1]), dec(DATA[o + 2])];
  };
  if (!BILINEAR) return at(Math.floor(fx), Math.floor(fy));
  const x0 = Math.floor(fx - 0.5), y0 = Math.floor(fy - 0.5), tx = fx - 0.5 - x0, ty = fy - 0.5 - y0;
  const a = at(x0, y0), b = at(x0 + 1, y0), c = at(x0, y0 + 1), d = at(x0 + 1, y0 + 1);
  return [0, 1, 2].map((k) => (a[k] * (1 - tx) + b[k] * tx) * (1 - ty) + (c[k] * (1 - tx) + d[k] * tx) * ty);
}

// The diorama: a 24 x 12 x 24 grid. A grass meadow stepping up to a stone cliff with ores in its face, a snow cap, a
// sand shore, a tree, a cobblestone wall with a glass pane and a lantern on it, a cactus.
const GX = 24, GY = 12, GZ = 24;
const grid = new Uint8Array(GX * GY * GZ);
const idx = (x, y, z) => (y * GZ + z) * GX + x;
const set = (x, y, z, b) => { if (x >= 0 && y >= 0 && z >= 0 && x < GX && y < GY && z < GZ) grid[idx(x, y, z)] = b; };
const get = (x, y, z) => (x < 0 || y < 0 || z < 0 || x >= GX || y >= GY || z >= GZ ? 0 : grid[idx(x, y, z)]);
const B = BLOCK_ID;
for (let x = 0; x < GX; x++) {
  for (let z = 0; z < GZ; z++) {
    let h = 2 + (z > 12 ? 1 : 0) + (z > 16 ? 2 : 0) + (z > 19 && x > 6 ? 2 : 0);
    if (x < 5 && z < 10) h = 1; // the shore
    for (let y = 0; y <= h; y++) {
      let b = y === h ? B.grass : y >= h - 1 ? B.dirt : B.stone;
      if (z > 16 && y > 3) b = y === h && h >= 7 ? B.snow : B.stone;
      if (x < 5 && z < 10) b = B.sand;
      set(x, y, z, b);
    }
  }
}
// Ores in the cliff face (the z = 17 row faces the camera).
[[9, 4, B.coal], [11, 5, B.iron], [13, 4, B.gold], [15, 5, B.diamond], [17, 4, B.coal]].forEach(([x, y, b]) => set(x, y, 17, b));
// A tree.
for (let y = 3; y < 8; y++) set(16, y, 8, B.wood);
for (let x = 14; x <= 18; x++) for (let z = 6; z <= 10; z++) for (let y = 7; y <= 9; y++) {
  if (Math.abs(x - 16) + Math.abs(z - 8) + Math.max(0, y - 8) * 2 <= 4 && get(x, y, z) === 0) set(x, y, z, B.leaves);
}
// A wall with a pane, and a cactus on the sand.
for (let x = 7; x <= 11; x++) for (let y = 3; y <= 5; y++) set(x, y, 5, x === 9 && y === 4 ? B.glass : B.cobblestone);
set(11, 6, 5, B.lantern);
for (let y = 2; y <= 4; y++) set(2, y, 3, B.cactus);

const SUN = new THREE.Vector3(-0.45, 0.8, 0.4).normalize();
const SKY = [0.42, 0.5, 0.62], SUN_C = [1.25, 1.12, 0.95], FOG = [0.62, 0.72, 0.85];

function render(eye, target, fovDeg, file) {
  const cam = new THREE.PerspectiveCamera(fovDeg, W / H, 0.1, 200);
  cam.position.copy(eye);
  cam.lookAt(target);
  cam.updateMatrixWorld();
  const png = new PNG({ width: W, height: H });
  const dir = new THREE.Vector3();
  for (let py = 0; py < H; py++) {
    for (let px = 0; px < W; px++) {
      dir.set((px + 0.5) / W * 2 - 1, -((py + 0.5) / H * 2 - 1), 0.5).unproject(cam).sub(eye).normalize();
      const hit = march(eye, dir);
      let c;
      if (!hit) {
        const t = Math.max(0, dir.y);
        c = [0, 1, 2].map((k) => FOG[k] * (1 - t) + [0.3, 0.45, 0.78][k] * t);
      } else {
        const role = hit.n[1] > 0 ? FACE_ROLE.top : hit.n[1] < 0 ? FACE_ROLE.bottom : FACE_ROLE.side;
        const layer = faceLayer(hit.block, role);
        const p = hit.p;
        // UVs as the mesher lays them: top/bottom (x, z); sides (along-face, y up).
        const [u, v] = hit.n[1] !== 0 ? [p.x, p.z] : hit.n[0] !== 0 ? [p.z, p.y] : [p.x, p.y];
        const alb = sample(layer, u, v);
        const ndl = Math.max(0, hit.n[0] * SUN.x + hit.n[1] * SUN.y + hit.n[2] * SUN.z);
        const shadow = march(new THREE.Vector3(p.x + hit.n[0] * 1e-3, p.y + hit.n[1] * 1e-3, p.z + hit.n[2] * 1e-3), SUN) ? 0 : 1;
        const sky = 0.55 + 0.45 * hit.n[1];
        const fog = 1 - Math.exp(-hit.t * 0.012);
        c = [0, 1, 2].map((k) => (alb[k] * (SKY[k] * sky + SUN_C[k] * ndl * shadow)) * (1 - fog) + FOG[k] * fog);
      }
      const o = (py * W + px) * 4;
      png.data[o] = enc(c[0]); png.data[o + 1] = enc(c[1]); png.data[o + 2] = enc(c[2]); png.data[o + 3] = 255;
    }
  }
  writeFileSync(join(OUT, file), PNG.sync.write(png));
}

/** Amanatides-Woo voxel march: the first solid block, its face normal, the hit point and the distance. */
function march(o, d) {
  let x = Math.floor(o.x), y = Math.floor(o.y), z = Math.floor(o.z);
  const sx = Math.sign(d.x), sy = Math.sign(d.y), sz = Math.sign(d.z);
  const tdx = Math.abs(1 / d.x), tdy = Math.abs(1 / d.y), tdz = Math.abs(1 / d.z);
  let tmx = d.x ? ((sx > 0 ? x + 1 - o.x : o.x - x) * tdx) : Infinity;
  let tmy = d.y ? ((sy > 0 ? y + 1 - o.y : o.y - y) * tdy) : Infinity;
  let tmz = d.z ? ((sz > 0 ? z + 1 - o.z : o.z - z) * tdz) : Infinity;
  let n = [0, 0, 0], t = 0;
  for (let i = 0; i < 400; i++) {
    const b = get(x, y, z);
    if (b && b !== B.water && t > 0) {
      return { block: b, n, t, p: new THREE.Vector3(o.x + d.x * t, o.y + d.y * t, o.z + d.z * t) };
    }
    if (tmx < tmy && tmx < tmz) { x += sx; t = tmx; tmx += tdx; n = [-sx, 0, 0]; }
    else if (tmy < tmz) { y += sy; t = tmy; tmy += tdy; n = [0, -sy, 0]; }
    else { z += sz; t = tmz; tmz += tdz; n = [0, 0, -sz]; }
    if (t > 120) return null;
  }
  return null;
}

render(new THREE.Vector3(12.5, 6.2, -3.5), new THREE.Vector3(12, 3.5, 12), 60, 'diorama.png');
render(new THREE.Vector3(-14, 22, -26), new THREE.Vector3(12, 3, 12), 40, 'diorama-far.png');

// The contact sheet: every layer at 4x, in rows of 7, nearest so each texel shows.
const S = 4, PER = 7, layers = tex.image.depth, pad = 4;
const cw = PER * (SIZE * S + pad), ch = Math.ceil(layers / PER) * (SIZE * S + pad);
const sheet = new PNG({ width: cw, height: ch });
for (let l = 0; l < layers; l++) {
  const ox = (l % PER) * (SIZE * S + pad), oy = Math.floor(l / PER) * (SIZE * S + pad);
  for (let y = 0; y < SIZE * S; y++) for (let x = 0; x < SIZE * S; x++) {
    const i = ((l * SIZE + (SIZE - 1 - Math.floor(y / S))) * SIZE + Math.floor(x / S)) * 4; // row SIZE-1 (v = 1) on top
    const o = ((oy + y) * cw + ox + x) * 4;
    sheet.data[o] = DATA[i]; sheet.data[o + 1] = DATA[i + 1]; sheet.data[o + 2] = DATA[i + 2]; sheet.data[o + 3] = 255;
  }
}
writeFileSync(join(OUT, 'tiles.png'), PNG.sync.write(sheet));
console.log(`tile-preview: ${SIZE}px tiles, ${BILINEAR ? 'bilinear' : 'nearest'}; wrote ${OUT}/diorama.png, diorama-far.png, tiles.png`);
