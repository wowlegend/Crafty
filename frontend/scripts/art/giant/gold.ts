// gold.ts: the net of cracks that gold runs along as the giant is mended (src/missions/giant/gold.ts draws it). Run it after
// build.py has made the model, as a picture of the net on the body:
//   npm run draw -- scripts/art/giant/gold.ts --out net.png
// It writes src/missions/giant/model/gold.bin.gz. Every line is the cheapest way from where it starts to where it goes when
// a crack in the picture costs little and whole stone a lot, so gold lies in cracks that are there. Each line is then cut out
// of the model's own triangles, so it lies on the rock exactly and moves with whatever bone the rock hangs on.
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { loadGiantBody } from '/src/missions/giant/body.ts';
import { ARMS, CRYSTALS, PROFILE, footOf, shellAt } from '/src/missions/giant/plan.ts';

const MODEL = 'src/missions/giant/model';
/** Half as wide as a line's glow reaches, metres. */
const REACH = 0.24;
const SEED = 7;

let state = SEED;
const rnd = () => { state = (state + 0x6d2b79f5) | 0; let t = Math.imul(state ^ (state >>> 15), 1 | state); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const hash = (x: number, y: number, z: number, k: number) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647) ^ Math.imul(k, 1274126177) ^ SEED; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const step = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** How far (x, y, z) is from the joint between two stones of about `size` metres, in metres. */
function joint(x: number, y: number, z: number, size: number, flat = 1): number {
  const u = x / size, v = y / (size * flat), w = z / size, i = Math.floor(u), j = Math.floor(v), k = Math.floor(w);
  let a = 9, b = 9;
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
    const cx = i + dx, cy = j + dy, cz = k + dz, d = Math.hypot(cx + hash(cx, cy, cz, 1) - u, cy + hash(cx, cy, cz, 2) - v, cz + hash(cx, cy, cz, 3) - w);
    if (d < a) { b = a; a = d; } else if (d < b) b = d;
  }
  return (b - a) * size * 0.5;
}

interface Mesh { p: Float32Array; n: Float32Array; uv: Float32Array; ix: Uint32Array; bone: string }
interface Picture { width: number; height: number; data: Uint8Array | Uint8ClampedArray }

