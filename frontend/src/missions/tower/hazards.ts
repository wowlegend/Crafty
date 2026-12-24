// hazards.ts: what hurts in the tower and is not alive: the bed of thorns on the library's far ceiling, at its place in
// the tower's own frame, and the wave a stomp of the tortoise sends over the hall's floor.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { clayOf, shaped } from './clay.ts';
import { plain } from './surfaces.ts';
import { THORNS, ROOMS, inOctagon } from './plan.ts';
import { turned, bar, laid, put, mesh } from './shapes.ts';
import type { V3 } from './shapes.ts';
import { TAU, clamp01, smooth, seeded } from '../../utils/maths.ts';

const lying = -Math.PI / 2;
// ------------------------------------------------------------------------------------- the library's thorns

/** What lies deep in the bed: stems over stems going down into the dark, drawn once into a picture 2 m across. */
function thicket() {
  const N = 256, high = new Float32Array(N * N), hue = new Float32Array(N * N), rand = seeded(5), wrap = (v: number) => ((v % N) + N) % N;
  for (let k = 0; k < 110; k++) { // each lies over the ones before it
    let x = rand() * N, y = rand() * N, way = rand() * TAU; const curl = (rand() - 0.5) * 0.09, r = 3 + rand() * 6, lift = 0.15 + (k / 110) * 0.6, tone = rand();
    for (let i = 0; i < 90; i++) {
      for (let dy = -Math.ceil(r); dy <= r; dy++) for (let dx = -Math.ceil(r); dx <= r; dx++) {
        const d = (dx * dx + dy * dy) / (r * r), o = wrap(Math.round(y) + dy) * N + wrap(Math.round(x) + dx), h = lift + 0.25 * Math.sqrt(Math.max(0, 1 - d));
        if (d < 1 && h > high[o]) { high[o] = h; hue[o] = tone; }
      }
      way += curl + (rand() - 0.5) * 0.12; x += Math.cos(way) * 1.6; y += Math.sin(way) * 1.6;
    }
  }
  const face = new Uint8Array(N * N * 4), lean = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const o = y * N + x, h = high[o], l = 0.06 + 1.05 * h ** 2.1, v = clamp01(hue[o] * 2.4 - 1);
    face.set([l * (50 + 60 * v), l * (112 - 52 * v), l * (66 + 60 * v), 255], o * 4);
    lean.set([128 - clamp01(0.5 + (high[y * N + wrap(x + 1)] - high[y * N + wrap(x - 1)]) * 2.4) * 200 + 100, 128 - clamp01(0.5 + (high[wrap(y + 1) * N + x] - high[wrap(y - 1) * N + x]) * 2.4) * 200 + 100, 215, 255], o * 4);
  }
  return { face, lean };
}
function thicketOf({ face, lean }: ReturnType<typeof thicket>) {
  const N = 256;
  const skin = (data: Uint8Array<ArrayBuffer>, space: THREE.ColorSpace) => { const t = new THREE.DataTexture(data, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(0.5, 0.5); t.colorSpace = space; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t; };
  return new THREE.MeshStandardMaterial({ map: skin(face, THREE.SRGBColorSpace), normalMap: skin(lean, THREE.NoColorSpace), color: '#8E98B4', roughness: 0.65 });
}

/** The bed's shapes, and the picture of its depths. */
export function thornsClay() {
  const rand = seeded(35), [x0, x1] = THORNS.x, [z0, z1] = THORNS.z, parts: THREE.BufferGeometry[] = [], DEEP = 0.7;
  const green = new THREE.Color('#2E6B3C'), violet = new THREE.Color('#6A3A78'), pale = new THREE.Color('#F2E2BC'), red = new THREE.Color('#E0322E'), c = new THREE.Color();
  const paint = (g: THREE.BufferGeometry, colour: (depth: number, i: number) => THREE.Color) => { // colour(depth 0..1, i) for each corner
    const p = g.getAttribute('position'), a = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) colour(clamp01(p.getY(i) / DEEP), i).toArray(a, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    parts.push(g);
  };
  const held = (v: number, a: number, b: number, m: number) => Math.min(b - m, Math.max(a + m, v));
  // Built growing up from y = 0, turned over at the end. First its depths, a lumpy mat, so no floor shows through.
  const mat = new THREE.PlaneGeometry(x1 - x0, z1 - z0, 14, 16).rotateX(lying), mp = mat.getAttribute('position');
  for (let i = 0; i < mp.count; i++) { const edge = Math.abs(mp.getX(i)) > (x1 - x0) / 2 - 0.01 || Math.abs(mp.getZ(i)) > (z1 - z0) / 2 - 0.01; mp.setY(i, edge ? 0 : 0.05 + 0.24 * rand()); }
  const bed = laid(mat.translate((x0 + x1) / 2, 0, (z0 + z1) / 2), 1.5);

  const up = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3(), at = new THREE.Vector3(), along = new THREE.Vector3(), turn = new THREE.Quaternion();
  // A stem that starts at (x, z), rises to `high` and dives again, its thorns leaning along it.
  const stem = (x: number, z: number, long: number, thick: number, high: number, sides: number, steps: number, thorns: number) => {
    let way = Math.atan2((z0 + z1) / 2 - z, (x0 + x1) / 2 - x) + (rand() - 0.5) * 4.4;
    const curl = (rand() < 0.5 ? -1 : 1) * (0.25 + 0.5 * rand()), points: V3[] = [], n = 7;
    for (let i = 0; i < n; i++) {
      const q = i / (n - 1), end = i === 0 || i === n - 1, y = (high - thick) * Math.sin(Math.PI * (0.05 + 0.9 * q)) ** 0.6 * (0.62 + 0.38 * rand());
      points.push([held(x, x0, x1, thick), end ? -0.14 : y, held(z, z0, z1, thick)]);
      way += curl + (rand() - 0.5) * 0.5; x += (Math.cos(way) * long) / n; z += (Math.sin(way) * long) / n;
    }
    const size = (q: number) => thick * (1.1 - 0.5 * q) * (1 + 0.1 * Math.sin(q * 37)), hue = rand();
    paint(bar(points, size, sides, steps, { crease: 1.5 }), (d) => c.copy(green).lerp(violet, clamp01(hue * 1.5 - 0.4 + d * 0.4)).multiplyScalar(0.4 + 0.75 * d));
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), false, 'centripetal');
    for (let i = 0; i < thorns; i++) {
      const q = 0.06 + (0.88 * (i + rand() * 0.7)) / thorns, r = size(q), h = Math.min(0.26, thick * 3) * (0.6 + 0.5 * rand());
      curve.getPointAt(q, at); curve.getTangentAt(q, along);
      dir.set(rand() - 0.5, rand() * 0.9 - 0.1, rand() - 0.5).cross(along).cross(along).negate().normalize();
      if (dir.y < -0.2) dir.negate();
      dir.addScaledVector(along, 0.4).normalize();
      if (at.y < 0.05 || at.y + dir.y * (r + h) > DEEP) continue;
      const g = turned([[h * 0.17, 0], [0, h]], 4, { crease: 1.6 }).applyQuaternion(turn.setFromUnitVectors(up, dir)).translate(at.x + dir.x * r * 0.8, at.y + dir.y * r * 0.8, at.z + dir.z * r * 0.8);
      const p = g.getAttribute('position');
      paint(g, (_, k) => c.copy(violet).lerp(pale, clamp01(0.45 + (Math.hypot(p.getX(k) - at.x, p.getY(k) - at.y, p.getZ(k) - at.z) - r) / h)));
    }
    return curve;
  };
  // One start in each square of a grid, so the bed is as thick at its edges as in its middle.
  const sown = (nx: number, nz: number, grow: (x: number, z: number) => void) => {
    for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) {
      const x = x0 + ((i + rand()) / nx) * (x1 - x0), z = z0 + ((k + rand()) / nz) * (z1 - z0);
      if (inOctagon(ROOMS.library.a, x, z, 0.3)) grow(x, z);
    }
  };
  sown(7, 9, (x, z) => stem(x, z, 2.4 + rand() * 1.8, 0.07 + rand() * 0.045, 0.4 + rand() * 0.26, 6, 11, 9));
  sown(5, 6, (x, z) => {
    const curve = stem(x, z, 1.2 + rand(), 0.03, 0.5 + rand() * 0.16, 4, 7, 4);
    curve.getPointAt(0.35 + rand() * 0.3, at);
    // A bud: closed petals over a green cup.
    const bud = turned([[0, -0.05], [0.05, -0.015], [0.066, 0.025], [0.05, 0.07], [0, 0.125]], 6, { lobes: 3, twist: 9, crease: 1.4 }), v = bud.getAttribute('uv');
    paint(put(bud, at.x, Math.min(at.y + 0.02, DEEP - 0.13), at.z, (rand() - 0.5) * 0.9, 0, (rand() - 0.5) * 0.9), (_, k) => c.copy(v.getY(k) < 0.06 ? green : red));
  });
  return { bed: clayOf(bed), bramble: clayOf(mergeGeometries(parts)), ...thicket() };
}
/** The bed of thorns on the library's far ceiling, at its place in the tower, hanging toward -n. */
export function buildThorns(made = thornsClay()): { group: THREE.Group; set: () => void } {
  const [z0, z1] = THORNS.z, group = new THREE.Group(), turnedOver = new THREE.Group();
  turnedOver.add(mesh([shaped(made.bed)], plain('thicket', () => thicketOf(made)), { cast: false }), mesh([shaped(made.bramble)], plain('bramble', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }))));
  turnedOver.rotation.x = Math.PI; // about the bed's own middle, so it still covers the same floor
  turnedOver.position.set(0, THORNS.n, z0 + z1);
  group.add(turnedOver);
  return { group, set() {} };
}

