// dock.ts — the cove's dock: planks, posts and rope from the beach out to where the ship lies, built once in the sea's own
// frame (seaLand.ts, +z home). `dockSolids` is what feet and hulls meet of it.
import * as THREE from 'three';
import { weld } from '../render/weld.ts';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { DOCK } from './seaLand.js';

/** Half the walk's width, and the wider end of it. */
export const HALF = 1.45;
const END = Object.freeze({ half: 2.35, long: 5.2 });
const DECK_Y: number = DOCK.y, SHORE_Z: number = DOCK.z0 + 5, SEA_Z: number = DOCK.z1;
const PILE_EVERY = 4.4;

const luck = (i: number, k: number) => { const x = Math.sin(i * 91.7 + k * 47.3) * 9871.31; return x - Math.floor(x); };
const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1), at = new THREE.Vector3(), tint = new THREE.Color();

function placed(g: THREE.BufferGeometry, x: number, y: number, z: number, rx: number, ry: number, rz: number, color: string, shade: number) {
  const out = (g.index ? g.toNonIndexed() : g.clone()).applyMatrix4(m.compose(at.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz)), one));
  const n = out.getAttribute('position').count, c = new Float32Array(n * 3);
  tint.set(color).multiplyScalar(shade);
  for (let i = 0; i < n; i++) tint.toArray(c, i * 3);
  out.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return out;
}

const halfAt = (z: number) => (z < SEA_Z + END.long ? END.half : HALF);
/** The piles' feet: x, z and how high each stands over the deck. */
export const PILES: readonly { x: number; z: number; up: number }[] = (() => {
  const out: { x: number; z: number; up: number }[] = [];
  for (let z = SEA_Z + 0.35, i = 0; z < SHORE_Z - 1; z += PILE_EVERY, i++) for (const hand of [-1, 1]) {
    out.push({ x: hand * (halfAt(z) + 0.12), z: z + luck(i, hand + 5) * 0.3, up: 0.75 + luck(i, hand + 2) * 0.35 });
  }
  return out;
})();
/** Where the dock's lamps hang. */
export const LAMPS = Object.freeze([PILES[1], PILES[8], PILES[15]].filter(Boolean).map((p) => Object.freeze({ x: p.x - Math.sign(p.x) * 0.3, y: DECK_Y + p.up + 1.25, z: p.z })));

/** The ship's bell on the dock's end, over the sea-side corner the berth leaves free: the pin it swings from. Rung, it brings
 *  her home (ship/ship.ts). */
export const BELL = Object.freeze({ x: PILES[0].x + 0.72, y: DECK_Y + 2.02, z: PILES[0].z });
/** The bell itself, its mouth down, hung from the origin, and the rope from its clapper. */
export function buildBell() {
  const curve: [number, number][] = [[0.001, -0.06], [0.07, -0.07], [0.115, -0.12], [0.13, -0.2], [0.145, -0.3], [0.18, -0.39], [0.225, -0.44], [0.232, -0.465], [0.205, -0.462], [0.165, -0.4], [0.125, -0.28], [0.1, -0.14], [0.001, -0.11]];
  const body = new THREE.LatheGeometry(curve.map(([x, y]) => new THREE.Vector2(x, y)), 28);
  const parts = [
    placed(body, 0, 0, 0, 0, 0, 0, '#E2A33C', 1),
    placed(new THREE.TorusGeometry(0.05, 0.016, 8, 16), 0, -0.03, 0, 0, 0, 0, '#D79A3C', 1),
    placed(new THREE.TorusGeometry(0.2, 0.012, 8, 28), 0, -0.415, 0, Math.PI / 2, 0, 0, '#F0B850', 1),
    placed(new THREE.SphereGeometry(0.05, 12, 8), 0, -0.47, 0, 0, 0, 0, '#8A6A3A', 1),
  ];
  const cord = [placed(new THREE.CylinderGeometry(0.014, 0.014, 0.5, 7), 0, -0.74, 0, 0, 0, 0, '#E3C88E', 0.95), placed(new THREE.SphereGeometry(0.034, 10, 8), 0, -1, 0, 0, 0, 0, '#E3C88E', 1)];
  const brass = mergeGeometries(parts), rope = mergeGeometries(cord);
  for (const g of [body, ...parts, ...cord]) g.dispose();
  return { brass, rope };
}