/** Some of the surface, laid flat as a sheet of `w` by `h` cells that may go round, each with its place and what crossing it costs. */
class Sheet {
  readonly pos: Float32Array; readonly nor: Float32Array; readonly uv: Float32Array; readonly out: Float32Array; readonly cost: Float32Array;
  readonly net: Float32Array; // how far along the net from its start, metres; NaN where there is none
  readonly w: number; readonly h: number; readonly round: boolean;
  constructor(w: number, h: number, round: boolean) {
    this.w = w; this.h = h; this.round = round;
    const n = w * h;
    this.pos = new Float32Array(n * 3); this.nor = new Float32Array(n * 3); this.uv = new Float32Array(n * 2); this.out = new Float32Array(n).fill(-1e9); this.cost = new Float32Array(n).fill(Infinity); this.net = new Float32Array(n).fill(NaN);
  }
  /** Lay a mesh: `at` says where a point goes, in cells, and how far out it stands. */
  lay(m: Mesh, at: (x: number, y: number, z: number) => [number, number, number]): void {
    const q: Array<[number, number, number]> = [];
    for (let i = 0; i < m.p.length; i += 3) q.push(at(m.p[i]!, m.p[i + 1]!, m.p[i + 2]!));
    for (let t = 0; t < m.ix.length; t += 3) {
      const [A, B, C] = [m.ix[t]!, m.ix[t + 1]!, m.ix[t + 2]!], [ax, ay, ao] = q[A]!;
      const near = (x: number) => (this.round ? x - Math.round((x - ax) / this.w) * this.w : x);
      const bx = near(q[B]![0]), by = q[B]![1], cx = near(q[C]![0]), cy = q[C]![1], area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
      if (Math.abs(area) < 1e-9 || Math.max(ax, bx, cx) - Math.min(ax, bx, cx) > this.w / 3) continue;
      for (let y = Math.max(0, Math.ceil(Math.min(ay, by, cy))); y <= Math.min(this.h - 1, Math.max(ay, by, cy)); y++) for (let x = Math.ceil(Math.min(ax, bx, cx)); x <= Math.max(ax, bx, cx); x++) {
        const b = ((x - ax) * (cy - ay) - (cx - ax) * (y - ay)) / area, c = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / area, a = 1 - b - c;
        if (a < -1e-6 || b < -1e-6 || c < -1e-6 || (!this.round && (x < 0 || x >= this.w))) continue;
        const o = y * this.w + ((x % this.w) + this.w) % this.w, high = a * ao + b * q[B]![2] + c * q[C]![2];
        if (high <= this.out[o]!) continue;
        this.out[o] = high;
        for (let k = 0; k < 3; k++) { this.pos[o * 3 + k] = a * m.p[A * 3 + k]! + b * m.p[B * 3 + k]! + c * m.p[C * 3 + k]!; this.nor[o * 3 + k] = a * m.n[A * 3 + k]! + b * m.n[B * 3 + k]! + c * m.n[C * 3 + k]!; }
        for (let k = 0; k < 2; k++) this.uv[o * 2 + k] = a * m.uv[A * 2 + k]! + b * m.uv[B * 2 + k]! + c * m.uv[C * 2 + k]!;
      }
    }
  }
  price(of: (x: number, y: number, z: number, u: number, v: number, o: number) => number): void {
    for (let o = 0; o < this.out.length; o++) if (this.out[o]! > -1e8) this.cost[o] = of(this.pos[o * 3]!, this.pos[o * 3 + 1]!, this.pos[o * 3 + 2]!, this.uv[o * 2]!, this.uv[o * 2 + 1]!, o);
  }
  at(o: number): THREE.Vector3 { return new THREE.Vector3().fromArray(this.pos, o * 3); }
  far(a: number, b: number): number { return Math.hypot(this.pos[a * 3]! - this.pos[b * 3]!, this.pos[a * 3 + 1]! - this.pos[b * 3 + 1]!, this.pos[a * 3 + 2]! - this.pos[b * 3 + 2]!); }
  /** The cheapest way from `from` to the first cell that is `there`, in cells. */
  way(from: number, there: (o: number) => boolean, may: (o: number) => boolean = () => true): number[] | null {
    const best = new Map<number, number>([[from, 0]]), back = new Map<number, number>(), heap: Array<[number, number]> = [[0, from]];
    const push = (e: [number, number]) => { let i = heap.push(e) - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p]![0] <= heap[i]![0]) break; [heap[p], heap[i]] = [heap[i]!, heap[p]!]; i = p; } };
    const pop = () => { const top = heap[0]!, last = heap.pop()!; if (heap.length) { heap[0] = last; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1]![0] < heap[c]![0]) c++; if (heap[i]![0] <= heap[c]![0]) break; [heap[c], heap[i]] = [heap[i]!, heap[c]!]; i = c; } } return top; };
    while (heap.length) {
      const [d, o] = pop();
      if (d > best.get(o)!) continue;
      if (o !== from && there(o)) { const path = [o]; let q = o; while (back.has(q)) path.push(q = back.get(q)!); return path; } // from the net out
      const x = o % this.w, y = (o - x) / this.w;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if ((!dx && !dy) || y + dy < 0 || y + dy >= this.h || (!this.round && (x + dx < 0 || x + dx >= this.w))) continue;
        const n = (y + dy) * this.w + (x + dx + this.w) % this.w, c = this.cost[n]!;
        if (c === Infinity || !may(n)) continue;
        const e = d + this.far(o, n) * (c + this.cost[o]!) * 0.5;
        if (e < (best.get(n) ?? Infinity)) { best.set(n, e); back.set(n, o); push([e, n]); }
      }
    }
    return null;
  }
}

/** A line of the net: its corners, how far each is from the start, metres, and how wide it is there, metres each side. */
interface Line { p: THREE.Vector3[]; n: THREE.Vector3[]; d: number[]; wide: number[]; quarter: number; bones: readonly string[]; when: (d: number) => number }
const lines: Line[] = [];

