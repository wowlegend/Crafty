// skull.ts — the face of Skull Rock: brow, cheeks and the two great sockets, carved over the cliff so that it is a skull from as
// far off as it can be seen. Clay: a field of round shapes run together and cut into, then skinned. In the island's own frame:
// x across, y over the sea, z toward home. The mouth is left open for the gate (props JawGate) and the cave (cave.ts).
import * as THREE from 'three';
import { CAVE_FLOOR, CHAMBER } from './cave.ts';

type P = readonly [number, number, number];
const { hypot, min, max, abs, sin } = Math;
const smin = (a: number, b: number, k: number) => { const h = max(0, k - abs(a - b)) / k; return min(a, b) - h * h * k * 0.25; };
const smax = (a: number, b: number, k: number) => -smin(-a, -b, k);
const egg = (x: number, y: number, z: number, [cx, cy, cz]: P, [rx, ry, rz]: P) => {
  const a = (x - cx) / rx, b = (y - cy) / ry, c = (z - cz) / rz, k = hypot(a, b, c), g = hypot(a / rx, b / ry, c / rz);
  return g < 1e-6 ? -min(rx, ry, rz) : (k * (k - 1)) / g;
};
const rod = (x: number, y: number, z: number, a: P, b: P, r0: number, r1: number) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  const t = max(0, min(1, ((x - a[0]) * dx + (y - a[1]) * dy + (z - a[2]) * dz) / (dx * dx + dy * dy + dz * dz)));
  return hypot(x - a[0] - dx * t, y - a[1] - dy * t, z - a[2] - dz * t) - (r0 + (r1 - r0) * t);
};
const lump = (x: number, y: number, z: number, k: number) => sin(x * 0.9 + k) * sin(y * 0.8 + k * 1.7) * sin(z * 1.0 - k) + 0.45 * sin(x * 2.3 - k) * sin(y * 2.1 + k) * sin(z * 2.5 + k * 2);

/** Where the sockets are and how deep the dark goes; the lamps stand at their backs (places.ts eyes). */
const SOCKET: P = [7.3, 21.6, 11.6], SOCKET_R: P = [4.1, 4, 9];

const BACK_Z = 0.8;

function field(px: number, y: number, z: number) {
  const x = abs(px);
  let d = egg(x, y, z, [0, 24.2, 3.4], [15, 10.6, 10.8]);
  d = smin(d, egg(x, y, z, [0, 18.2, 5.6], [8.8, 5.6, 8.6]), 3);
  d = smin(d, rod(x, y, z, [2.2, 25.9, 14], [11.6, 25.2, 9.4], 1.5, 1.7), 1.8); // the brow
  d = smin(d, rod(x, y, z, [4.6, 16.6, 12.4], [12.6, 18.2, 7.8], 1.55, 1.8), 1.8); // the cheekbone
  d = smin(d, rod(x, y, z, [5.6, 17, 11.6], [5.9, 11.4, 11.2], 1.7, 1.5), 1.6); // the jaw, down to the ledge
  // Cut: the sockets, a little raised toward the temples, the nose, the temples themselves, and the mouth.
  const tilt = (x - SOCKET[0]) * 0.16;
  d = smax(d, -egg(x, y - tilt, z, SOCKET, SOCKET_R), 1);
  d = smax(d, -max(rod(x, y, 0, [0.5, 23.4, 0], [1.35, 20.7, 0], 0.55, 1.15), 9.5 - z), 0.5);
  d = smax(d, -egg(x, y, z, [15.4, 20.8, 11], [3, 4.4, 5]), 2);
  d = smax(d, -max(x - 3.9, y - 18.3), 1.2);
  // And the chamber behind it (cave.ts), whose walls are the rock's own.
  d = smax(d, -egg(x, y, z, [CHAMBER.u, CAVE_FLOOR, CHAMBER.v], [CHAMBER.across + 0.9, CHAMBER.high + 0.9, CHAMBER.deep + 0.9]), 0.4);
  // Its back, over the crown of the rock: a brow of bone to stop at for whoever has climbed up there. Open, it could be walked
  // into, and nothing of it was seen from behind.
  d = smax(d, BACK_Z - z, 1.6);
  const seam = max(0, 1 - abs(sin(px * 0.34 + 0.9 * sin(y * 0.55) + 0.4)) * 9) * max(0, min(1, (y - 26) / 3));
  return d + 0.16 * lump(px, y, z, 1) + 0.05 * lump(px * 3, y * 3, z * 3, 4) + 0.22 * seam;
}

const LO: P = [-17, 10.6, -1], HI: P = [17, 36, 17.5];

/** Places worked out before it stops for breath: about three milliseconds. */
const BREATH = 1000;

/** The face as a mesh of cells `cell` metres wide, with `color` baked in: pale bone, dark where the light does not reach. In slices:
 *  whole, it is a third of a second. */
