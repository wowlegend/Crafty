// oreShapes.ts: what ore looks like where it stands out of a wall: lumps of coal with embers in their cracks, copper-red
// blades of iron, brass in white quartz, spears of ice for diamond. Each grows along +y out of a broken foot of rock at the origin, a metre
// or so, and is made once, from numbers of its own.
import * as THREE from 'three';
import type { Triple } from '../../types/place.ts';

/** `color` is the paint; `aOre` how much a point gives light, how metallic it is (below nought: it is rock), and how far along its spear it is, 0 at
 *  the foot; `aEdge` how far it is from each side of its face, metres, so that the nearest edge is the least of the three. */
export type OreShape = THREE.BufferGeometry;

const paint = (hex: string): Triple => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
interface Coat { from: Triple; to: Triple; glow: [foot: number, tip: number]; metal: number }

/** Numbers that fall the same way every time. */
function rolls(seed: number) { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; }

const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _up = new THREE.Vector3(0, 1, 0);
class Builder {
  readonly position: number[] = []; readonly normal: number[] = []; readonly color: number[] = []; readonly ore: number[] = []; readonly edge: number[] = [];
  /** `quad`: half of a flat face of four corners, whose cut across is no edge: the side facing this corner. */
  private face(points: readonly THREE.Vector3[], coats: readonly { color: Triple; glow: number; metal: number; along: number }[], quad: number) {
    const [a, b, c] = points, n = b.clone().sub(a).cross(c.clone().sub(a)), twice = n.length();
    n.normalize();
    for (let i = 0; i < 3; i++) {
      this.position.push(points[i].x, points[i].y, points[i].z);
      this.normal.push(n.x, n.y, n.z);
      this.color.push(...coats[i].color);
      this.ore.push(coats[i].glow, coats[i].metal, coats[i].along);
      for (let side = 0; side < 3; side++) this.edge.push(side === quad ? 1 : side === i ? twice / points[(i + 1) % 3].distanceTo(points[(i + 2) % 3]) : 0);
    }
  }
  /** Faces of a shape round its own middle, set at `at`, along `way`. `tall` is its height over its foot, for what changes along it. */
  add(geometry: THREE.BufferGeometry, at: Triple, way: Triple, tall: number, { from, to, glow, metal }: Coat) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry, p = g.getAttribute('position'), flats: number = g.userData.flats ?? 0;
    _q.setFromUnitVectors(_up, _p.set(...way).normalize());
    for (let i = 0; i < p.count; i += 3) {
      const points: THREE.Vector3[] = [], coats = [];
      for (let k = 0; k < 3; k++) {
        const v = new THREE.Vector3().fromBufferAttribute(p, i + k), t = Math.min(1, Math.max(0, v.y / tall));
        coats.push({ color: from.map((c, j) => c + (to[j] - c) * t) as unknown as Triple, glow: glow[0] + (glow[1] - glow[0]) * t, metal, along: t });
        points.push(v.applyQuaternion(_q).add(_p.set(...at)));
      }
      this.face(points, coats, i < flats ? (i / 3) % 2 : -1);
    }
  }
  done(): OreShape {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.color, 3));
    g.setAttribute('aOre', new THREE.Float32BufferAttribute(this.ore, 3));
    g.setAttribute('aEdge', new THREE.Float32BufferAttribute(this.edge, 3));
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
  out.userData.flats = p.count; // its sides, two triangles each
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

/** The broken rock it stands in: a crust of flat lumps. */
function foot(b: Builder, R: () => number, wide: number, dark: string, light: string, glow = 0.42) {
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + R() * 0.6, off = wide * (i % 2 ? 0.95 + R() * 0.35 : 0.5 + R() * 0.3);
    b.add(lump(0.16 + R() * 0.13, R, 0, 0.62), [Math.cos(a) * off, -0.1, Math.sin(a) * off], [Math.cos(a) * 0.5, 1, Math.sin(a) * 0.5], 0.3, { from: paint(dark), to: paint(light), glow: [glow, glow], metal: -1 });
  }
}

