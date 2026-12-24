// villageGreen.ts: what grows in the village, and its straw. The models (scripts/art/build-building.py) mark a plant with a ball for
// each bloom and a big plain leaf for each spray; here a ball becomes flowers on their stalks and a leaf becomes a sprig, thatch gets
// its straw, and grass comes up between the stones of the square. It goes into the same geometry, so it costs no draw of its own.
import * as THREE from 'three';

/** The low four bits of `fx.x`, which photograph a part wears (scripts/art/placekit.py LAYER), and how far leaves and petals give to the wind there. */
const PLAIN = 15, THATCH = 4, GRAVEL = 8, LEAF_WIND = 31, PETAL_WIND = 41;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
const dice = (n: number) => { const v = Math.sin(n * 91.7 + 47.3) * 24634.6345; return v - Math.floor(v); };

type Rgba = readonly [number, number, number, number];
/** A colour as the models keep it: the square root of the light, times 255. */
const paint = (hex: string, ao = 1): Rgba => { const c = new THREE.Color(hex); return [Math.sqrt(c.r) * 255, Math.sqrt(c.g) * 255, Math.sqrt(c.b) * 255, ao * 255]; };
const mix = (a: Rgba, b: Rgba, t: number): Rgba => [0, 1, 2, 3].map((i) => a[i] + (b[i] - a[i]) * t) as unknown as Rgba;
const lit = (a: Rgba, k: number): Rgba => [Math.min(255, a[0] * k), Math.min(255, a[1] * k), Math.min(255, a[2] * k), a[3]];

/** A geometry's triangles with others added to it. */
class Grown {
  position: number[] = []; normal: number[] = []; color: number[] = []; fx: number[] = []; loc: number[] = []; index: number[] = [];
  private readonly at: number;
  constructor(at: number) { this.at = at; }
  corner(p: THREE.Vector3, n: THREE.Vector3, c: Rgba, wind: number, layer = PLAIN) {
    this.position.push(p.x, p.y, p.z); this.normal.push(n.x, n.y, n.z); this.color.push(...c); this.fx.push(layer, 0, wind, 0); this.loc.push(p.x, p.y, p.z);
    return this.at + this.position.length / 3 - 1;
  }
  /** A leaf from `p` along `along`, its upper side to `up`, folded a little along its middle. */
  leaf(p: THREE.Vector3, along: THREE.Vector3, up: THREE.Vector3, long: number, wide: number, c: Rgba, wind: number) {
    const side = V().crossVectors(along, up).normalize(), n = V().crossVectors(side, along).normalize(), at = (u: number, s: number, h: number) => p.clone().addScaledVector(along, long * u).addScaledVector(side, s * wide).addScaledVector(n, h * wide);
    const l = n.clone().addScaledVector(side, -0.35).normalize(), r = n.clone().addScaledVector(side, 0.35).normalize(), dark = lit(c, 0.78), light = lit(c, 1.08);
    const a = this.corner(p, n, dark, wind), b = this.corner(at(0.42, -0.5, 0.16), l, c, wind + 4), d = this.corner(at(1, 0, -0.12), n, light, wind + 8), e = this.corner(at(0.42, 0.5, 0.16), r, c, wind + 4), m = this.corner(at(0.45, 0, 0), n, dark, wind + 4);
    this.index.push(a, m, b, b, m, d, a, e, m, m, e, d);
  }
  /** A small one, flat. */
  leaflet(p: THREE.Vector3, along: THREE.Vector3, up: THREE.Vector3, long: number, wide: number, c: Rgba, wind: number) {
    const side = V().crossVectors(along, up).normalize(), mid = p.clone().addScaledVector(along, long * 0.45), n = V().crossVectors(side, along).normalize().lerp(up, 0.5).normalize(), dark = lit(c, 0.7);
    const a = this.corner(p, n, dark, wind), b = this.corner(mid.clone().addScaledVector(side, -wide / 2), n, c, wind + 4), d = this.corner(p.clone().addScaledVector(along, long), n, lit(c, 1.1), wind + 8), e = this.corner(mid.addScaledVector(side, wide / 2), n, c, wind + 4);
    this.index.push(a, d, b, a, e, d);
  }
  /** A straight blade that narrows to its end. */
  blade(p: THREE.Vector3, end: THREE.Vector3, side: THREE.Vector3, n: THREE.Vector3, foot: Rgba, tip: Rgba, wind: number, layer = PLAIN) {
    const a = this.corner(p.clone().sub(side), n, foot, 0, layer), b = this.corner(p.clone().add(side), n, foot, 0, layer), c = this.corner(end, n, tip, wind, layer);
    this.index.push(a, b, c);
    if (layer === PLAIN) this.index.push(a, c, b);
  }
  /** A flower at the end of its stalk, open to `face`: `petals` of them, `size` metres across, `cup` how far they stand up. */
  flower(foot: THREE.Vector3, p: THREE.Vector3, face: THREE.Vector3, size: number, petals: number, cup: number, c: Rgba, eye: Rgba, stalk: Rgba, turn: number) {
    const wind = PETAL_WIND, x = V().crossVectors(face, Math.abs(face.y) > 0.9 ? V(1, 0, 0) : UP).normalize(), y = V().crossVectors(face, x), at = (a: number, r: number, h: number) => p.clone().addScaledVector(x, Math.cos(a) * r).addScaledVector(y, Math.sin(a) * r).addScaledVector(face, h);
    const s = V().crossVectors(p.clone().sub(foot), V(1, 0.2, 0.4)).normalize().multiplyScalar(0.006), up = V(0, 1, 0);
    const q = [this.corner(foot.clone().sub(s), up, lit(stalk, 0.7), 10), this.corner(foot.clone().add(s), up, lit(stalk, 0.7), 10), this.corner(p.clone().add(s), up, stalk, wind), this.corner(p.clone().sub(s), up, stalk, wind)];
    this.index.push(q[0], q[1], q[2], q[0], q[2], q[3], q[0], q[2], q[1], q[0], q[3], q[2]);
    const r = size / 2, step = (Math.PI * 2) / petals, half = step * (petals > 7 ? 0.36 : 0.52);
    for (let k = 0; k < petals; k++) {
      const a = turn + k * step + (dice(turn * 50 + k) - 0.5) * 0.2, long = r * (0.88 + 0.24 * dice(turn * 70 + k)), n = face.clone().addScaledVector(at(a, 1, 0).sub(p), -cup * 0.6).normalize();
      const i = this.corner(at(a, r * 0.1, 0), n, lit(c, 0.7), wind), b = this.corner(at(a - half, long * 0.72, r * cup * 0.7), n, c, wind), d = this.corner(at(a, long, r * cup * 0.8), n, lit(c, 1.08), wind + 4), e = this.corner(at(a + half, long * 0.72, r * cup * 0.7), n, c, wind);
      this.index.push(i, b, d, i, d, e, i, d, b, i, e, d);
    }
    const top = this.corner(at(0, 0, r * 0.2), face, lit(eye, 1.05), wind), ring = [0, 1, 2, 3, 4].map((k) => this.corner(at((k / 5) * Math.PI * 2, r * 0.24, r * 0.04), face, eye, wind));
    ring.forEach((v, k) => this.index.push(top, v, ring[(k + 1) % 5]));
  }
}