/** Lines grown over one sheet. */
class Net {
  readonly own: Uint8Array; readonly s: Sheet; readonly bones: readonly string[];
  readonly tips: number[] = [];
  private readonly spots: THREE.Vector3[] = [];
  constructor(s: Sheet, bones: readonly string[]) { this.s = s; this.bones = bones; this.own = new Uint8Array(s.w * s.h).fill(9); }
  start(o: number, quarter: number, d = 0): void { this.s.net[o] = d; this.own[o] = quarter; this.spots.push(this.s.at(o)); }
  /** Grow to `to` from the nearest line of `from`. */
  grow(to: number, quarter: number, from: (q: number) => boolean, width: number, when: (d: number) => number, may?: (o: number) => boolean, open = true): number {
    const { s } = this;
    if (s.cost[to] === Infinity || !Number.isNaN(s.net[to]!)) return 0;
    const path = s.way(to, (o) => !Number.isNaN(s.net[o]!) && from(this.own[o]!), may);
    if (!path || path.length < 6) return 0;
    this.draw(path, quarter, width, when, open);
    this.tips.push(to);
    return s.net[to]!;
  }
  /** Shut a cell: from a loose end on to another line. */
  shut(tip: number, quarter: number, width: number, when: (d: number) => number, may?: (o: number) => boolean): void {
    const { s } = this, d = s.net[tip]!, here = s.at(tip);
    const path = s.way(tip, (o) => !Number.isNaN(s.net[o]!) && Math.abs(s.net[o]! - d) + s.at(o).distanceTo(here) > 3.2, (o) => (Number.isNaN(s.net[o]!) || Math.abs(s.net[o]! - d) + s.at(o).distanceTo(here) > 3.2) && (!may || may(o)));
    if (!path || path.length < 6 || path.length > 130) return;
    this.draw(path.reverse(), quarter, width, when, false);
  }
  private draw(path: number[], quarter: number, width: number, when: (d: number) => number, open: boolean): void {
    const { s } = this, d0 = s.net[path[0]!]!, d = [d0];
    for (let i = 1; i < path.length; i++) d.push(d[i - 1]! + s.far(path[i - 1]!, path[i]!));
    path.forEach((o, i) => { if (Number.isNaN(s.net[o]!)) { s.net[o] = d[i]!; this.own[o] = quarter; } if (i % 8 === 0) this.spots.push(s.at(o)); });
    // Straight from kink to kink, as stone breaks.
    const pts = path.map((o, i) => { const v = new THREE.Vector3(); let n = 0; for (let k = Math.max(0, i - 1); k <= Math.min(path.length - 1, i + 1); k++) { v.add(s.at(path[k]!)); n++; } return i === 0 || i === path.length - 1 ? s.at(o) : v.divideScalar(n); });
    const keep = new Set([0, path.length - 1]), line3 = new THREE.Line3(), q = new THREE.Vector3();
    const cut = (a: number, b: number) => {
      line3.set(pts[a]!, pts[b]!);
      let far = 0, at = -1;
      for (let i = a + 1; i < b; i++) { const e = line3.closestPointToPoint(pts[i]!, true, q).distanceTo(pts[i]!); if (e > far) { far = e; at = i; } }
      if (at > 0 && (far > 0.055 || pts[a]!.distanceTo(pts[b]!) > 1.6)) { keep.add(at); cut(a, at); cut(at, b); }
    };
    cut(0, path.length - 1);
    let k = [...keep].sort((a, b) => a - b);
    k = k.filter((i, j) => j === 0 || j === k.length - 1 || pts[i]!.distanceTo(pts[k[j - 1]!]!) > 0.16);
    const long = d.at(-1)! - d0;
    lines.push({
      p: k.map((i) => pts[i]!), d: k.map((i) => d[i]!), quarter, bones: this.bones, when,
      n: k.map((i) => { const v = new THREE.Vector3(); for (let j = Math.max(0, i - 4); j <= Math.min(path.length - 1, i + 4); j++) v.add(new THREE.Vector3().fromArray(s.nor, path[j]! * 3)); return v.normalize(); }),
      wide: k.map((i) => { const on = d[i]! - d0; return width * (0.86 + 0.28 * hash(i, path[0]!, 5, 4)) * (open ? 0.35 + 0.65 * step(0, Math.min(5, long * 0.6), long - on) : 1); }),
    });
  }
  /** The candidate farthest from every line so far, so the net fills evenly. */
  gap(tries: number, pick: () => number): number {
    let best = -1, far = -1;
    for (let i = 0; i < tries; i++) {
      const o = pick();
      if (o < 0 || this.s.cost[o] === Infinity) continue;
      const p = this.s.at(o), d = this.spots.reduce((m, q) => Math.min(m, q.distanceToSquared(p)), 1e9);
      if (d > far) { far = d; best = o; }
    }
    return best;
  }
}

