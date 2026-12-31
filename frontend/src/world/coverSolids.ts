// The things on the land a body must not pass through: the bigger boulders, fallen logs and stumps, each as a closed
// eight-sided shape close to its model (render/coverModels.ts). They join the chunk's tree collider, so nothing new is
// simulated; every face winds outward, which the ground probes rely on (groundIndex.ts).
import { COVER_KIND as K, PROP_STRIDE } from './coverKinds.ts';
import { CRAG_BLOCKS, CRAG_CORNERS } from './crag.ts';
import { CHUNK_SIZE } from './chunkLayout.ts';
import type { CoverThings } from './coverProps.ts';

const SIDES = 8;
/** An eight-sided ring at a height, of these half widths. */
const round = ([y, rx, rz]: readonly number[]) => Array.from({ length: SIDES }, (_, j) => { const t = ((j + 0.5) / SIDES) * Math.PI * 2; return [(Math.cos(t) * rx!) / Math.cos(Math.PI / SIDES), y!, (Math.sin(t) * rz!) / Math.cos(Math.PI / SIDES)]; });
/** Rings of SIDES corners from foot to top, metres at scale 1, and the least scale that is solid. A crag is a shape for each of its blocks. */
export const SOLIDS: { kind: number; least: number; rings: (readonly (readonly number[])[])[] }[] = [
  { kind: K.boulderA, least: 0.7, rings: [[-0.2, 0.72, 0.7], [0.4, 0.7, 0.64], [0.88, 0.42, 0.36]].map(round) },
  { kind: K.boulderB, least: 0.7, rings: [[-0.2, 0.46, 0.76], [0.4, 0.5, 0.6], [0.98, 0.46, 0.48]].map(round) },
  { kind: K.log, least: 0, rings: [[-0.05, 1.28, 0.2], [0.25, 1.3, 0.28], [0.5, 1.26, 0.16]].map(round) },
  { kind: K.stump, least: 0, rings: [[-0.1, 0.42, 0.42], [0.42, 0.29, 0.29]].map(round) },
  ...CRAG_BLOCKS.map(({ corner }) => ({ kind: K.crag, least: 0, rings: [0, 1].map((t) => Array.from({ length: CRAG_CORNERS }, (_, k) => corner(k, t))) })),
];

/** A chunk's shapes reach less than half a cell past it (world/groundIndex.ts), so a boulder across the seam is cut there. */
const inside = (v: number) => Math.min(CHUNK_SIZE + 0.45, Math.max(-0.45, v));

/** `shape` ({ positions, indices } or null, chunk-local) with the chunk's solids added; the same `shape` when it has none. */
export function withSolids<S extends { positions: Float32Array; indices: Uint32Array }>(shape: S | null, { data, starts }: CoverThings, cx: number, cz: number) {
  const p: number[] = [], ix: number[] = [];
  const base = shape ? shape.positions.length / 3 : 0;
  for (const { kind, least, rings } of SOLIDS) {
    for (let n = starts[kind]; n < starts[kind + 1]; n++) {
      const [x, y, z, scale, yaw, nx, nz] = data.subarray(n * PROP_STRIDE, n * PROP_STRIDE + 7);
      if (scale < least) continue;
      // The same turn and lean as the model's (render/coverPropNodeMaterial.ts).
      const ny = Math.sqrt(Math.max(1 - nx * nx - nz * nz, 0.05));
      const s = Math.sin(yaw), c = Math.cos(yaw);
      const rl = Math.hypot(ny * c, nz * s - nx * c, ny * s);
      const r = [(ny * c) / rl, (nz * s - nx * c) / rl, (-ny * s) / rl];
      const a = [r[1] * nz - r[2] * ny, r[2] * nx - r[0] * nz, r[0] * ny - r[1] * nx];
      const first = base + p.length / 3;
      const put = (lx: number, ly: number, lz: number) => p.push(
        inside(x - cx * CHUNK_SIZE + scale * (r[0] * lx + nx * ly + a[0] * lz)), y + scale * (r[1] * lx + ny * ly + a[1] * lz), inside(z - cz * CHUNK_SIZE + scale * (r[2] * lx + nz * ly + a[2] * lz)),
      );
      for (const ring of rings) for (const [lx, ly, lz] of ring) put(lx!, ly!, lz!);
      const last = (rings.length - 1) * SIDES;
      for (let k = 0; k + 1 < rings.length; k++) {
        for (let j = 0; j < SIDES; j++) {
          const a0 = first + k * SIDES + j, a1 = first + k * SIDES + ((j + 1) % SIDES), b0 = a0 + SIDES, b1 = a1 + SIDES;
          ix.push(a0, b0, a1, a1, b0, b1);
        }
      }
      for (let j = 1; j + 1 < SIDES; j++) { ix.push(first + last, first + last + j + 1, first + last + j); ix.push(first, first + j, first + j + 1); }
    }
  }
  if (p.length === 0) return shape;
  const positions = new Float32Array(base * 3 + p.length), indices = new Uint32Array((shape ? shape.indices.length : 0) + ix.length);
  if (shape) { positions.set(shape.positions); indices.set(shape.indices); }
  positions.set(p, base * 3);
  indices.set(ix, shape ? shape.indices.length : 0);
  return { positions, indices };
}
