// farIsleShapes.ts — the pirate sea's islands as they look from a ship: past the loaded chunks the far field's rings step over
// ground in strides of four metres and more, and drew each island as a tent. Here every island has a mesh of its own, two
// metres to a stride, with its trees where they really stand (world/treePlanting.ts, as the terrain worker plants them). The
// rings leave the islands out (world/climate.ts farSurfaceAt). Pure; FarIsles.tsx draws it.
import { ISLANDS } from './seaLand.ts';
import { toWorld } from '../missions/sites.ts';
import { farGround } from '../world/farRings.ts';
import { BLOCK_ID } from '../world/blockIds.ts';
import { SEA_LEVEL } from '../world/oceanProfile.ts';
import { chunkOf } from '../world/chunkLayout.ts';
import { plantChunk } from '../world/treePlanting.ts';
import { vegRandom, type Noise } from '../world/worldNoise.ts';
import type { SeaPlace } from './seaColumn.ts';
import type { SurfaceHere } from '../world/climate.ts';
import type { Rgb } from '../world/biomeTable.ts';
import type { Triple } from '../types/place.ts';

const STRIDE = 2;
/** Ground lower than this never shows: the far water lies flat over it. */
const SUNK = SEA_LEVEL - 2.4;
/** The furthest a vertex sinks under a slope, metres (`under` below). */
const SINK = 2.5;
/** Rows of an island's columns read at a step. */
const ROWS = 12;
/** A far tree: how high its trunk stands, metres, how wide its crown is, and of how many tufts and sides it is made. */
const CROWN = { up: 7.4, r: 3.4, tufts: 4, sides: 5 } as const;

export interface FarIsle {
  sea: SeaPlace;
  /** Which of ISLANDS. */
  index: number;
  /** A column's surface (climate.ts surfaceBlockAt). */
  sample(x: number, z: number): SurfaceHere;
  /** The block textures' mean colours, by block. */
  means: readonly Rgb[];
  noise2D: Noise;
  seed: number;
}
/** An island's mesh round its own middle, built a few rows at a time (it yields between them) so no frame pays for a whole
 *  island. */