function* build(cell: number): Generator<void, THREE.BufferGeometry> {
  let worked = 0;
  const n = [0, 1, 2].map((i) => Math.ceil((HI[i] - LO[i]) / cell) + 1), at = (i: number, j: number, k: number) => i + n[0] * (j + n[1] * k);
  const f = new Float32Array(n[0] * n[1] * n[2]);
  for (let k = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) {
    for (let i = 0; i < n[0]; i++) f[at(i, j, k)] = field(LO[0] + i * cell, LO[1] + j * cell, LO[2] + k * cell);
    if ((worked += n[0]) > BREATH) { worked = 0; yield; }
  }
  const slot = new Int32Array(f.length).fill(-1), pos: number[] = [], index: number[] = [];
  const corners = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
  const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  for (let k = 0; k < n[2] - 1; k++) for (let j = 0; j < n[1] - 1; j++) for (let i = 0; i < n[0] - 1; i++) {
    if (++worked > BREATH / 2) { worked = 0; yield; }
    const v = corners.map(([a, b, c]) => f[at(i + a, j + b, k + c)]);
    let x = 0, y = 0, z = 0, m = 0;
    for (const [a, b] of edges) {
      if (v[a] < 0 === v[b] < 0) continue;
      const t = v[a] / (v[a] - v[b]), p = corners[a], q = corners[b];
      x += p[0] + (q[0] - p[0]) * t; y += p[1] + (q[1] - p[1]) * t; z += p[2] + (q[2] - p[2]) * t; m++;
    }
    if (!m) continue;
    slot[at(i, j, k)] = pos.length / 3;
    pos.push(LO[0] + (i + x / m) * cell, LO[1] + (j + y / m) * cell, LO[2] + (k + z / m) * cell);
  }
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) index.push(a, c, b, a, d, c); else index.push(a, b, c, a, c, d);
  };
  for (let k = 1; k < n[2] - 1; k++, yield) for (let j = 1; j < n[1] - 1; j++) for (let i = 1; i < n[0] - 1; i++) {
    const s = f[at(i, j, k)] < 0;
    if (s !== f[at(i + 1, j, k)] < 0) quad(slot[at(i, j - 1, k - 1)], slot[at(i, j, k - 1)], slot[at(i, j, k)], slot[at(i, j - 1, k)], !s);
    if (s !== f[at(i, j + 1, k)] < 0) quad(slot[at(i - 1, j, k - 1)], slot[at(i - 1, j, k)], slot[at(i, j, k)], slot[at(i, j, k - 1)], !s);
    if (s !== f[at(i, j, k + 1)] < 0) quad(slot[at(i - 1, j - 1, k)], slot[at(i, j - 1, k)], slot[at(i, j, k)], slot[at(i - 1, j, k)], !s);
  }
  const g = new THREE.BufferGeometry(), count = pos.length / 3, nor = new Float32Array(pos.length), col = new Float32Array(pos.length);
  const bone = new THREE.Color('#F2E6C8'), deep = new THREE.Color('#3B2F2A'), stain = new THREE.Color('#A8946C'), moss = new THREE.Color('#7F9A54'), c = new THREE.Color();
  const e = cell * 0.4, u = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    if ((worked += 8) > BREATH) { worked = 0; yield; }
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    u.set(field(x + e, y, z) - field(x - e, y, z), field(x, y + e, z) - field(x, y - e, z), field(x, y, z + e) - field(x, y, z - e)).normalize().toArray(nor, i * 3);
    // How open a place is: how fast the clay falls away from it, two metres out.
    const open = max(0, min(1, (field(x + u.x * 2, y + u.y * 2, z + u.z * 2) / 2 - 0.1) / 0.8));
    const nose = max(0, min(1, (0.5 - rod(abs(x), y, 0, [0.5, 23.4, 0], [1.35, 20.7, 0], 0.55, 1.15)) / 0.8)) * max(0, min(1, (13.6 - z) / 2));
    const hole = max(0, min(1, 1.25 - hypot((abs(x) - SOCKET[0]) / SOCKET_R[0], (y - SOCKET[1]) / SOCKET_R[1]))) * max(0, min(1, (13.4 - z) / 4));
    c.copy(stain).lerp(bone, min(1, 0.2 + open));
    c.lerp(stain, 0.5 * max(0, 1 - abs(sin(x * 1.7 + sin(y * 0.3)) * 3)) * max(0, min(1, (19 - y) / 4)));
    c.lerp(moss, max(0, min(1, (y - 32.2 + 0.8 * sin(x * 0.9)) / 1.8)) * 0.8);
    c.lerp(deep, max(0, min(1, hole * 2.4 + nose)));
    c.toArray(col, i * 3);
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(index);
  return g;
}

/** One made once and kept: `slice` works a little more of it and says whether it is done, `whole` finishes it now. */
function kept(cell: number) {
  const work = build(cell);
  let made: THREE.BufferGeometry | null = null;
  const slice = () => { if (!made) { const step = work.next(); if (step.done) made = step.value; } return !!made; };
  return { slice, whole(): THREE.BufferGeometry { while (!slice()); return made!; } };
}
/** The face as it is drawn, and as it is walked into. */
export const face = kept(0.5), solid = kept(1);
/** Both, for whoever makes them before anybody is near (pieces.tsx makeShapesAhead). */
export const skullShapes = [face.slice, solid.slice];
