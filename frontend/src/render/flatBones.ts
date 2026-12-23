// flatBones.ts: a crowd's bones, placed without three's walk over the scene. three keeps each bone as an object with two matrices, an
// Euler angle and a callback, walks them all once a frame and again for whatever asks where a hand is, and then multiplies them all once
// more for the skin. Here a body's bones are one array: one pass from the hips out places each, swings the loose ones (springBones.ts) on
// the way, and writes the skin's matrices, in the body's own space, so that a body that moves without changing its pose costs nothing.
// The bones stay where they were for those who read them now and then: `getWorldPosition` works a place out from the turns when asked,
// though a loose bone is then where its clip has it.
import { DetachedBindMode, type Matrix4, type Object3D, type Skeleton, type SkinnedMesh } from 'three';
import type { Spring } from './springBones.ts';

/** One of these for each skeleton: which of the bones are its, how each undoes its bind, and what the skin gets. */
interface Skin { skeleton: Skeleton; at: Int16Array; undo: Float32Array; out: Float32Array; fresh: boolean }

const MAX_STEP = 1 / 60;
/** A bone's frame: three columns of its turn, then its place. */
const F = 12;

const holders = new WeakMap<Skeleton, FlatBones>();
/** The bones `skeleton` hangs on, where they are placed this way. */
export const flatBonesOf = (skeleton: Skeleton): FlatBones | undefined => holders.get(skeleton);

export class FlatBones {
  private readonly bones: Object3D[] = [];
  private readonly up: Int16Array;
  /** Where each is in the space of whatever `top` hangs in. */
  private readonly at: Float32Array;
  private readonly loose: (Spring | null)[];
  private readonly skins: Skin[];

  /** `top` holds the bones and nothing that is drawn; its skins are drawn beside it, with no place of their own. */
  constructor(top: Object3D, skeletons: Iterable<Skeleton>, springs: readonly Spring[]) {
    const up: number[] = [];
    const walk = (o: Object3D, from: number) => {
      const i = this.bones.push(o) - 1;
      up.push(from);
      // Nobody reads a monster's bone as Euler angles: they cost more to keep than its whole pose.
      (o.quaternion as unknown as { _onChange(on: () => void): void })._onChange(() => {});
      for (const c of o.children) walk(c, i);
    };
    walk(top, -1);
    this.up = Int16Array.from(up);
    this.at = new Float32Array(this.bones.length * F);
    this.loose = this.bones.map((b) => springs.find((s) => s.bone === b) ?? null);
    top.updateMatrixWorld = () => {};
    this.skins = [...skeletons].map((skeleton) => {
      const n = skeleton.bones.length, undo = new Float32Array(n * F), out = new Float32Array(n * 16);
      skeleton.boneInverses.forEach(({ elements: e }, i) => { for (let c = 0; c < 4; c++) for (let r = 0; r < 3; r++) undo[i * F + c * 3 + r] = e[c * 4 + r]; });
      for (let i = 0; i < n; i++) out[i * 16 + 15] = 1;
      const skin: Skin = { skeleton, at: Int16Array.from(skeleton.bones, (b) => this.bones.indexOf(b)), undo, out, fresh: true };
      // three asks once a frame for each skeleton it draws. What did not move is not sent to the graphics card again.
      skeleton.update = () => {
        if (!skin.fresh) return;
        skin.fresh = false;
        skeleton.boneMatrices!.set(out);
        if (skeleton.boneTexture) skeleton.boneTexture.needsUpdate = true;
      };
      holders.set(skeleton, this);
      return skin;
    });
    this.place(null, 0);
  }

  /** Bind `mesh`, which stands where the bones' top does, to one of these skeletons: its skin comes in its own space. */
  static wear(mesh: SkinnedMesh, skeleton: Skeleton, bindMatrix: Matrix4) {
    if (flatBonesOf(skeleton)) mesh.bindMode = DetachedBindMode;
    mesh.bind(skeleton, bindMatrix);
  }