/** Groups triangles that touch: for each of `tris` (its first index), the number of its group. */
function pieces(p: ArrayLike<number>, index: ArrayLike<number>, tris: readonly number[]) {
  const by = new Map<string, number>(), up: number[] = [], find = (a: number): number => { while (up[a] !== a) a = up[a] = up[up[a]]; return a; };
  const of = tris.map((t) => {
    const own = [0, 1, 2].map((k) => { const v = index[t + k] * 3, key = `${Math.round(p[v] * 2000)},${Math.round(p[v + 1] * 2000)},${Math.round(p[v + 2] * 2000)}`; let g = by.get(key); if (g === undefined) { g = up.length; up.push(g); by.set(key, g); } return find(g); });
    up[own[1]] = own[0]; up[find(own[2])] = find(own[0]);
    return own[0];
  });
  return of.map(find);
}

const EYE = paint('#F2C53D'), DARK_EYE = paint('#3A2A1E'), STALK = paint('#6E9A3C'), GRASS = paint('#5C8A2C'), GRASS_TIP = paint('#A8C94C'), LEAF = paint('#6FA03C'), DEEP_LEAF = paint('#3C6A2C');

/** `g`, a model of the village by the name of `kind`, with real plants in place of the marks. Its index holds the marks first (`userData.marks` of them), then its
 *  own (`own`), then what has grown: from far off the first two are drawn, and close by the last two (villageGeometry.ts). `small`: for a phone, fewer and larger. */