interface Out { pos: number[]; look: number[]; bone: number[]; ix: number[] }
/** Cut every line out of the triangles it lies on. */
function cut(meshes: Mesh[], out: Out, bones: string[]): void {
  const CELL = 1.2, grid = new Map<string, Array<[Mesh, number]>>(), key = (x: number, y: number, z: number, b: string) => `${b},${Math.floor(x / CELL)},${Math.floor(y / CELL)},${Math.floor(z / CELL)}`;
  for (const m of meshes) for (let t = 0; t < m.ix.length; t += 3) {
    const lo = [9e9, 9e9, 9e9], hi = [-9e9, -9e9, -9e9];
    for (let k = 0; k < 3; k++) for (let c = 0; c < 3; c++) { const v = m.p[m.ix[t + k]! * 3 + c]!; lo[c] = Math.min(lo[c]!, v); hi[c] = Math.max(hi[c]!, v); }
    for (let x = Math.floor(lo[0]! / CELL); x <= Math.floor(hi[0]! / CELL); x++) for (let y = Math.floor(lo[1]! / CELL); y <= Math.floor(hi[1]! / CELL); y++) for (let z = Math.floor(lo[2]! / CELL); z <= Math.floor(hi[2]! / CELL); z++) {
      const k = `${m.bone},${x},${y},${z}`; (grid.get(k) ?? grid.set(k, []).get(k)!).push([m, t]);
    }
  }
  const weld = new Map<string, number>(), T = new THREE.Vector3(), N = new THREE.Vector3(), B = new THREE.Vector3(), v = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), fn = new THREE.Vector3();
  for (const l of lines) {
    const dir = l.p.slice(1).map((p, i) => p.clone().sub(l.p[i]!).normalize());
    for (let i = 0; i + 1 < l.p.length; i++) {
      const P = l.p[i]!, Q = l.p[i + 1]!, long = P.distanceTo(Q);
      T.copy(dir[i]!); N.copy(l.n[i]!).add(l.n[i + 1]!); N.addScaledVector(T, -N.dot(T)).normalize(); B.crossVectors(N, T);
      // It ends where the next begins: on the plane half way round the corner.
      const from = T.clone().add(dir[i - 1] ?? T).normalize(), to = T.clone().add(dir[i + 1] ?? T).normalize(), seen = new Set<string>();
      const over = dir[i - 1] ? 0 : 0.02, past = dir[i + 1] ? 0 : 0.02;
      for (const bone of l.bones) {
        const cells = new Set<string>();
        for (let k = 0; k <= 4; k++) for (const s of [-1, 1]) for (const h of [-0.3, 0.3]) { v.copy(P).lerp(Q, k / 4).addScaledVector(B, s * REACH).addScaledVector(N, h); cells.add(key(v.x, v.y, v.z, bone)); }
        for (const c of cells) for (const [m, t] of grid.get(c) ?? []) {
          const id = `${meshes.indexOf(m)}:${t}`;
          if (seen.has(id)) continue;
          seen.add(id);
          let poly = [0, 1, 2].map((k) => new THREE.Vector3().fromArray(m.p, m.ix[t + k]! * 3));
          fn.crossVectors(a.subVectors(poly[1]!, poly[0]!), b.subVectors(poly[2]!, poly[0]!)).normalize();
          if (fn.dot(N) < 0.2) continue;
          const planes: Array<(p: THREE.Vector3) => number> = [
            (p) => v.subVectors(p, P).dot(from) + over, (p) => -v.subVectors(p, Q).dot(to) + past, (p) => REACH - v.subVectors(p, P).dot(B), (p) => REACH + v.subVectors(p, P).dot(B), (p) => 0.45 - v.subVectors(p, P).dot(N), (p) => 0.45 + v.subVectors(p, P).dot(N),
          ];
          for (const f of planes) {
            const next: THREE.Vector3[] = [];
            poly.forEach((p, k) => { const q = poly[(k + 1) % poly.length]!, x = f(p), y = f(q); if (x >= 0) next.push(p); if ((x > 0 && y < 0) || (x < 0 && y > 0)) next.push(p.clone().lerp(q, x / (x - y))); });
            poly = next;
            if (poly.length < 3) break;
          }
          if (poly.length < 3) continue;
          const ids = poly.map((p) => {
            v.subVectors(p, P);
            const along = Math.min(1, Math.max(0, v.dot(T) / long)), across = v.dot(B) / REACH, w = l.wide[i]! + (l.wide[i + 1]! - l.wide[i]!) * along, when = l.when(l.d[i]! + (l.d[i + 1]! - l.d[i]!) * along);
            const look = [Math.round((across * 0.5 + 0.5) * 255), Math.round(Math.min(1, w / REACH) * 255), Math.round(Math.min(1, when) * 255), l.quarter * 85];
            const at = [p.x, p.y, p.z].map((x) => Math.round(x * 500)), k = `${bone}|${at}|${look[0]! >> 1},${look[2]! >> 1},${look[3]}`;
            let n = weld.get(k);
            if (n === undefined) { n = out.bone.length; weld.set(k, n); out.pos.push(...at); out.look.push(...look); out.bone.push(bones.indexOf(bone)); }
            return n;
          });
          for (let k = 1; k + 1 < ids.length; k++) if (ids[0] !== ids[k] && ids[k] !== ids[k + 1] && ids[0] !== ids[k + 1]) out.ix.push(ids[0]!, ids[k]!, ids[k + 1]!);
        }
      }
    }
  }
}