  /** Into `out`: where bone `i` of `skeleton` stands in the world, for a body whose own place is `body`. */
  worldOf(skeleton: Skeleton, i: number, body: Matrix4, out: Matrix4): Matrix4 {
    const b = this.skins.find((s) => s.skeleton === skeleton)!.at[i] * F, { at } = this;
    return out.set(at[b], at[b + 3], at[b + 6], at[b + 9], at[b + 1], at[b + 4], at[b + 7], at[b + 10], at[b + 2], at[b + 5], at[b + 8], at[b + 11], 0, 0, 0, 1).premultiply(body);
  }

  /** Place every bone by its turn. With the body's place in the `world`, its loose ones swing on by `dt` seconds, `weight` of the way. */
  place(world: Matrix4 | null, dt: number, weight = 1): void {
    const { bones, up, at: L, loose } = this;
    for (let i = 0, o = 0; i < bones.length; i++, o += F) {
      const { quaternion: q, position: p, scale: s } = bones[i];
      const x = q.x, y = q.y, z = q.z, w = q.w, x2 = x + x, y2 = y + y, z2 = z + z;
      const xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2, wx = w * x2, wy = w * y2, wz = w * z2, sx = s.x, sy = s.y, sz = s.z;
      const a0 = (1 - yy - zz) * sx, a1 = (xy + wz) * sx, a2 = (xz - wy) * sx, b0 = (xy - wz) * sy, b1 = (1 - xx - zz) * sy, b2 = (yz + wx) * sy, c0 = (xz + wy) * sz, c1 = (yz - wx) * sz, c2 = (1 - xx - yy) * sz;
      const u = up[i] * F;
      if (u < 0) {
        L[o] = a0; L[o + 1] = a1; L[o + 2] = a2; L[o + 3] = b0; L[o + 4] = b1; L[o + 5] = b2; L[o + 6] = c0; L[o + 7] = c1; L[o + 8] = c2;
        L[o + 9] = p.x; L[o + 10] = p.y; L[o + 11] = p.z;
        continue;
      }
      const A0 = L[u], A1 = L[u + 1], A2 = L[u + 2], B0 = L[u + 3], B1 = L[u + 4], B2 = L[u + 5], C0 = L[u + 6], C1 = L[u + 7], C2 = L[u + 8], px = p.x, py = p.y, pz = p.z;
      L[o] = A0 * a0 + B0 * a1 + C0 * a2; L[o + 1] = A1 * a0 + B1 * a1 + C1 * a2; L[o + 2] = A2 * a0 + B2 * a1 + C2 * a2;
      L[o + 3] = A0 * b0 + B0 * b1 + C0 * b2; L[o + 4] = A1 * b0 + B1 * b1 + C1 * b2; L[o + 5] = A2 * b0 + B2 * b1 + C2 * b2;
      L[o + 6] = A0 * c0 + B0 * c1 + C0 * c2; L[o + 7] = A1 * c0 + B1 * c1 + C1 * c2; L[o + 8] = A2 * c0 + B2 * c1 + C2 * c2;
      L[o + 9] = A0 * px + B0 * py + C0 * pz + L[u + 9]; L[o + 10] = A1 * px + B1 * py + C1 * pz + L[u + 10]; L[o + 11] = A2 * px + B2 * py + C2 * pz + L[u + 11];
      const spring = world && loose[i];
      if (spring) swing(spring, L, o, world.elements, dt, weight);
    }
    for (const skin of this.skins) { skin.fresh = true; skinned(skin, L); }
  }
}

/** Each bone's frame after its bind is undone, as the skin's four columns. */
function skinned({ at, undo: U, out }: Skin, L: Float32Array): void {
  for (let i = 0, u = 0, o = 0; i < at.length; i++, u += F, o += 16) {
    const b = at[i] * F, A0 = L[b], A1 = L[b + 1], A2 = L[b + 2], B0 = L[b + 3], B1 = L[b + 4], B2 = L[b + 5], C0 = L[b + 6], C1 = L[b + 7], C2 = L[b + 8];
    for (let c = 0; c < 4; c++) {
      const x = U[u + c * 3], y = U[u + c * 3 + 1], z = U[u + c * 3 + 2], k = o + c * 4;
      out[k] = A0 * x + B0 * y + C0 * z; out[k + 1] = A1 * x + B1 * y + C1 * z; out[k + 2] = A2 * x + B2 * y + C2 * z;
    }
    out[o + 12] += L[b + 9]; out[o + 13] += L[b + 10]; out[o + 14] += L[b + 11];
  }
}

