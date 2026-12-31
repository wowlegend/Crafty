// kite.ts: the Ember Kite: a swift's crescent of cloth in its flier's own colour, on a bow of bent ash, with a bar to hang from, a lantern at either
// tip and ribbons that stream behind. The same one is over the player's own head (TravelRig.tsx), over whoever is seen to fly (FriendKite.tsx) and
// on the watchtower (LookoutView.tsx). Forward is -z, up +y, and the middle is the eye of who hangs from it.
//
// One mesh and one program. The card moves the cloth and the ribbons, and paints them: seams, a mark, patches; and the sun comes through it.
import * as THREE from 'three';
import { MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import { Fn, abs, atan, attribute, clamp, cos, float, floor, fract, length, max, mix, mod, mx_noise_float, normalize, positionGeometry, positionPrevious, sin, smoothstep, step, transformNormalToView, uniform, varying, vec2, vec3 } from 'three/tsl';
import { skyFrameRef } from '../render/mood.ts';
import type { Triple } from '../types/place.ts';
import type { Float, Vec3 } from '../types/nodes.ts';

const WING = { half: 2.75, lift: 0.86, front: -2.25, chord: 1.6, sweep: 1.3, droop: 0.46, camber: 0.2 } as const;
/** Where the lines to a hero's own hands are tied, right side; the left mirrors it: a rib's lashing on the bow. */
export const CORD_AT = { x: WING.half / 3, y: WING.lift - WING.droop * (1 / 3) ** 2.1 - 0.05, z: WING.front + WING.sweep * (1 / 3) ** 1.9 } as const;
/** How far out the poles of a hanging bar meet the wing. */
const POLE_X = 0.62;
const BAYS = 6, RIBS = [-2 / 3, -1 / 3, 0, 1 / 3, 2 / 3];
/** What a corner is of. */
const CLOTH = 0, WOOD = 1, ROPE = 2, BRASS = 3, GLOW = 4, RIBBON = 5;

/** A point of the wing: u across the span (-1 to 1), v from the leading edge (0) to the trailing one (1). The cloth fills between the ribs. */
function wingPoint(u: number, v: number): Triple {
  const a = Math.abs(u), bay = Math.abs(Math.sin((a * Math.PI * BAYS) / 2)), full = Math.sin(Math.PI * Math.min(1, v * 1.12)) * (1 - a * 0.45);
  const front = WING.front + WING.sweep * a ** 1.9, chord = WING.chord * Math.sqrt(Math.max(0, 1 - a ** 2.6)) * (1 - 0.12 * bay * v) + 0.03;
  return [u * WING.half, WING.lift - WING.droop * a ** 2.1 + (WING.camber + 0.075 * bay) * full, front + chord * v];
}

/** `bar`: with the frame that somebody who is seen hangs from, its bar at `bar` over the eye. */
export function kiteGeometry(bar?: number) {
  const P: number[] = [], K: number[] = [], M: number[] = [], I: number[] = [];
  const corner = (p: readonly number[], u: number, v: number, kind: number, sway: number, far: number) => { P.push(p[0]!, p[1]!, p[2]!); K.push(u, v, kind); M.push(sway, far); return P.length / 3 - 1; };
  const U = 60, V = 10;
  for (let i = 0; i <= U; i++) for (let j = 0; j <= V; j++) { const u = -1 + (2 * i) / U, v = j / V; corner(wingPoint(u, v), u, v, CLOTH, v * v * (1 - 0.5 * (1 - Math.abs(Math.sin((u * Math.PI * BAYS) / 2)))), 0); }
  for (let i = 0; i < U; i++) for (let j = 0; j < V; j++) { const a = i * (V + 1) + j, b = a + V + 1; I.push(a, a + 1, b, b, a + 1, b + 1); }
  /** A round rod along `path`, `r` thick at each point. Its u is metres along it, its v how far round. */
  const rod = (path: readonly Triple[], r: (k: number) => number, kind: number, sides = 7) => {
    const at = P.length / 3;
    let gone = 0;
    path.forEach((p, i) => {
      const a = path[Math.max(0, i - 1)]!, b = path[Math.min(path.length - 1, i + 1)]!, d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
      const side = new THREE.Vector3(0, 1, 0).cross(d); if (side.lengthSq() < 0.02) side.set(1, 0, 0).cross(d); side.normalize();
      const up = d.clone().cross(side), thick = r(i / (path.length - 1));
      if (i) gone += Math.hypot(p[0] - path[i - 1]![0], p[1] - path[i - 1]![1], p[2] - path[i - 1]![2]);
      for (let s = 0; s <= sides; s++) { const w = (s / sides) * Math.PI * 2, c = Math.cos(w) * thick, n = Math.sin(w) * thick; corner([p[0] + side.x * c + up.x * n, p[1] + side.y * c + up.y * n, p[2] + side.z * c + up.z * n], gone, s / sides, kind, 0, 0); }
    });
    for (let i = 0; i < path.length - 1; i++) for (let s = 0; s < sides; s++) { const a = at + i * (sides + 1) + s, b = a + sides + 1; I.push(a, b, a + 1, a + 1, b, b + 1); }
  };
  const under = ([x, y, z]: Triple, by: number): Triple => [x, y - by, z];
  const between = (a: Triple, b: Triple, k: number): Triple => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  const bow = Array.from({ length: 31 }, (_, i) => under(wingPoint(-1 + (2 * i) / 30, 0), 0.012));
  rod(bow, (k) => 0.036 - 0.018 * Math.abs(k * 2 - 1), WOOD, 8);
  for (const u of RIBS) {
    rod(Array.from({ length: 9 }, (_, j) => under(wingPoint(u, (j / 8) * (u === 0 ? 1.02 : 0.97)), 0.02)), (k) => (u === 0 ? 0.026 : 0.017) * (1.1 - 0.5 * k), WOOD, 6);
    // Lashed to the bow.
    const p = under(wingPoint(u, 0), 0.012), l = under(wingPoint(u - 0.022, 0), 0.012), r = under(wingPoint(u + 0.022, 0), 0.012);
    rod([l, p, r], () => 0.047, ROPE, 8);
  }
  for (const s of [-1, 1]) {
    const tip = wingPoint(s, 0.4), hook: Triple = [tip[0] + s * 0.03, tip[1] - 0.02, tip[2]], low: Triple = [hook[0], hook[1] - 0.09, hook[2]];
    // A lantern at the tip: a cap, a flame between four bars, a foot.
    rod([hook, low], () => 0.006, BRASS, 5);
    rod([low, under(low, 0.03), under(low, 0.045)], (k) => 0.012 + 0.05 * k, BRASS, 8);
    for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + 0.4, x = Math.cos(a) * 0.046, z = Math.sin(a) * 0.046; rod([[low[0] + x, low[1] - 0.04, low[2] + z], [low[0] + x * 1.15, low[1] - 0.1, low[2] + z * 1.15], [low[0] + x, low[1] - 0.17, low[2] + z]], () => 0.006, BRASS, 4); }
    rod([0.05, 0.075, 0.11, 0.14, 0.158].map((d) => under(low, d)), (k) => 0.034 * Math.sin(Math.PI * Math.min(0.96, 0.12 + k * 0.84)) ** 0.7, GLOW, 8);
    rod([under(low, 0.165), under(low, 0.18), under(low, 0.195)], (k) => 0.055 - 0.03 * k, BRASS, 8);
    // Two ribbons from the tip, and one from either side of the tail.
    for (const [x0, y0, z0, long, wide] of [[tip[0] * 0.985, tip[1], tip[2] + 0.12, 1.5, 0.045], [tip[0] * 0.95, tip[1] + 0.01, tip[2] + 0.2, 1.05, 0.035], [s * 0.1, wingPoint(0.04, 1)[1], wingPoint(0.04, 1)[2] - 0.03, 1.7, 0.05]] as const) {
      const N = 14, at = P.length / 3;
      for (let i = 0; i <= N; i++) for (const w of [-1, 1]) { const k = i / N; corner([x0 + w * wide * (1 - k * 0.5), y0 - 0.1 * k * k * long, z0 + k * long], w, k, RIBBON, 0, k * long); }
      for (let i = 0; i < N; i++) { const a = at + i * 2; I.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    }
    if (bar !== undefined) {
      // What they hang from: a bar, held by a pole on each side from where the wing carries, stayed fore and aft with cord.
      const top: Triple = [s * POLE_X, wingPoint(POLE_X / WING.half, 0.42)[1] - 0.03, wingPoint(POLE_X / WING.half, 0.42)[2]], hold: Triple = [s * 0.4, bar, -WING_BACK_M - 0.1];
      rod([top, between(top, hold, 0.5), hold], () => 0.019, WOOD, 7);
      rod([between(top, hold, 0.93), between(top, hold, 1.03)], () => 0.028, ROPE, 7);
      rod([between(top, hold, 0), between(top, hold, 0.05)], () => 0.028, ROPE, 7);
      rod([hold, [s * 0.2, bar, hold[2]], [0, bar, hold[2]]], () => 0.02, WOOD, 7);
      rod([[s * 0.33, bar, hold[2]], [s * 0.18, bar, hold[2]]], () => 0.026, ROPE, 7);
      for (const [u, v] of [[0.03, 0.02], [0.4, 0.05], [0.33, 0.93]] as const) rod([hold, under(wingPoint(s * u, v), 0.02)], () => 0.005, ROPE, 4);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('part', new THREE.Float32BufferAttribute(K, 3));
  g.setAttribute('loose', new THREE.Float32BufferAttribute(M, 2));
  g.setIndex(I);
  g.computeVertexNormals();
  return g;
}
/** Over a body the wing sits this much further back than over an eye that has to see it. */
export const WING_BACK_M = 1.35;

const c3 = (hex: string) => { const c = new THREE.Color(hex); return vec3(c.r, c.g, c.b); };

/** What one kite wears: its material, its own colour and its own wind. */
export function makeKiteLook(colour = '#e2702a') {
  const now = uniform(0), before = uniform(0), gust = uniform(1), dye = uniform(new THREE.Color(colour));
  const sun = uniform(new THREE.Vector3(0, 1, 0)), sunlight = uniform(new THREE.Color()), skylight = uniform(new THREE.Color());
  const part = attribute<'vec3'>('part', 'vec3'), loose = attribute<'vec2'>('loose', 'vec2');
  const phase = (t: Float) => [t.mul(17).add(positionGeometry.x.mul(3.1)).sub(positionGeometry.z.mul(5)), t.mul(29).sub(positionGeometry.x.mul(5.3))] as const;
  const where = (t: Node<'float'>): Vec3 => {
    const [a, b] = phase(t as Float), far = loose.y, w = (t as Float).mul(8).sub(far.mul(5.5)).add(positionGeometry.x.mul(2.3));
    const cloth = loose.x.mul(gust).mul(sin(a).mul(0.05).add(sin(b).mul(0.022)));
    return positionGeometry.add(vec3(sin(w).mul(far).mul(0.09), cloth.add(sin(w.mul(1.31).add(1)).mul(far).mul(0.11)), float(0))) as Vec3;
  };
  const m = new MeshStandardNodeMaterial({ side: THREE.DoubleSide });
  m.positionNode = Fn(() => { positionPrevious.assign(where(before)); return where(now); })();
  const [a, b] = phase(now as unknown as Float), tug = loose.x.mul(gust);
  const n = normalize((attribute<'vec3'>('normal', 'vec3') as Vec3).sub(vec3(tug.mul(cos(a).mul(0.155).sub(cos(b).mul(0.117))), 0, tug.mul(cos(a)).mul(-0.25)))) as Vec3;
  m.normalNode = transformNormalToView(n);

  const p = varying(part), u = p.x, v = p.y, kind = p.z.add(0.5).floor(), is = (k: number) => step(abs(kind.sub(k)), 0.1);
  const cream = c3('#f1e3c4'), deep = dye.mul(0.34), au = abs(u);
  const x = u.mul(WING.half), z = v.mul(WING.chord), grain = mx_noise_float(vec2(x.mul(3), z.mul(3))), fibre = mx_noise_float(vec2(x.mul(38), z.mul(9)));
  const line = (d: Float, w: number) => smoothstep(w, w * 0.45, abs(d)) as Float;
  // The cloth: its own colour, a shade lighter and darker from bay to bay; dark tips and hem, and pale bands on them.
  const bay = floor(au.mul(BAYS / 2)), shade = mod(bay, 2).mul(0.22).add(0.86);
  let paint = dye.mul(shade).mul(grain.mul(0.16).add(1)) as unknown as Vec3;
  paint = mix(paint, deep, max(step(0.84, au), step(0.935, v))) as Vec3;
  paint = mix(paint, cream, max(max(line(au.sub(0.8) as unknown as Float, 0.022), line(au.sub(0.75) as unknown as Float, 0.01)), max(step(v, 0.07), line(v.sub(0.905) as unknown as Float, 0.014)))) as Vec3;
  // The mark on every hero's cloak: a flame that winds in on itself.
  const q = vec2(x, z.sub(WING.chord * 0.5)), r = length(q), wind = fract(r.div(0.115).sub(atan(q.y, q.x).div(Math.PI * 2)));
  const mark = smoothstep(0.17, 0.11, abs(wind.sub(0.5))).mul(smoothstep(0.44, 0.42, r)).mul(smoothstep(0.03, 0.05, r));
  paint = mix(paint, cream, max(mark, line(r.sub(0.5) as unknown as Float, 0.016))) as Vec3;
  // Two patches, sewn on by somebody who was no tailor.
  for (const [px, pz, w, h, hex] of [[1.32, 0.62, 0.15, 0.13, '#5d7a8c'], [-0.98, 1.0, 0.13, 0.15, '#d9b25a']] as const) {
    const dx = abs(x.sub(px).add(z.sub(pz).mul(0.16))).div(w), dz = abs(z.sub(pz).sub(x.sub(px).mul(0.16))).div(h), d = max(dx, dz);
    paint = mix(paint, c3(hex).mul(grain.mul(0.2).add(1)), step(d, 1)) as Vec3;
    paint = mix(paint, cream, smoothstep(0.12, 0.06, abs(d.sub(1))).mul(step(0.45, fract(dx.add(dz).mul(5))))) as Vec3;
  }
  // Seams over the ribs: a fold, and a line of stitches either side of it.
  const seam = abs(fract(au.mul(BAYS / 2).add(0.5)).sub(0.5)).mul((WING.half * 2) / BAYS), stitch = smoothstep(0.009, 0.004, abs(seam.sub(0.032))).mul(step(0.42, fract(z.mul(24))));
  paint = mix(paint.mul(smoothstep(0, 0.03, seam).mul(0.35).add(0.65)), cream, stitch.mul(0.8)) as Vec3;
  paint = paint.mul(fibre.mul(0.12).add(1)) as Vec3;
  const wood = mix(c3('#6e4527'), c3('#a3703f'), mx_noise_float(vec2(u.mul(5), v.mul(9))).mul(0.5).add(0.5)), rope = mix(c3('#7d6238'), c3('#d2b680'), sin(u.mul(330).add(v.mul(Math.PI * 4))).mul(0.5).add(0.5));
  const ribbon = mix(mix(dye, cream, step(0.62, abs(u)).mul(0.9)), deep, smoothstep(0.8, 1, v)), metal = c3('#c9974a');
  const cloth = is(CLOTH), band = is(RIBBON), flame = is(GLOW), brass = is(BRASS);
  const base = paint.mul(cloth).add(wood.mul(is(WOOD))).add(rope.mul(is(ROPE))).add(metal.mul(brass)).add(ribbon.mul(band)).toVar() as unknown as Vec3;
  m.colorNode = base;
  m.roughnessNode = mix(float(0.86), float(0.34), brass);
  m.metalnessNode = brass.mul(0.9);
  // Thin cloth lets the light through: whoever hangs under it sees the sun in it, and the shadow of its frame.
  const thin = max(cloth, band), through = clamp(abs(varying(n).dot(sun)), 0, 1).mul(0.42);
  const frame = smoothstep(0.0, 0.045, seam).mul(smoothstep(0.02, 0.07, v)).mul(0.6).add(0.4);
  m.emissiveNode = base.mul(thin).mul(sunlight.mul(through).mul(mix(float(1), frame, cloth)).add(skylight.mul(0.34))).add(vec3(3.4, 1.35, 0.3).mul(flame));
  m.name = 'kite';
  return {
    material: m,
    /** The colour of the cloth. */
    dye: (hex: string) => { dye.value.set(hex); },
    /** One frame at `time`, seconds; `wind`: how hard the air goes by, 0.5 at rest. */
    step(time: number, wind: number) {
      before.value = now.value || time; now.value = time; gust.value = wind;
      const f = skyFrameRef.current;
      sun.value.fromArray(f.keyDir);
      sunlight.value.copy(f.keyColor).multiplyScalar(f.keyIntensity / Math.PI);
      skylight.value.copy(f.hemiSky).multiplyScalar(f.hemiIntensity / Math.PI);
    },
    dispose() { m.dispose(); },
  };
}
