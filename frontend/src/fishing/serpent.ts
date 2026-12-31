// serpent.ts: the Tidewyrm's body as numbers and a mesh: a spine that swims, rears over its angler and slides under again, and
// the hide drawn over it every frame (its picture: scripts/art/sculpt/hide.py). Metres, in the world. Its head is a model.
import * as THREE from 'three';

/** How much larger than its numbers below it is drawn. */
export const BIG = 2.1;
export const BONES = 44, STEP = 0.52 * BIG; // the spine's joints, metres apart
/** Rings of the hide to a joint, points round a ring, and how the hide's picture lies: its length along the body, and how much of its width is skin (the rest is fin). */
const FINE = 4, ROUND = 24, HIDE_M = 7, SKIN = 0.82;
const RINGS = (BONES - 1) * FINE + 1;
/** The fins: where each stands round the body, its height in body widths, and the joints it runs between. */
const FINS = [{ up: 1, side: 0, tall: 0.95, from: 5, to: 42 }, { up: -0.25, side: 1, tall: 0.62, from: 4, to: 34 }, { up: -0.25, side: -1, tall: 0.62, from: 4, to: 34 }] as const;
const ACROSS = 4, RING = ROUND + 1 + FINS.length * ACROSS;
const smooth = (t: number) => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };

/** How thick it is at joint `i`, metres from the spine: a neck that fills the skull, a deep chest, a long tail. */
export const girth = (i: number) => BIG * (0.62 + 0.30 * smooth(i / 9)) * (1 - 0.95 * smooth((i - 13) / (BONES - 14)));

interface Swim { x: number; z: number; face: number; dx: number; dz: number; time: number; rear: number; sunk: number; speed: number }
/**
 * Where its joints are: `out` is BONES vectors. The head is at (x, z) by the sea's `face`, the body trailing away along
 * (dx, dz) from its angler. `rear` 0 to 1 lifts the neck out of the water and leans it over them; `sunk` metres takes
 * the whole of it under; `speed` is how hard it swims.
 */
export function poseSpine(out: THREE.Vector3[], { x, z, face, dx, dz, time, rear, sunk, speed }: Swim) {
  const beat = time * (1.6 + speed);
  for (let i = 0; i < BONES; i++) {
    const back = i * STEP, u = i / (BONES - 1);
    const neck = 1 - smooth(i / 15), lift = rear * neck;
    const bend = Math.sin(beat - i * 0.3) * BIG * (0.4 + 1.5 * u) * (1 - 0.8 * lift);
    const hump = Math.sin(beat * 0.8 - i * 0.42) * 1.05 * BIG - 0.7;
    // Reared, the neck stands in an S: back from the water, then forward over the angler.
    const lean = BIG * rear * (Math.sin(Math.min(1, i / 15) * Math.PI) * 2.2 - 3.4 * smooth(1 - i / 7));
    const along = back * (1 - 0.72 * lift) + lean;
    out[i].set(x + dx * along - dz * bend, face + hump * (1 - lift) + 5.6 * BIG * lift - sunk * (1 - 0.15 * u), z + dz * along + dx * bend);
  }
  return out;
}

/** The hide's mesh, to be wrapped round a spine: RINGS rings, each once round the body and then across every fin. */
export function skinGeometry() {
  const g = new THREE.BufferGeometry(), uv = new Float32Array(RINGS * RING * 2), index: number[] = [];
  for (let r = 0; r < RINGS; r++) {
    const at = r * RING, v = (r / FINE) * STEP / HIDE_M;
    for (let j = 0; j <= ROUND; j++) uv.set([(j / ROUND) * (SKIN - 0.004), v], (at + j) * 2);
    for (let f = 0; f < FINS.length; f++) for (let k = 0; k < ACROSS; k++) uv.set([SKIN + 0.006 + (1 - SKIN - 0.012) * (k / (ACROSS - 1)), v], (at + ROUND + 1 + f * ACROSS + k) * 2);
    if (r + 1 === RINGS) break;
    const strip = (a: number) => index.push(a, a + 1, a + RING, a + 1, a + RING + 1, a + RING);
    for (let j = 0; j < ROUND; j++) strip(at + j);
    for (let f = 0; f < FINS.length; f++) for (let k = 0; k + 1 < ACROSS; k++) strip(at + ROUND + 1 + f * ACROSS + k);
  }
  for (const name of ['position', 'normal']) g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(RINGS * RING * 3), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(index);
  return g;
}