export default async ({ scene, camera, day }: { scene: THREE.Scene; camera: THREE.PerspectiveCamera; day: () => void }) => {
  const raw = gunzipSync(readFileSync(`${MODEL}/giant.glb.gz`));
  const file = await new GLTFLoader().parseAsync(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer, '');
  file.scene.updateMatrixWorld(true);
  const body = await loadGiantBody();
  const shade = (name: string) => ((body.root.getObjectByName(name) as THREE.Mesh).material as THREE.MeshStandardMaterial).aoMap!.image as Picture;
  const landShade = shade('giant-land'), chitinShade = shade('giant-chitin');
  const dark = (p: Picture, u: number, v: number) => { const x = Math.floor(((u % 1) + 1) % 1 * p.width), y = Math.min(p.height - 1, Math.max(0, Math.floor(v * p.height))); return 1 - p.data[(y * p.width + x) * 4]! / 255; };

  const parts = new Map<string, Mesh[]>();
  file.scene.traverse((o) => {
    const mesh = o as THREE.Mesh, about = o.userData as { bone: string; uv: number; name: string; at?: number };
    if (!mesh.isMesh || about.at !== undefined) return;
    const arm = /^arm_(\w+)$/.exec(about.bone), sides = arm ? ARMS.map((l, i) => ({ bone: `arm${i}_${arm[1]}`, flip: l.side < 0 })) : [{ bone: about.bone, flip: false }];
    for (const { bone, flip } of sides) {
      // As floats first: the file's own numbers are 16 bits, and a moved one would not fit.
      const get = (n: string) => { const at = mesh.geometry.getAttribute(n)!; return Float32Array.from({ length: at.count * at.itemSize }, (_, i) => at.getComponent(Math.floor(i / at.itemSize), i % at.itemSize)); };
      const g = new THREE.BufferGeometry();
      for (const n of ['position', 'normal']) g.setAttribute(n, new THREE.BufferAttribute(get(n), 3));
      g.applyMatrix4(flip ? new THREE.Matrix4().makeScale(-1, 1, 1).multiply(mesh.matrixWorld) : mesh.matrixWorld);
      const ix = Uint32Array.from(mesh.geometry.index!.array), uv = get('uv').map((x) => x * about.uv);
      if (flip) for (let i = 0; i < ix.length; i += 3) [ix[i + 1], ix[i + 2]] = [ix[i + 2]!, ix[i + 1]!];
      const m = { p: g.getAttribute('position').array as Float32Array, n: g.getAttribute('normal').array as Float32Array, uv, ix, bone }, name = arm ? bone : about.name;
      parts.set(name, [...parts.get(name) ?? [], m]);
    }
  });
  const LIMB = 0.6; // when a third of the shell is done and its claw begins

  // The shell: round it and down it, from the crown to the foot of its cliff.
  const curve = [...PROFILE].reverse(), run = [0];
  for (let i = 1; i < curve.length; i++) run.push(run[i - 1]! + Math.hypot(curve[i]![0] - curve[i - 1]![0], curve[i]![1] - curve[i - 1]![1]));
  const down = (r: number, y: number): [number, number] => {
    let best = 1e9, s = 0, out = 0;
    for (let i = 1; i < curve.length; i++) {
      const [ar, ay] = curve[i - 1]!, [br, by] = curve[i]!, dr = br - ar, dy = by - ay, l = Math.hypot(dr, dy), k = Math.min(1, Math.max(0, ((r - ar) * dr + (y - ay) * dy) / (l * l))), e = Math.hypot(r - ar - k * dr, y - ay - k * dy);
      if (e < best) { best = e; s = run[i - 1]! + k * l; out = ((r - ar) * -dy + (y - ay) * dr) / l; }
    }
    return [s, out];
  };
  const END = run[curve.findIndex(([r]) => r === 21.4)]!, ROUND = 2400, CELL = 0.06, rows = Math.ceil(END / CELL), top = run[1]! + 0.25;
  const shell = new Sheet(ROUND, rows, true);
  for (const m of parts.get('ground')!) shell.lay(m, (x, y, z) => { const { r, a } = shellAt(x, z), [s, out] = down(r, y); return [a / (2 * Math.PI) * ROUND, s / CELL, out]; });
  const cliff = new Uint8Array(ROUND * rows);
  for (let o = 0; o < cliff.length; o++) cliff[o] = Math.abs(shell.nor[o * 3 + 1]!) < 0.72 * Math.hypot(shell.nor[o * 3]!, shell.nor[o * 3 + 1]!, shell.nor[o * 3 + 2]!) ? 1 : 0;
  shell.price((x, y, z, u, v, o) => {
    if (Math.floor(o / ROUND) * CELL < top) return Infinity;
    // Joints of large stones, their edges made ragged by small ones, and the cracks that are painted.
    const crack = step(0.10, 0.34, dark(landShade, u, v)), whole = step(0.02, 0.34, joint(x, y, z, cliff[o] ? 3.6 : 4.4, 0.7)), rough = step(0.01, 0.12, joint(x + 9, y, z, 1.05));
    return 0.2 + (cliff[o] ? 2.2 : 2.4) * whole * (1 - 0.8 * crack) + (cliff[o] ? 2.0 * (1 - crack) + 0.5 * rough : 1.7 * rough);
  });
  const cell = (a: number, s: number) => Math.min(rows - 1, Math.max(0, Math.round(s / CELL))) * ROUND + ((Math.round(a / (2 * Math.PI) * ROUND) % ROUND) + ROUND) % ROUND;
  const angle = (o: number) => (o % ROUND) / ROUND * 2 * Math.PI, turn = (a: number, b: number) => Math.abs(((a - b + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI);
  const island = new Net(shell, ['body']), THIRD = 59 * Math.PI / 180, foot = END - 0.3, far = [0, 0, 0, 0];
  const when = (q: number) => (d: number) => (q === 0 ? 1 : LIMB) * d / Math.max(1, far[q]!);
  CRYSTALS.forEach((c, q) => {
    const mine = (o: number) => turn(angle(o), c.a) < THIRD, only = (k: number) => k === q, grow = (to: number, w: number) => { far[q] = Math.max(far[q]!, island.grow(to, q, only, w, when(q), mine)); };
    const [s0] = down(c.r, footOf(c).y);
    for (let k = 0; k < 8; k++) island.start(cell(c.a + Math.cos(k / 4 * Math.PI) * 0.16, s0 + Math.sin(k / 4 * Math.PI) * 0.7), q);
    for (const k of [0, -0.62, 0.62, -0.9, 0.9, -0.3, 0.32]) grow(cell(c.a + THIRD * (k + 0.06 * (rnd() - 0.5)), foot), 0.030);
    const pick = (wild: number) => () => { const o = cell(c.a + THIRD * 0.95 * (rnd() * 2 - 1), top + (foot - top) * Math.sqrt(rnd())); return cliff[o] || rnd() < wild ? o : -1; };
    for (let k = 0; k < 16; k++) grow(island.gap(40, pick(0.03)), 0.023);
  });
  // The great crystal's share fills what is left, and closes the cells.
  const any = () => true, all = () => { const o = cell(rnd() * 2 * Math.PI, top + (foot - top) * Math.sqrt(rnd())); return cliff[o] || rnd() < 0.05 ? o : -1; };
  far[3] = Math.max(far[0]!, far[1]!, far[2]!) + 6;
  const loose = [...island.tips];
  for (let k = 0; k < 46; k++) island.grow(island.gap(60, all), 3, any, 0.022, when(3));
  for (const tip of [...loose.filter((o) => Math.floor(o / ROUND) * CELL < foot - 0.5), ...island.tips.slice(loose.length)]) if (rnd() < 0.75) island.shut(tip, 3, 0.019, when(3));

  // The claws, each from its shoulder out: the first line and its branches with that side's crystal, the rest with the great one.
  const total = ARMS[0]!.upper + ARMS[0]!.fore + ARMS[0]!.claw;
  ARMS.forEach((arm, i) => {
    const quarter = i === 0 ? 2 : 1;
    ([['upper', 0, arm.upper, 7], ['fore', arm.upper, arm.fore, 9], ['claw', arm.upper + arm.fore, arm.claw, 12], ['thumb', arm.upper + arm.fore + 5.4, 7, 4]] as const).forEach(([name, base, long, more]) => {
      const bone = `arm${i}_${name}`, W = 220, H = Math.ceil(long / 0.08), s = new Sheet(W, H, true);
      for (const m of parts.get(bone)!) s.lay(m, (x, y, z) => [(Math.atan2(x, z) / (2 * Math.PI) + 1) * W % W, y / 0.08, Math.hypot(x, z)]);
      // Not in the dark joint, nor out on the bare tip.
      const lo = name === 'thumb' ? 0.8 : 1.9, hi = name === 'claw' ? long - 2.6 : name === 'thumb' ? long - 1.6 : long - 0.5;
      s.price((x, y, z, u, v) => (y < lo || y > hi ? Infinity : 0.2 + 4 * step(0.02, 0.26, joint(x + i * 31, y + base, z, 2.5)) * (1 - 0.6 * step(0.06, 0.3, dark(chitinShade, u, v))) + 1.1 * step(0.01, 0.1, joint(x + i * 31, y + base + 9, z, 0.8))));
      const net = new Net(s, [bone]), on = (turnAt: number, y: number) => Math.min(H - 1, Math.max(0, Math.round(y / 0.08))) * W + ((Math.round(turnAt * W) % W) + W) % W;
      const time = (d: number) => LIMB + (1 - LIMB) * (base + d) / total, late = (d: number) => LIMB * 0.9 + (1 - LIMB * 0.9) * (base + d) / total;
      const front = arm.side > 0 ? 0.12 : 0.88; // the face it turns to whoever stands before it
      for (const [k, t] of [front, front + 0.33, front + 0.66].entries()) {
        net.start(on(t, lo + 0.1), quarter, lo);
        net.grow(on(t + (rnd() - 0.5) * 0.16, hi - 0.1), quarter, (q) => q === quarter, k ? 0.022 : 0.028, time);
      }
      const pick = () => on(rnd(), lo + (hi - lo) * rnd());
      for (let k = 0; k < more; k++) net.grow(net.gap(30, pick), k % 2 ? 3 : quarter, k % 2 ? any : (q) => q === quarter, 0.019, k % 2 ? late : time);
      const ends = [...net.tips];
      for (let k = 0; k < more; k++) net.grow(net.gap(30, pick), 3, any, 0.018, late);
      for (const tip of [...ends.slice(3), ...net.tips.slice(ends.length)]) if (rnd() < 0.7) net.shut(tip, 3, 0.017, late);
    });
  });

  // Its face, when gold has come round the shell: from under the rim, round the eyes and down the cheeks.
  {
    const W = 520, H = 80, s = new Sheet(W, H, false), X = (x: number) => (x + 15.6) / 0.06, Y = (y: number) => (0.1 - y) / 0.06;
    for (const m of parts.get('face')!) s.lay(m, (x, y, z) => [X(x), Y(y), z]);
    s.price((x, y, z, u, v) => (dark(chitinShade, u, v) > 0.42 ? Infinity : 0.25 + 4 * step(0.02, 0.24, joint(x, y, z, 2.2)) * (1 - 0.7 * step(0.05, 0.3, dark(chitinShade, u, v)))));
    const net = new Net(s, ['body']), on = (x: number, y: number) => Math.round(Y(y)) * W + Math.round(X(x)), late = (d: number) => 0.6 + 0.4 * Math.min(1, d / 9);
    // The first crystal stands at the back: whoever fights before the giant would see nothing of its share, so the cheeks are its.
    for (const side of [-1, 1]) for (const x of [1.4, 4.2, 9.4, 12.6]) { const q = x > 9 ? 0 : 3; net.start(on(side * x, -0.35), q); net.grow(on(side * (x + (rnd() - 0.3) * 1.6), x < 3 ? -1.2 : -4.0), q, any, 0.024, late); }
    for (let k = 0; k < 12; k++) net.grow(net.gap(30, () => on((rnd() * 2 - 1) * 14, -0.5 - 3.6 * rnd())), 3, any, 0.019, late);
    for (const tip of net.tips.slice(8)) if (rnd() < 0.7) net.shut(tip, 3, 0.017, late);
  }

  const bones = ['body', ...ARMS.flatMap((_, i) => ['upper', 'fore', 'claw', 'thumb'].map((n) => `arm${i}_${n}`))], out: Out = { pos: [], look: [], bone: [], ix: [] };
  cut([...parts.entries()].filter(([n]) => n === 'ground' || n === 'face' || n.startsWith('arm')).flatMap(([, m]) => m), out, bones);
  const verts = out.bone.length;
  if (verts > 65535) throw new Error(`${verts} corners do not fit 16 bits`);
  // Each kind of number together, and each as its step from the last: they pack to half the size.
  const order = Int16Array.from(out.pos), plain = Buffer.concat([
    Buffer.from(Uint32Array.of(verts, out.ix.length).buffer),
    ...[0, 1, 2].map((c) => Buffer.from(Int16Array.from({ length: verts }, (_, i) => order[i * 3 + c]! - (i ? order[(i - 1) * 3 + c]! : 0)).buffer)),
    Buffer.from(Int16Array.from(out.ix, (x, i) => (x - (i ? out.ix[i - 1]! : 0)) << 16 >> 16).buffer),
    ...[0, 1, 2, 3].map((c) => Buffer.from(Uint8Array.from({ length: verts }, (_, i) => out.look[i * 4 + c]!))),
    Buffer.from(Uint8Array.from(out.bone)),
  ]);
  const packed = gzipSync(plain, { level: 9 });
  writeFileSync(`${MODEL}/gold.bin.gz`, packed);
  const long = lines.reduce((s, l) => s + l.d.at(-1)! - l.d[0]!, 0), share = [0, 1, 2, 3].map((q) => Math.round(lines.filter((l) => l.quarter === q).reduce((s, l) => s + l.d.at(-1)! - l.d[0]!, 0)));
  console.log(`gold: ${lines.length} lines, ${Math.round(long)} m (by crystal ${share.join(', ')}), ${verts} corners, ${out.ix.length / 3} triangles, ${(packed.length / 1024).toFixed(0)} KB`);

  day();
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(out.pos, (x) => x / 500), 3));
  g.setAttribute('color', new THREE.BufferAttribute(Float32Array.from({ length: verts * 3 }, (_, i) => { const v = Math.floor(i / 3), core = Math.abs(out.look[v * 4]! / 127.5 - 1) < 0.5 ? 1 : 0.6; return core * [[1, 0.2, 0.1], [0.1, 0.6, 1], [0.2, 1, 0.3], [1, 0.8, 0.1]][out.look[v * 4 + 3]! / 85]![i % 3]!; }), 3));
  g.setIndex(out.ix);
  const back = new Map(bones.map((b, i) => [i, b]));
  // The bones' own places are the animation's: here each claw is drawn where the loose pose has it.
  const at = g.getAttribute('position') as THREE.BufferAttribute, v = new THREE.Vector3();
  for (let i = 0; i < verts; i++) { const b = back.get(out.bone[i]!)!; if (b !== 'body') { v.fromBufferAttribute(at, i).applyMatrix4(body.limbs[b as keyof typeof body.limbs].matrix); at.setXYZ(i, v.x, v.y, v.z); } }
  scene.add(body.root, new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })));
  body.root.position.y = 0;
  const e = (process.env.EYE ?? '20,16,60').split(',').map(Number), l = (process.env.LOOK ?? '0,5,0').split(',').map(Number);
  camera.position.set(e[0]!, e[1]!, e[2]!); camera.lookAt(l[0]!, l[1]!, l[2]!);
};