/** One loose bone, as springBones.ts steps it: its tip hangs behind on a spring in the world, and the bone turns to it. */
function swing(s: Spring, L: Float32Array, o: number, W: ArrayLike<number>, dt: number, weight: number): void {
  const { p, v, tip } = s, steps = Math.min(3, Math.max(1, Math.ceil(dt / MAX_STEP))), h = Math.min(dt / steps, MAX_STEP);
  const lx = L[o + 9], ly = L[o + 10], lz = L[o + 11];
  const mx = W[0] * lx + W[4] * ly + W[8] * lz + W[12], my = W[1] * lx + W[5] * ly + W[9] * lz + W[13], mz = W[2] * lx + W[6] * ly + W[10] * lz + W[14];
  // To its tip, in the body's space and in the world's.
  const rx = L[o] * tip.x + L[o + 3] * tip.y + L[o + 6] * tip.z, ry = L[o + 1] * tip.x + L[o + 4] * tip.y + L[o + 7] * tip.z, rz = L[o + 2] * tip.x + L[o + 5] * tip.y + L[o + 8] * tip.z;
  const wx = W[0] * rx + W[4] * ry + W[8] * rz, wy = W[1] * rx + W[5] * ry + W[9] * rz, wz = W[2] * rx + W[6] * ry + W[10] * rz, len = Math.sqrt(wx * wx + wy * wy + wz * wz);
  const tx = mx + wx, ty = my + wy, tz = mz + wz;
  if (!s.awake || (p.x - tx) ** 2 + (p.y - ty) ** 2 + (p.z - tz) ** 2 > 9 * len * len + 1) { p.set(tx, ty, tz); v.set(0, 0, 0); s.awake = true; }
  for (let n = 0; n < steps && h > 0; n++) {
    v.x += ((tx - p.x) * s.k - v.x * s.c) * h; v.y += ((ty - p.y) * s.k - v.y * s.c - s.g) * h; v.z += ((tz - p.z) * s.k - v.z * s.c) * h;
    p.x += v.x * h; p.y += v.y * h; p.z += v.z * h;
  }
  let dx = p.x - mx, dy = p.y - my, dz = p.z - mz;
  const far = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (far < 1e-5 || len < 1e-5) return;
  const k = len / far; // a joint swings, it never stretches
  p.set(mx + dx * k, my + dy * k, mz + dz * k);
  // Back into the body's space, where the bone turns from the one way to the other.
  const ex = W[0] * dx + W[1] * dy + W[2] * dz, ey = W[4] * dx + W[5] * dy + W[6] * dz, ez = W[8] * dx + W[9] * dy + W[10] * dz, e = 1 / Math.sqrt(ex * ex + ey * ey + ez * ez), r = 1 / Math.sqrt(rx * rx + ry * ry + rz * rz);
  dx = ex * e; dy = ey * e; dz = ez * e;
  const fx = rx * r, fy = ry * r, fz = rz * r, c = fx * dx + fy * dy + fz * dz;
  if (c < -0.9999) return;
  let qx = (fy * dz - fz * dy) * weight, qy = (fz * dx - fx * dz) * weight, qz = (fx * dy - fy * dx) * weight, qw = (1 + c) * weight + Math.sqrt(2 * (1 + c)) * (1 - weight);
  const q = 1 / Math.sqrt(qx * qx + qy * qy + qz * qz + qw * qw);
  qx *= q; qy *= q; qz *= q; qw *= q;
  for (let i = o; i < o + 9; i += 3) {
    const x = L[i], y = L[i + 1], z = L[i + 2], ax = 2 * (qy * z - qz * y), ay = 2 * (qz * x - qx * z), az = 2 * (qx * y - qy * x);
    L[i] = x + qw * ax + qy * az - qz * ay; L[i + 1] = y + qw * ay + qz * ax - qx * az; L[i + 2] = z + qw * az + qx * ay - qy * ax;
  }
}
