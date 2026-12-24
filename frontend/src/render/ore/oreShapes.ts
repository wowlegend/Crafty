// oreShapes.ts: what ore looks like where it stands out of a wall: lumps of coal with embers in their cracks, copper-red
// blades of iron, brass in white quartz, spears of ice for diamond. Each grows along +y out of a broken foot of rock at the origin, a metre
// or so, and is made once, from numbers of its own.
import * as THREE from 'three';
import type { Triple } from '../../types/place.ts';

/** `color` is the paint, `aOre` how much a point gives light, how metallic it is, and how far along its spear it is, 0 at the foot. */
export type OreShape = THREE.BufferGeometry;

const paint = (hex: string): Triple => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
interface Coat { from: Triple; to: Triple; glow: [foot: number, tip: number]; metal: number }

/** Numbers that fall the same way every time. */
function rolls(seed: number) { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; }

const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _up = new THREE.Vector3(0, 1, 0);
class Builder {
  readonly position: number[] = []; readonly normal: number[] = []; readonly color: number[] = []; readonly ore: number[] = [];
  private face(points: readonly THREE.Vector3[], coats: readonly { color: Triple; glow: number; metal: number; along: number }[]) {
    const [a, b, c] = points, n = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
    for (let i = 0; i < 3; i++) {
      this.position.push(points[i].x, points[i].y, points[i].z);
      this.normal.push(n.x, n.y, n.z);
      this.color.push(...coats[i].color);
      this.ore.push(coats[i].glow, coats[i].metal, coats[i].along);
    }
  }
  /** Faces of a shape round its own middle, set at `at`, along `way`. `tall` is its height over its foot, for what changes along it. */
  add(geometry: THREE.BufferGeometry, at: Triple, way: Triple, tall: number, { from, to, glow, metal }: Coat) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry, p = g.getAttribute('position');
    _q.setFromUnitVectors(_up, _p.set(...way).normalize());
    for (let i = 0; i < p.count; i += 3) {
      const points: THREE.Vector3[] = [], coats = [];
      for (let k = 0; k < 3; k++) {
        const v = new THREE.Vector3().fromBufferAttribute(p, i + k), t = Math.min(1, Math.max(0, v.y / tall));
        coats.push({ color: from.map((c, j) => c + (to[j] - c) * t) as unknown as Triple, glow: glow[0] + (glow[1] - glow[0]) * t, metal, along: t });
        points.push(v.applyQuaternion(_q).add(_p.set(...at)));
      }
      this.face(points, coats);
    }
  }
  done(): OreShape {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.color, 3));
    g.setAttribute('aOre', new THREE.Float32BufferAttribute(this.ore, 3));
    g.computeBoundingSphere();
    return g;
  }
}

/** A six-sided spear standing on the origin: `r` at its shoulder, `tall` to its point, which is off its middle as a real one's is. */
function spear(r: number, tall: number, R: () => number, sides = 6, shoulder = 0.72) {
  const g = new THREE.CylinderGeometry(r, r * 0.8, tall * shoulder, sides, 1, true).translate(0, tall * shoulder / 2, 0).toNonIndexed(), p = g.getAttribute('position');
  const cap = new THREE.ConeGeometry(r, tall * (1 - shoulder), sides, 1, true).translate(0, tall * (shoulder + (1 - shoulder) / 2), 0).toNonIndexed(), q = cap.getAttribute('position');
  const lean = (R() - 0.5) * r, lean2 = (R() - 0.5) * r, wide = Array.from({ length: sides }, () => 0.78 + R() * 0.44);
  const at = [...(p.array as Float32Array), ...(q.array as Float32Array)];
  for (let i = 0; i < at.length; i += 3) {
    const side = Math.round((Math.atan2(at[i], at[i + 2]) / (Math.PI * 2)) * sides + sides) % sides, rim = Math.hypot(at[i], at[i + 2]) > r * 0.3;
    if (rim) { at[i] *= wide[side]; at[i + 2] *= wide[side]; if (at[i + 1] > tall * 0.3) at[i + 1] += (wide[side] - 1) * r * 0.9; } else { at[i] += lean; at[i + 2] += lean2; }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  return out;
}

/** A lump with flat broken faces, `r` round, its foot `sunk` under the origin. */
function lump(r: number, R: () => number, detail = 0, flat = 1, sunk = 0.5) {
  const g = new THREE.IcosahedronGeometry(r, detail), p = g.getAttribute('position'), k = new Map<string, number>();
  for (let i = 0; i < p.count; i++) {
    const key = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => v.toFixed(3)).join(), f = k.get(key) ?? 0.76 + R() * 0.4;
    k.set(key, f);
    p.setXYZ(i, p.getX(i) * f, (p.getY(i) * f + r * (1 - sunk)) * flat, p.getZ(i) * f);
  }
  return g;
}