export function grow(kind: string, g: THREE.BufferGeometry, small = false): THREE.BufferGeometry {
  const fx = g.getAttribute('fx')?.array, loc = g.getAttribute('loc');
  if (!fx || !g.index) return g;
  const p = g.getAttribute('position').array, n = g.getAttribute('normal').array, c = g.getAttribute('color').array, index = g.index.array;
  const keep: number[] = [], old: number[] = [], leaves: number[] = [], petals: number[] = [], thatch: number[] = [], gravel: number[] = [];
  for (let t = 0; t < index.length; t += 3) {
    const v = index[t] * 4, layer = fx[v] % 16, wind = fx[v + 2];
    if (layer === PLAIN && Math.abs(wind - LEAF_WIND) < 3) leaves.push(t);
    else if (layer === PLAIN && Math.abs(wind - PETAL_WIND) < 3) petals.push(t);
    else { keep.push(index[t], index[t + 1], index[t + 2]); if (layer === THATCH && kind !== 'cart' && c[v] > 1.25 * c[v + 2]) thatch.push(t); else if (layer === GRAVEL && kind === 'plaza') gravel.push(t); }
  }
  if (!leaves.length && !petals.length && !thatch.length && !gravel.length) return g;
  const out = new Grown(p.length / 3), at = (v: number) => V(p[v * 3], p[v * 3 + 1], p[v * 3 + 2]), facing = (v: number) => V(n[v * 3], n[v * 3 + 1], n[v * 3 + 2]), colour = (v: number): Rgba => [c[v * 4], c[v * 4 + 1], c[v * 4 + 2], c[v * 4 + 3]];
  const gather = (tris: readonly number[]) => { const groups = new Map<number, number[]>(); pieces(p, index, tris).forEach((k, i) => { const list = groups.get(k); if (list) list.push(tris[i]); else groups.set(k, [tris[i]]); }); return [...groups.values()]; };

  // A leaf of the model: four corners, foot, side, tip, side. The dark round under them stays, and is what one sees between the new ones.
  let q = kind.length * 100;
  const hearts: number[] = [];
  for (const group of gather(leaves)) {
    if (group.length > 2) {
      // A cone of the garden's rows: a tuft of long leaves.
      const box = new THREE.Box3().setFromPoints(group.flatMap((t) => [at(index[t]), at(index[t + 1]), at(index[t + 2])])), size = box.getSize(V()), foot = box.getCenter(V()).setY(box.min.y);
      if (size.y > 1.25 * Math.max(size.x, size.z) && size.y < 0.6) {
        for (const t of group) old.push(index[t], index[t + 1], index[t + 2]);
        for (let k = 0, many = small ? 5 : 9; k < many; k++) {
          q += 1;
          const a = k * 2.4 + dice(q), lean = 0.25 + 0.75 * (k / many), away = V(Math.cos(a), 0, Math.sin(a)), dir = V(0, 1, 0).addScaledVector(away, lean).normalize(), long = size.y * (1.15 - 0.35 * lean) * (0.85 + 0.3 * dice(q + 0.2));
          out.leaf(foot, dir, away.multiplyScalar(-1).add(V(0, 0.5, 0)).normalize(), long, long * 0.3, mix(LEAF, GRASS_TIP, 0.5 * dice(q + 0.6)), LEAF_WIND);
        }
        continue;
      }
      for (const t of group) { keep.push(index[t], index[t + 1], index[t + 2]); hearts.push(t); }
      continue;
    }
    const v = [...new Set(group.flatMap((t) => [index[t], index[t + 1], index[t + 2]]))].sort((a, b) => a - b);
    for (const t of group) old.push(index[t], index[t + 1], index[t + 2]);
    if (v.length < 4) continue;
    const foot = at(v[0]), tip = at(v[2]), along = tip.clone().sub(foot), long = along.length(), up = facing(v[0]).add(facing(v[1])).normalize(), side = V().crossVectors(along, up).normalize(), own = colour(v[0]);
    along.normalize();
    for (let k = 0, many = 2; k < many; k++) {
      q += 1;
      const u = (k + 0.3) / many, s = k % 2 ? 1 : -1, dir = along.clone().addScaledVector(side, s * (0.35 + 0.8 * dice(q))).addScaledVector(up, 0.1 + 0.5 * dice(q + 0.3)).normalize();
      const size = long * (0.5 + 0.28 * dice(q + 0.6)), tone = mix(own, GRASS_TIP, 0.12 + 0.3 * dice(q + 0.8) ** 2);
      out.leaf(foot.clone().addScaledVector(along, long * u * 0.7).addScaledVector(side, s * long * 0.12), dir, up, size, size * 0.52, lit([tone[0], tone[1], tone[2], own[3]], 0.88 + 0.3 * dice(q + 0.1)), LEAF_WIND);
    }
  }
  // A ball of the model: a bloom, and one or two smaller by it.
  for (const group of gather(petals)) {
    const v = [...new Set(group.flatMap((t) => [index[t], index[t + 1], index[t + 2]]))], mid = V(); let own = colour(v[0]);
    for (const i of v) { mid.add(at(i)); if (c[i * 4] + c[i * 4 + 1] + c[i * 4 + 2] > own[0] + own[1] + own[2]) own = colour(i); }
    mid.divideScalar(v.length);
    const r = Math.max(...v.map((i) => at(i).distanceTo(mid)));
    if (r > 0.16) { for (const t of group) keep.push(index[t], index[t + 1], index[t + 2]); continue; }
    for (const t of group) old.push(index[t], index[t + 1], index[t + 2]);
    const pale = Math.min(own[0], own[1], own[2]) > 170, violet = own[2] > own[0];
    for (let k = 0, many = small ? 2 : 3; k < many; k++) {
      q += 1;
      const a = dice(q) * Math.PI * 2, off = k ? 0.05 + 0.08 * dice(q + 0.2) : 0, head = mid.clone().add(V(Math.cos(a) * off, (dice(q + 0.4) - 0.4) * 0.09, Math.sin(a) * off)), face = V(Math.cos(a) * 0.55, 1, Math.sin(a) * 0.55).normalize();
      const size = (pale ? 0.085 : violet ? 0.07 : 0.095) * (k ? 0.65 + 0.3 * dice(q + 0.7) : 1.1) * (small ? 1.75 : 1.3) /* fewer of them, and a bed must still be a bed of colour */, tone = lit(own, 0.92 + 0.2 * dice(q + 0.9));
      out.flower(head.clone().add(V(-Math.cos(a) * 0.03, -0.16 - 0.06 * dice(q + 0.5), -Math.sin(a) * 0.03)), head, face, size, pale ? 9 : violet ? 5 : 6, pale ? 0.12 : 0.5, tone, pale || violet ? EYE : DARK_EYE, STALK, dice(q + 0.15) * 6);
    }
  }
  const area = (t: number) => V().crossVectors(at(index[t + 1]).sub(at(index[t])), at(index[t + 2]).sub(at(index[t]))).length() / 2;
  /** `many` places to a square metre over `tris`, each with its triangle's corner. */
  const over = (tris: readonly number[], many: number, put: (p: THREE.Vector3, n: THREE.Vector3, v: number) => void) => {
    let owed = 0;
    for (const t of tris) for (owed += area(t) * many; owed >= 1; owed -= 1) {
      q += 1;
      let a = dice(q), b = dice(q + 0.37); if (a + b > 1) { a = 1 - a; b = 1 - b; }
      const [i, j, k] = [index[t], index[t + 1], index[t + 2]];
      put(at(i).multiplyScalar(1 - a - b).addScaledVector(at(j), a).addScaledVector(at(k), b), facing(i).add(facing(j)).add(facing(k)).normalize(), i);
    }
  };
  // Small leaves all over the dark rounds.
  over(hearts, small ? 110 : 320, (s, up, v) => {
    if (up.y < -0.35) return;
    const a = dice(q + 0.4) * Math.PI * 2, x = V().crossVectors(up, Math.abs(up.y) > 0.95 ? V(1, 0, 0) : UP).normalize(), y = V().crossVectors(up, x), own = colour(v), sun = Math.max(0, up.y), size = (0.052 + 0.045 * dice(q + 0.6)) * (small ? 1.6 : 1);
    const along = x.multiplyScalar(Math.cos(a)).addScaledVector(y, Math.sin(a)).addScaledVector(up, 0.35 + 0.4 * dice(q + 0.8)).normalize(), tone = mix(mix(DEEP_LEAF, LEAF, 0.25 + 0.75 * sun * dice(q + 0.2)), GRASS_TIP, 0.35 * sun * dice(q + 0.1));
    out.leaflet(s, along, up, size, size * 0.6, [tone[0], tone[1], tone[2], Math.max(own[3], 150)], LEAF_WIND);
  });
  // Straw lies down the slope of a thatch, and hangs over its edges.
  over(thatch, small ? 20 : 48, (s, up, v) => {
    if (up.y < -0.2) return;
    const down = V(0, -1, 0).addScaledVector(up, up.y).normalize(), side = V().crossVectors(up, down), edge = up.y < 0.45, long = edge ? 0.06 + 0.12 * dice(q + 0.2) : 0.24 + 0.4 * dice(q + 0.2), way = down.addScaledVector(side, (dice(q + 0.5) - 0.5) * 0.35).normalize();
    const own = colour(v), tone = lit(own, 0.8 + 0.55 * dice(q + 0.7));
    out.blade(s.clone().addScaledVector(up, 0.004), s.clone().addScaledVector(way, long).addScaledVector(up, 0.02 + 0.05 * dice(q + 0.9)), side.multiplyScalar(0.008 + 0.009 * dice(q + 0.1)), up.clone().addScaledVector(side, (dice(q + 0.6) - 0.5) * 40).normalize(), lit(tone, 0.82), tone, 6);
  });
  // Grass between the stones: where none of them lies over the bed.
  if (gravel.length) {
    const cell = 0.04, half = 12, wide = (half * 2) / cell, under = new Uint8Array(wide * wide), to = (x: number) => Math.floor((x + half) / cell);
    for (let t = 0; t < index.length; t += 3) {
      const [i, j, k] = [index[t] * 3, index[t + 1] * 3, index[t + 2] * 3];
      if (fx[index[t] * 4] % 16 === GRAVEL) continue;
      const [ax, az, bx, bz, cx, cz] = [p[i], p[i + 2], p[j], p[j + 2], p[k], p[k + 2]], turn = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
      if (Math.abs(turn) < 1e-6) continue;
      for (let z = Math.max(0, to(Math.min(az, bz, cz))); z <= Math.min(wide - 1, to(Math.max(az, bz, cz))); z++) for (let x = Math.max(0, to(Math.min(ax, bx, cx))); x <= Math.min(wide - 1, to(Math.max(ax, bx, cx))); x++) {
        const px = (x + 0.5) * cell - half, pz = (z + 0.5) * cell - half, u = ((bx - ax) * (pz - az) - (bz - az) * (px - ax)) / turn, v = ((cx - bx) * (pz - bz) - (cz - bz) * (px - bx)) / turn, w = 1 - u - v;
        if (u >= -0.05 && v >= -0.05 && w >= -0.05) under[z * wide + x] = 1;
      }
    }
    over(gravel, small ? 16 : 42, (s) => {
      if (under[to(s.z) * wide + to(s.x)]) return;
      const thick = Math.sin(s.x * 0.9 + 1) * Math.sin(s.z * 0.8 + 2) + 0.5 * Math.sin(s.x * 2.1 - s.z * 1.7);
      if (thick < dice(q + 0.2) * 1.5 - 0.75) return;
      for (let k = 0; k < 4; k++) {
        const a = dice(q + k * 0.13) * Math.PI * 2, long = 0.07 + 0.14 * dice(q + k * 0.17), foot = s.clone().add(V(Math.cos(a * 3) * 0.02, -0.01, Math.sin(a * 3) * 0.02));
        out.blade(foot, foot.clone().add(V(Math.cos(a) * long * 0.6, long, Math.sin(a) * long * 0.6)), V(-Math.sin(a) * 0.009, 0, Math.cos(a) * 0.009), V(Math.cos(a) * 0.4, 1, Math.sin(a) * 0.4).normalize(), GRASS, mix(GRASS, GRASS_TIP, 0.5 + 0.5 * dice(q + k * 0.7)), 18);
      }
    });
  }

  const made = new THREE.BufferGeometry(), join = <T extends Float32Array | Uint8Array>(old: ArrayLike<number>, more: number[], to: new (n: number) => T) => { const all = new to(old.length + more.length); all.set(old); all.set(more, old.length); return all; };
  made.setAttribute('position', new THREE.BufferAttribute(join(p, out.position, Float32Array), 3));
  made.setAttribute('normal', new THREE.BufferAttribute(join(n, out.normal, Float32Array), 3));
  made.setAttribute('color', new THREE.BufferAttribute(join(c, out.color.map((x) => Math.round(Math.min(255, x))), Uint8Array), 4, true));
  made.setAttribute('fx', new THREE.BufferAttribute(join(fx, out.fx, Uint8Array), 4, true));
  if (loc) made.setAttribute('loc', new THREE.BufferAttribute(join(loc.array, out.loc, Float32Array), 3));
  made.setIndex(new THREE.BufferAttribute(Uint32Array.from([...old, ...keep, ...out.index]), 1));
  made.userData.marks = old.length; made.userData.own = keep.length;
  made.computeBoundingSphere();
  return made;
}