/** { wood, rope, iron }: each one geometry, coloured by the corner. `rest` is waited for between a few planks and the next: made in one go it held a walk
 *  by the shore up for a tenth of a second. */
export async function buildDock(rest: () => Promise<void>) {
  const wood: THREE.BufferGeometry[] = [], rope: THREE.BufferGeometry[] = [], iron: THREE.BufferGeometry[] = [];
  // Planks, no two alike: a little proud, a little skew, one or two gone grey.
  for (let z = SEA_Z + 0.17, i = 0; z < SHORE_Z; z += 0.335, i++) {
    const half = halfAt(z), long = half * 2 + 0.18 + luck(i, 1) * 0.22, old = luck(i, 2);
    const g = new RoundedBoxGeometry(long, 0.085, 0.31, 1, 0.018);
    wood.push(placed(g, (luck(i, 3) - 0.5) * 0.12, DECK_Y - 0.045 + (luck(i, 4) - 0.5) * 0.018, z, (luck(i, 5) - 0.5) * 0.02, (luck(i, 6) - 0.5) * 0.028, (luck(i, 7) - 0.5) * 0.01, old > 0.86 ? '#B9A58C' : '#C99C68', 0.78 + 0.3 * luck(i, 8)));
    for (const hand of [-1, 1]) iron.push(placed(new THREE.SphereGeometry(0.022, 6, 4), hand * (half - 0.22), DECK_Y + 0.002, z + 0.05, 0, 0, 0, '#5B5148', 1));
    if (i % 4 === 3) await rest();
  }
  // What carries them.
  for (const hand of [-1, 1]) wood.push(placed(new RoundedBoxGeometry(0.2, 0.26, SHORE_Z - SEA_Z - 0.3, 1, 0.03), hand * (HALF - 0.3), DECK_Y - 0.22, (SHORE_Z + SEA_Z) / 2, 0, 0, 0, '#8A6038', 0.9));
  for (const [i, { x, z, up }] of PILES.entries()) {
    await rest();
    const foot = DECK_Y - 9.5, top = DECK_Y + up, r = 0.17 + 0.03 * luck(i, 9);
    wood.push(placed(new THREE.CylinderGeometry(r, r * 1.12, top - foot, 14, 1), x, (top + foot) / 2, z, (luck(i, 10) - 0.5) * 0.03, luck(i, 11) * 3, (luck(i, 12) - 0.5) * 0.03, '#7E5A3A', 0.85 + 0.25 * luck(i, 13)));
    wood.push(placed(new THREE.CylinderGeometry(r * 0.75, r * 1.05, 0.09, 14), x, top + 0.03, z, 0, 0, 0, '#A67C4E', 1));
    for (const [dy, turns] of [[-0.02, 3], [up - 0.28, 4]]) for (let k = 0; k < turns; k++) rope.push(placed(new THREE.TorusGeometry(r + 0.025, 0.03, 6, 18), x, DECK_Y + dy + k * 0.055, z, Math.PI / 2 + (luck(i + k, 14) - 0.5) * 0.1, 0, 0, '#E3C88E', 0.85 + 0.2 * luck(i + k, 15)));
    if (i % 2 === 0) wood.push(placed(new RoundedBoxGeometry(halfAt(z) * 2 + 0.5, 0.22, 0.2, 1, 0.03), 0, DECK_Y - 0.42, z, 0, 0, 0, '#8A6038', 0.85));
  }
  // Rope from post to post down each side, open at the berth and at the shore.
  for (let i = 0; i + 2 < PILES.length; i++) {
    const a = PILES[i], b = PILES[i + 2];
    if (a.x > 0 && a.z < 409) continue;
    if (Math.abs(a.x) !== Math.abs(b.x)) continue;
    const y0 = DECK_Y + a.up - 0.18, y1 = DECK_Y + b.up - 0.18, sag = 0.28 + 0.12 * luck(i, 16);
    const curve = new THREE.CatmullRomCurve3(Array.from({ length: 7 }, (_, k) => { const t = k / 6; return new THREE.Vector3(a.x + (b.x - a.x) * t, y0 + (y1 - y0) * t - sag * 4 * t * (1 - t), a.z + (b.z - a.z) * t); }));
    rope.push(placed(new THREE.TubeGeometry(curve, 16, 0.032, 7), 0, 0, 0, 0, 0, 0, '#E3C88E', 0.95));
  }
  // The lamps' arms.
  await rest();
  for (const { x, y, z } of LAMPS) {
    const px = x + Math.sign(x) * 0.3;
    wood.push(placed(new THREE.CylinderGeometry(0.055, 0.075, 1.9, 10), px, y - 0.55, z, 0, 0, 0, '#7E5A3A', 0.9));
    wood.push(placed(new RoundedBoxGeometry(0.62, 0.07, 0.07, 1, 0.015), px - Math.sign(x) * 0.26, y + 0.34, z, 0, 0, 0, '#7E5A3A', 0.95));
    for (const [dy, r, h] of [[0.2, 0.13, 0.05], [-0.17, 0.12, 0.05]]) iron.push(placed(new THREE.CylinderGeometry(r * (dy > 0 ? 0.6 : 1), r, h, 10), x, y + dy, z, 0, 0, 0, '#D79A3C', 1));
    iron.push(placed(new THREE.ConeGeometry(0.12, 0.12, 10), x, y + 0.27, z, 0, 0, 0, '#D79A3C', 1));
    for (let k = 0; k < 4; k++) { const a = (k / 4) * Math.PI * 2 + 0.4; iron.push(placed(new THREE.CylinderGeometry(0.011, 0.011, 0.36, 5), x + Math.cos(a) * 0.1, y + 0.01, z + Math.sin(a) * 0.1, 0, 0, 0, '#D79A3C', 1)); }
  }
  await rest();
  // The bell's post, its arm out over the planks, and the brace under it.
  {
    const { x, y, z } = BELL, post = PILES[0].x, top = y + 0.16;
    wood.push(placed(new RoundedBoxGeometry(0.15, top - DECK_Y - 0.4, 0.15, 1, 0.02), post, (top + DECK_Y + 0.4) / 2, z, 0, 0, 0, '#7E5A3A', 0.95));
    wood.push(placed(new RoundedBoxGeometry(1.02, 0.12, 0.12, 1, 0.02), post + 0.42, y + 0.1, z, 0, 0, 0, '#7E5A3A', 1));
    wood.push(placed(new RoundedBoxGeometry(0.56, 0.08, 0.08, 1, 0.015), post + 0.26, y - 0.12, z, 0, 0, 0.8, '#7E5A3A', 0.9));
    iron.push(placed(new THREE.CylinderGeometry(0.012, 0.012, 0.09, 6), x, y + 0.02, z, 0, 0, 0, '#5B5148', 1));
  }
  const join = (list: THREE.BufferGeometry[]) => { const g = mergeGeometries(list); for (const l of list) l.dispose(); return weld(g); };
  const all = { wood: join(wood), rope: join(rope), iron: join(iron) };
  await rest();
  return all;
}