const MAKES: Record<number, () => OreShape> = {
  // Coal: a heap of black glassy lumps, and the ember that shows between them.
  10() {
    const b = new Builder(), R = rolls(91);
    foot(b, R, 0.5, '#6e5a4e', '#8a7868', 1.2);
    b.add(lump(0.36, R, 0, 0.85, 0.6), [0, -0.05, 0], [0, 1, 0], 0.5, { from: paint('#ff4a14'), to: paint('#ff8a2e'), glow: [3.4, 2.8], metal: 0 });
    for (const { at, way } of round(8, R, 0.36, 0.6)) b.add(lump(0.15, R, 0, 1, 0.3), at, way, 0.3, { from: paint('#ff4a14'), to: paint('#ff8a2e'), glow: [3.4, 2.2], metal: 0 });
    for (const { at, way, off } of round(12, R, 0.5, 0.6)) {
      const r = 0.25 - off * 0.09 + R() * 0.06;
      b.add(lump(r, R, 0, 0.95, 0.35), at, way, r * 1.6, { from: paint('#2a1c1a'), to: paint('#3c3a44'), glow: [0.9, 0.35], metal: 0.1 });
    }
    return b.done();
  },
  // Iron: ember-red spears, one over the rest, and a stubble of small ones between.
  11() {
    const b = new Builder(), R = rolls(417), coat: Coat = { from: paint('#5c1408'), to: paint('#ff7a38'), glow: [2.1, 1.35], metal: 0.05 };
    foot(b, R, 0.4, '#9a7054', '#b98f6e', 1.7);
    for (const { at, way, off } of round(8, R, 0.32, 0.85)) {
      const tall = (1.15 - off * 0.75) * (0.75 + R() * 0.45);
      b.add(spear(0.085 + R() * 0.06, tall + 0.16, R, 6, 0.66 + R() * 0.16), [at[0], -0.22, at[2]], way, tall + 0.16, coat);
    }
    for (const { at, way } of round(9, R, 0.36, 1)) { const tall = 0.34 + R() * 0.2; b.add(spear(0.04 + R() * 0.03, tall, R, 5, 0.6), [at[0], -0.16, at[2]], way, tall, coat); }
    return b.done();
  },
  // Gold: nuggets of brass caught in spears of milk-white quartz.
  12() {
    const b = new Builder(), R = rolls(1213);
    foot(b, R, 0.44, '#8d7e6c', '#b3a48e', 1.6);
    for (const { at, way, off } of round(7, R, 0.34, 0.8)) {
      const tall = (0.95 - off * 0.45) * (0.85 + R() * 0.3) + 0.16;
      b.add(spear(0.1 + R() * 0.05, tall, R), [at[0], -0.22, at[2]], way, tall, { from: paint('#b89a6c'), to: paint('#fff0d8'), glow: [1.2, 0.75], metal: 0 });
    }
    for (const { at, way, off } of round(16, R, 0.46, 0.9)) {
      const r = 0.06 + R() * 0.09;
      b.add(lump(r, R, 0, 0.8, 0.4), [at[0], 0.02 + (1 - off) * 0.3 + R() * 0.1, at[2]], way, r * 2, { from: paint('#a86f1a'), to: paint('#f2bf4e'), glow: [0.8, 0.7], metal: 1 });
    }
    return b.done();
  },
  // Diamond: a fan of long clear spears.
  13() {
    const b = new Builder(), R = rolls(2741), coat: Coat = { from: paint('#0a62b8'), to: paint('#7fdcff'), glow: [2.4, 1.2], metal: 0 };
    foot(b, R, 0.42, '#6d7a85', '#97a6b2', 1.4);
    for (const { at, way, off } of round(9, R, 0.32, 0.95)) {
      const tall = (1.15 - off * 0.6) * (0.8 + R() * 0.35) + 0.16;
      b.add(spear(0.085 + R() * 0.055, tall, R), [at[0], -0.22, at[2]], way, tall, coat);
    }
    for (const { at, way } of round(8, R, 0.36, 1)) { const tall = 0.34 + R() * 0.2; b.add(spear(0.04 + R() * 0.03, tall, R, 5, 0.6), [at[0], -0.16, at[2]], way, tall, coat); }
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