export function* isleSteps({ sea, index, sample, means, noise2D, seed }: FarIsle) {
  const isle = ISLANDS[index];
  const { x: mx, z: mz } = toWorld(sea, isle.x, isle.z);
  const reach = Math.ceil((isle.reach - 34) / STRIDE), n = reach * 2 + 1;
  const heights = new Float32Array(n * n), tones = new Array<Triple>(n * n), trees: [x: number, y: number, z: number, luck: number][] = [];
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const s = sample(mx + (i - reach) * STRIDE, mz + (j - reach) * STRIDE);
      heights[j * n + i] = s.groundY + 0.5;
      tones[j * n + i] = farGround(s, means);
    }
    if (j % ROWS === ROWS - 1) yield j;
  }
  const positions: number[] = [], normals: number[] = [], colors: number[] = [], order: number[] = [];
  const slot = new Int32Array(n * n).fill(-1);
  const h = (i: number, j: number) => heights[Math.min(n - 1, Math.max(0, j)) * n + Math.min(n - 1, Math.max(0, i))];
  const push = (x: number, y: number, z: number, nx: number, ny: number, nz: number, c: readonly number[]) => {
    const l = Math.hypot(nx, ny, nz) || 1;
    positions.push(x, y, z); normals.push(nx / l, ny / l, nz / l); colors.push(c[0], c[1], c[2]);
    return positions.length / 3 - 1;
  };
  // Where the loaded chunks end on a slope, this mesh must lie under theirs, never over it: over it, the sky shows through
  // the step between the two. So a vertex sinks by its share of the fall beside it.
  const under = (i: number, j: number) => heights[j * n + i] - Math.min(SINK, 0.45 * Math.max(0, h(i, j) - Math.min(h(i - 1, j), h(i + 1, j), h(i, j - 1), h(i, j + 1))));
  const vertex = (i: number, j: number) => {
    const k = j * n + i;
    if (slot[k] < 0) slot[k] = push((i - reach) * STRIDE + 0.5, under(i, j), (j - reach) * STRIDE + 0.5, h(i - 1, j) - h(i + 1, j), 2 * STRIDE, h(i, j - 1) - h(i, j + 1), tones[k]);
    return slot[k];
  };
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
    if (Math.max(h(i, j), h(i + 1, j), h(i, j + 1), h(i + 1, j + 1)) < SUNK) continue;
    const a = vertex(i, j), b = vertex(i + 1, j), c = vertex(i, j + 1), d = vertex(i + 1, j + 1);
    // The diagonal joins the two corners nearer each other in height, or a cliff's edge is drawn as a saw.
    if (Math.abs(h(i, j) - h(i + 1, j + 1)) > Math.abs(h(i + 1, j) - h(i, j + 1))) order.push(a, c, b, b, c, d);
    else order.push(a, c, d, a, d, b);
  }
  const wide = reach * STRIDE;
  yield n;
  const hash = (x: number, z: number, salt: number) => vegRandom(seed, x, z, salt);
  const surfaceAt = (x: number, z: number) => { const s = sample(x, z); return { y: s.surfaceY, block: s.surfaceBlock }; };
  for (let cz = chunkOf(mz - wide); cz <= chunkOf(mz + wide); cz++) {
    for (let cx = chunkOf(mx - wide); cx <= chunkOf(mx + wide); cx++) {
      for (const { kind, x, z } of plantChunk({ noise2D, hash, cx, cz, surfaceAt })) {
        // The great trees are the near forest's to draw at every distance (render/TreeField.jsx).
        if (kind !== 'great') trees.push([x - mx + 0.5, sample(x, z).groundY + 0.5, z - mz + 0.5, vegRandom(seed, x, z, 2)]);
      }
    }
    yield n;
  }
  const bark = means[BLOCK_ID.wood], leaves = means[BLOCK_ID.leaves].map((v) => v * 1.35), shade = leaves.map((v) => v * 0.5);
  for (const [x, y, z, luck] of trees) {
    const tall = y + CROWN.up + luck * 2;
    const foot: number[] = [], neck: number[] = [];
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + 0.6, c = Math.cos(a), w = Math.sin(a);
      foot.push(push(x + c * 0.55, y - 0.6, z + w * 0.55, c, 0, w, bark));
      neck.push(push(x + c * 0.32, tall, z + w * 0.32, c, 0, w, bark));
    }
    for (let k = 0; k < 4; k++) { const a = foot[k], b = foot[(k + 1) % 4], c = neck[k], d = neck[(k + 1) % 4]; order.push(a, c, b, b, c, d); }
    // The crown: a few flat tufts about the trunk's head, as the near tree has.
    for (let t = 0; t < CROWN.tufts; t++) {
      const turn = luck * 9 + (t / (CROWN.tufts - 1)) * Math.PI * 2, off = t === 0 ? 0 : CROWN.r * 0.62;
      const cx = x + Math.cos(turn) * off, cz = z + Math.sin(turn) * off, cy = tall + (t === 0 ? 1.1 : -0.5 + 0.5 * Math.sin(turn * 3));
      const r = CROWN.r * (t === 0 ? 0.72 : 0.58);
      const crown = push(cx, cy + r * 0.62, cz, 0, 1, 0, leaves), under = push(cx, cy - r * 0.22, cz, 0, -1, 0, shade);
      const rim: number[] = [];
      for (let k = 0; k < CROWN.sides; k++) {
        const a = (k / CROWN.sides) * Math.PI * 2 + turn, c = Math.cos(a), w = Math.sin(a);
        rim.push(push(cx + c * r, cy, cz + w * r, c, 0.5, w, leaves));
      }
      for (let k = 0; k < CROWN.sides; k++) { const a = rim[k], b = rim[(k + 1) % CROWN.sides]; order.push(crown, b, a, under, a, b); }
    }
  }
  return {
    x: mx, z: mz, trees: trees.length,
    positions: new Float32Array(positions), normals: new Float32Array(normals), colors: new Float32Array(colors), index: new Uint32Array(order),
  };
}
