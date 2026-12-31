// turf.ts: the grass and the flowers of the garden the Wanderer carries, for whoever is up there: blades in tufts over its breast and its hips, as leaves of its own trees' material
// (garden.ts). From the ground its turf is painted (look.ts). PURE and seeded: a helper runs it.
import { grown, hex, lerp, mix3, norm, Tree, BARK, type V3 } from '../trees/growTree.ts';
import { LAYER } from '../trees/leafLayers.ts';
import { BONES, type Bone, type sculpt } from './sculpt.ts';

const DEEP = hex('#5F8A24'), BODY = hex('#86AE33'), TIP = hex('#D3DE72'), HEART = hex('#FFC93A');
const PETALS = ['#FFFFFF', '#FFF3C4', '#F48FC0', '#8FA2FF', '#FFFFFF', '#F7B733', '#C98BF0'].map(hex);
/** Where it grows on each: the middle's place before the bone, half its width and its length, tufts and flowers, all in the bone's own space. */
const BEDS: Readonly<Partial<Record<Bone, readonly [cz: number, rx: number, rz: number, tufts: number, flowers: number]>>> = { chest: [-3, 17.6, 15.6, 5200, 620], pelvis: [1, 10, 10, 1300, 150] };

const CELL = 0.22, REACH = 20, SIDE = Math.ceil((REACH * 2) / CELL) + 1;
/** How high a bone's own land stands over (x, z) as it is drawn, in its space, or null where there is none: a grid of it. (What the stones are run together from lies up to a metre under it.) */
export function lie({ place, told }: ReturnType<typeof sculpt>, bone: Bone) {
  const high = new Float32Array(SIDE * SIDE).fill(-99), own = BONES.indexOf(bone);
  for (let i = 0; i < place.length; i += 9) {
    if (told[(i / 3) * 4] !== own) continue;
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = place.subarray(i, i + 9) as unknown as [number, number, number, number, number, number, number, number, number], d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    if (Math.abs(d) < 1e-6) continue;
    const cell = (v: number) => Math.min(SIDE - 1, Math.max(0, (v + REACH) / CELL));
    for (let gz = Math.ceil(cell(Math.min(az, bz, cz))); gz <= cell(Math.max(az, bz, cz)); gz++) for (let gx = Math.ceil(cell(Math.min(ax, bx, cx))); gx <= cell(Math.max(ax, bx, cx)); gx++) {
      const x = gx * CELL - REACH, z = gz * CELL - REACH, u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;
      if (u > -0.01 && v > -0.01 && u + v < 1.01) high[gz * SIDE + gx] = Math.max(high[gz * SIDE + gx]!, u * ay + v * by + (1 - u - v) * cy);
    }
  }
  return (x: number, z: number) => {
    const fx = (x + REACH) / CELL, fz = (z + REACH) / CELL, gx = Math.floor(fx), gz = Math.floor(fz), at = (i: number, k: number) => high[(gz + k) * SIDE + gx + i] ?? -99, u = fx - gx, v = fz - gz;
    const y = lerp(lerp(at(0, 0), at(1, 0), u), lerp(at(0, 1), at(1, 1), u), v);
    return Math.min(at(0, 0), at(1, 0), at(0, 1), at(1, 1)) < -90 ? null : y;
  };
}

export function turf(bone: 'chest' | 'pelvis', drawn: ReturnType<typeof sculpt>) {
  const [cz, rx, rz, tufts, flowers] = BEDS[bone]!, topOf = lie(drawn, bone);
  return grown(() => {
    const t = new Tree(0, 77 + bone.length, BARK.oak), { m, r } = t, skin = LAYER.barkSmooth;
    t.H = 1e6;
    /** A place on the turf, thick in some spots and thin in others, or null at its edge. */
    const spot = (): V3 | null => {
      const a = r() * Math.PI * 2, q = Math.sqrt(r()), x = Math.cos(a) * rx * q, z = cz + Math.sin(a) * rz * q, y = topOf(x, z);
      const e = 0.3, dx = topOf(x + e, z), dz = topOf(x, z + e);
      return y === null || dx === null || dz === null || Math.abs(dx - y) + Math.abs(dz - y) > 0.95 ? null : [x, y - 0.03, z];
    };
    const blade = (at: V3, a: number, high: number, wide: number, lean: number, shade: number) => {
      const o = [Math.cos(a), 0, Math.sin(a)], w = [-o[2]! * wide, 0, o[0]! * wide], ph = r(), n = norm([o[0]! * 0.25, 1, o[2]! * 0.25]);
      const put = (u: number, side: number, c: V3, ao: number) => m.vert([at[0]! + o[0]! * lean * u * u + w[0]! * side, at[1]! + high * u, at[2]! + o[2]! * lean * u * u + w[2]! * side], n, 0.5, 0.5, mix3(c, DEEP, shade), ao, [0, u * u * 0.5, u * 0.35, ph], skin, 1, 1);
      const first = put(0, -1, BODY, 0.75); put(0, 1, BODY, 0.75); put(1, 0, TIP, 1);
      m.i.push(first, first + 1, first + 2);
    };
    for (let i = 0; i < tufts; i++) {
      const at = spot(); if (!at) continue;
      const lush = 0.5 + 0.5 * Math.sin(at[0]! * 0.9 + Math.sin(at[2]! * 0.7) * 2), high = lerp(0.18, 0.42, lush) * (0.75 + 0.5 * r()), a0 = r() * 7, shade = 0.35 * r() * (1 - lush * 0.6);
      for (let k = 0; k < 9; k++) blade([at[0]! + (r() - 0.5) * 0.34, at[1]!, at[2]! + (r() - 0.5) * 0.34], a0 + k * 0.71, high * (0.6 + 0.6 * r()), 0.009 + 0.008 * r(), high * (0.3 + 0.7 * r()), shade);
    }
    for (let i = 0; i < flowers; i++) {
      const at = spot(); if (!at) continue;
      const c = PETALS[Math.floor((0.5 + 0.5 * Math.sin(at[0]! * 0.5 + at[2]! * 0.8) + r() * 0.35) * 6.9 / 1.35)]!, high = 0.24 + 0.2 * r(), a = r() * 7, y = at[1]! + high, wide = 0.075 + 0.045 * r(), ph = r(), lean: V3 = [Math.cos(a) * 0.3, 1, Math.sin(a) * 0.3];
      blade([at[0]!, at[1]!, at[2]!], a, high * 1.02, 0.012, 0.02, 0);
      const put = (x: number, up: number, z: number, k: V3, ao: number) => m.vert([at[0]! + x, y + up - x * lean[0]! - z * lean[2]!, at[2]! + z], norm(lean), 0.5, 0.5, k, ao, [0, 0.5, 0.3, ph], skin, 1, 0.8);
      const heart = put(0, 0.012, 0, HEART, 1);
      for (let k = 0; k < 6; k++) {
        const b = a + k * Math.PI / 3, e = 0.42;
        const p = put(Math.cos(b - e) * wide * 0.75, 0.03, Math.sin(b - e) * wide * 0.75, c, 0.9); put(Math.cos(b) * wide, 0.035, Math.sin(b) * wide, c, 1); put(Math.cos(b + e) * wide * 0.75, 0.03, Math.sin(b + e) * wide * 0.75, c, 0.9);
        m.i.push(heart, p, p + 1, heart, p + 1, p + 2);
      }
    }
    return t;
  });
}