// --------------------------------------------------------------------------------------------- a stomp's wave

/** Soft clumps for the dust's edge, the same going round. */
function clumps() {
  const W = 128, H = 32, data = new Uint8Array(W * H * 4).fill(255), rand = seeded(90), clear = new Float32Array(W * H).fill(1);
  for (let k = 0; k < 110; k++) {
    const cx = rand() * W, cy = 4 + rand() * 20, r = 4 + rand() * 7, a = 0.4 + rand() * 0.5;
    for (let y = Math.max(0, Math.ceil(cy - r)); y < Math.min(H, cy + r); y++) for (let x = Math.ceil(cx - r); x < cx + r; x++) {
      const d2 = ((x - cx) ** 2 + (y - cy) ** 2) / (r * r);
      if (d2 < 1) clear[y * W + ((x + W) % W)] *= 1 - a * (1 - d2) ** 2;
    }
  }
  for (let i = 0; i < W * H; i++) data[i * 4 + 3] = 255 * (1 - clear[i]);
  const t = new THREE.DataTexture(data, W, H);
  t.wrapS = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

/** The wave a stomp sends over the floor. set({ r, k }): its radius in metres (0: not there) and how spent it is, 0..1. */
export function buildRing(): { group: THREE.Group; set: (state: { r?: number; k?: number }) => void } {
  const group = new THREE.Group(), N = 84, rand = seeded(11);
  const phase = [rand() * TAU, rand() * TAU, rand() * TAU];
  const lump = Float32Array.from({ length: N + 1 }, (_, i) => { const a = (i / N) * TAU; return 1 + 0.13 * Math.sin(5 * a + phase[0]) + 0.1 * Math.sin(11 * a + phase[1]) + 0.08 * Math.sin(23 * a + phase[2]); });
  // Across the wave, from its foot outward to its tail: [metres from the crest, height, brightness, how clear].
  const layer = (across: readonly (readonly [out: number, high: number, bright: number, clear: number])[], material: THREE.Material, [cr, cg, cb]: V3) => {
    const n = across.length, pos = new Float32Array((N + 1) * n * 3), col = new Float32Array((N + 1) * n * 4), uv = new Float32Array((N + 1) * n * 2), index: number[] = [];
    for (let i = 0; i <= N; i++) for (let j = 0; j < n; j++) {
      const o = i * n + j; col.set([cr * across[j][2], cg * across[j][2], cb * across[j][2], across[j][3]], o * 4); uv.set([(i / N) * 7, j / (n - 1)], o * 2);
      if (i < N && j + 1 < n) index.push(o, o + 1, o + n + 1, o, o + n + 1, o + n);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 4)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(index);
    const m = new THREE.Mesh(g, material);
    m.frustumCulled = false;
    group.add(m);
    return (r: number, high: number) => {
      for (let i = 0, o = 0; i <= N; i++) {
        const a = (i / N) * TAU, c = Math.cos(a), s = Math.sin(a);
        for (let j = 0; j < n; j++, o += 3) { const q = Math.max(0, r + across[j][0] * (0.8 + 0.2 * lump[i])); pos[o] = c * q; pos[o + 1] = across[j][1] * high * lump[i]; pos[o + 2] = s * q; }
      }
      g.attributes.position.needsUpdate = true;
    };
  };
  const clear = { transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, vertexColors: true };
  const dust = new THREE.MeshBasicMaterial({ ...clear, map: clumps() }), light = new THREE.MeshBasicMaterial({ ...clear, blending: THREE.AdditiveBlending });
  const layers = [layer([[0.42, 0.01, 1, 0.7], [0.34, 0.16, 1, 1], [0.2, 0.34, 1.02, 1], [0, 0.46, 1.05, 0.95], [-0.3, 0.4, 0.9, 0.8], [-0.8, 0.2, 0.8, 0.55], [-1.5, 0.02, 0.7, 0]], dust, [0.93, 0.76, 0.5]),
    layer([[1.3, 0.012, 1, 0], [0.5, 0.014, 1, 0.45], [0.4, 0.05, 1, 0.95], [0.27, 0.22, 1, 0.5], [0.06, 0.4, 1, 0.12], [-0.06, 0.45, 1, 0]], light, [1, 0.66, 0.22])];
  const set = ({ r = 0, k = 0 }: { r?: number; k?: number }) => {
    group.visible = r > 0 && k < 1;
    if (!group.visible) return;
    const left = 1 - clamp01(k), high = (0.55 + 0.45 * left) * smooth(r / 0.8);
    dust.opacity = left ** 0.8; light.opacity = left ** 1.6;
    for (const l of layers) l(r, high);
  };
  set({});
  return { group, set };
}