/** Boxes of it in the sea's frame: middle and half sizes. */
export const dockSolids = Object.freeze([
  { at: [0, DECK_Y - 0.25, (SEA_Z + SHORE_Z) / 2], half: [HALF + 0.05, 0.25, (SHORE_Z - SEA_Z) / 2] },
  { at: [0, DECK_Y - 0.25, SEA_Z + END.long / 2], half: [END.half + 0.05, 0.25, END.long / 2] },
] as const);
/** Whether its planks bear anybody yet: they come with the ship's own chunk, a moment after the land they stand on (Cove.tsx). */
export const planks = { up: false };
/** How high its deck is over a place of the sea's frame, world y, or null beside it. */
export const plankAt = (x: number, z: number) => (dockSolids.some(({ at, half }) => Math.abs(x - at[0]) < half[0] && Math.abs(z - at[2]) < half[2]) ? DECK_Y : null);
/** What the ship is kept off, in the same frame. */
export const dockStand = Object.freeze({ x: 0, z: (SEA_Z + SHORE_Z) / 2, half: [HALF + 0.3, (SHORE_Z - SEA_Z) / 2] as const });
export const dockEnd = Object.freeze({ x: 0, z: SEA_Z + END.long / 2, half: [END.half + 0.25, END.long / 2] as const });