const _s = new THREE.Vector3(), _t = new THREE.Vector3(), _r = new THREE.Vector3(), _u = new THREE.Vector3();
const AXES = ['x', 'y', 'z'] as const;
/** Draw the hide over a posed spine that trails away along (dx, dz); one that `winds` lies level by its own way at each joint. Its fins ripple with `time`. */
export function wrapSkin(g: THREE.BufferGeometry, spine: readonly THREE.Vector3[], dx: number, dz: number, time = 0, winds = false) {
  const p = g.getAttribute('position').array, n = g.getAttribute('normal').array;
  for (let ring = 0; ring < RINGS; ring++) {
    const joint = ring / FINE, i = Math.min(BONES - 2, Math.floor(joint)), k = joint - i, kk = k * k;
    const a = spine[Math.max(0, i - 1)]!, b = spine[i]!, c = spine[i + 1]!, d = spine[Math.min(BONES - 1, i + 2)]!;
    for (const e of AXES) { // a smooth curve through the joints, and which way it runs
      const A = a[e], B = b[e], C = c[e], D = d[e];
      _s[e] = 0.5 * (2 * B + (C - A) * k + (2 * A - 5 * B + 4 * C - D) * kk + (3 * B - A - 3 * C + D) * kk * k);
      _t[e] = C - A + 2 * (2 * A - 5 * B + 4 * C - D) * k + 3 * (3 * B - A - 3 * C + D) * kk;
    }
    _t.normalize();
    // Its side is square to the way it trails, so a neck that stands straight up doesn't spin about itself.
    const sx = winds ? dx * 0.12 + _t.x : dx, sz = winds ? dz * 0.12 + _t.z : dz;
    _r.set(sz, 0, -sx).addScaledVector(_t, -(sz * _t.x - sx * _t.z)).normalize();
    _u.crossVectors(_t, _r);
    const wide = girth(joint);
    let q = ring * RING * 3;
    for (let j = 0; j <= ROUND; j++, q += 3) {
      const w = (j / ROUND) * Math.PI * 2, side = Math.sin(w), up = -Math.cos(w); // from the belly, over the back
      for (let m = 0; m < 3; m++) {
        const e = AXES[m]!, out = _r[e] * side + _u[e] * up;
        n[q + m] = out; p[q + m] = _s[e] + out * wide;
      }
    }
    for (const fin of FINS) {
      const l = Math.hypot(fin.up, fin.side), up = fin.up / l, side = fin.side / l;
      const tall = BIG * fin.tall * smooth((joint - fin.from) / 5) * smooth((fin.to - joint) / 9) * (0.82 + 0.18 * Math.cos(ring * 2.3)), sway = Math.sin(time * 2.6 - joint * 0.55) * 0.28;
      for (let c2 = 0; c2 < ACROSS; c2++, q += 3) {
        const h = c2 / (ACROSS - 1), far = wide * 0.96 + tall * h, lean = sway * tall * h * h;
        for (let m = 0; m < 3; m++) {
          const e = AXES[m]!, across = _r[e] * up - _u[e] * side;
          p[q + m] = _s[e] + (_r[e] * side + _u[e] * up) * far + across * lean + _t[e] * tall * h * 0.35;
          n[q + m] = across;
        }
      }
    }
  }
  g.getAttribute('position').needsUpdate = true;
  g.getAttribute('normal').needsUpdate = true;
}