/** Places round the foot: `n` of them, leaning out by how far off they stand. */
function round(n: number, R: () => number, out: number, lean: number): { at: Triple; way: Triple; off: number }[] {
  return Array.from({ length: n }, (_, i) => {
    const off = i === 0 ? 0.1 : 0.45 + R() * 0.55, a = i * 2.399 + R() * 0.7, x = Math.cos(a) * off, z = Math.sin(a) * off;
    return { at: [x * out, -0.06, z * out], way: [x * lean + (R() - 0.5) * 0.16, 1, z * lean + (R() - 0.5) * 0.16], off };
  });
}

/** The broken rock it stands in. */
function foot(b: Builder, R: () => number, wide: number, dark: string, light: string, glow = 0.42) {
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + R() * 0.6, off = wide * (0.75 + R() * 0.35);
    b.add(lump(0.13 + R() * 0.11, R, 0, 0.8), [Math.cos(a) * off, -0.07, Math.sin(a) * off], [Math.cos(a) * 0.4, 1, Math.sin(a) * 0.4], 0.3, { from: paint(dark), to: paint(light), glow: [glow, glow * 0.6], metal: 0 });
  }
}

const MAKES: Record<number, () => OreShape> = {
  // Coal: a heap of black glassy lumps, and the ember that shows between them.
  10() {
    const b = new Builder(), R = rolls(91);
    foot(b, R, 0.5, '#4a3a32', '#57524c', 0.3);
    b.add(lump(0.36, R, 0, 0.85, 0.6), [0, -0.05, 0], [0, 1, 0], 0.5, { from: paint('#ff5a1c'), to: paint('#ff8a2e'), glow: [1.6, 1.3], metal: 0 });
    for (const { at, way } of round(8, R, 0.36, 0.6)) b.add(lump(0.15, R, 0, 1, 0.3), at, way, 0.3, { from: paint('#ff5a1c'), to: paint('#ff8a2e'), glow: [1.6, 1.0], metal: 0 });
    for (const { at, way, off } of round(10, R, 0.5, 0.6)) {
      const r = 0.26 - off * 0.08 + R() * 0.05;
      b.add(lump(r, R, 0, 0.95, 0.35), at, way, r * 1.6, { from: paint('#3a2a26'), to: paint('#5a5862'), glow: [0.34, 0.1], metal: 0.1 });
    }
    return b.done();
  },
  // Iron: red-hot looking shards round one that stands over them, each cut to a long point.
  11() {
    const b = new Builder(), R = rolls(417);
    foot(b, R, 0.44, '#7a5644', '#a07a60', 0.6);
    for (const { at, way, off } of round(9, R, 0.38, 0.72)) {
      const tall = (1.2 - off * 0.85) * (0.8 + R() * 0.4);
      b.add(spear(0.1 + R() * 0.045, tall, R, 5, 0.42), at, way, tall, { from: paint('#6e1d0f'), to: paint('#ff9258'), glow: [0.5, 0.95], metal: 0.3 });
    }
    return b.done();
  },
  // Gold: nuggets of brass caught in spears of milk-white quartz.
  12() {
    const b = new Builder(), R = rolls(1213);
    foot(b, R, 0.44, '#7d6f60', '#a39480', 0.6);
    for (const { at, way, off } of round(6, R, 0.36, 0.7)) {
      const tall = (0.95 - off * 0.45) * (0.85 + R() * 0.3);
      b.add(spear(0.12 + R() * 0.04, tall, R), at, way, tall, { from: paint('#d9c7a4'), to: paint('#fff6e4'), glow: [0.62, 0.3], metal: 0 });
    }
    for (const { at, way, off } of round(9, R, 0.46, 0.8)) {
      const r = 0.085 + R() * 0.07;
      b.add(lump(r, R, 1, 0.95, 0.4), [at[0], 0.05 + (1 - off) * 0.3 + R() * 0.12, at[2]], way, r * 2, { from: paint('#b8842a'), to: paint('#f2c65a'), glow: [0.24, 0.18], metal: 1 });
    }
    return b.done();
  },
  // Diamond: a fan of long clear spears.
  13() {
    const b = new Builder(), R = rolls(2741);
    foot(b, R, 0.42, '#5f6b75', '#8796a2', 0.6);
    for (const { at, way, off } of round(9, R, 0.36, 0.95)) {
      const tall = (1.15 - off * 0.6) * (0.8 + R() * 0.35);
      b.add(spear(0.1 + R() * 0.055, tall, R), at, way, tall, { from: paint('#1e8fc4'), to: paint('#dffaff'), glow: [1.0, 0.45], metal: 0 });
    }
    return b.done();
  },
};

const made = new Map<number, OreShape>();
/** The shape of an ore's block. */
export function oreShape(block: number): OreShape {
  let shape = made.get(block);
  if (!shape) made.set(block, shape = MAKES[block]());
  return shape;
}
