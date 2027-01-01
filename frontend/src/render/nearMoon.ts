// nearMoon.ts: a moon that has come near (world/law.ts, 'moon'): thirty times as wide as the one of other lands, close enough to see into its craters. It hangs behind the
// great mountain and does not move: the sun goes round, so its light walks over it all day, and at night it is what lights the land. Its face is worked out once, when a land
// under that law is begun, a little of it each frame, for all of it at once is a second's work: the heights as slopes, and how dark the stone is.
import * as THREE from 'three';
import { abs, asin, clamp, cross, dot, exp, float, Fn, If, max, mix, normalize, pow, smoothstep, sqrt, texture, uniform, vec2, vec3 } from 'three/tsl';
import type { Float, Vec2, Vec3 } from '../types/nodes.ts';
import { toward } from '../world/crown.ts';
import { seeded } from '../utils/maths.ts';
import { standIn } from './standIn.ts';

/** Half its width in the sky, radians. */
export const NEAR_R = 0.34;
const WAY = new THREE.Vector3(...toward([7.5, 27], 1)).normalize();

export const nearMoon = {
  /** The way to it, and how much of it is there. */
  at: uniform(new THREE.Vector4(WAY.x, WAY.y, WAY.z, 0)),
  /** Where the sun is, as it stands to the face one sees: to its right, over it, and before it. */
  sun: uniform(new THREE.Vector3(0.5, 0.3, 0.8)),
};
const blank = standIn([128, 128, 160, 255]);
const face = texture(blank);

const SIZE = 1024;
/** Its face, seen from far off: red and green the slope to the right and up, blue how light its stone is. */
export function* paintMoon(size = SIZE): Generator<void, Uint8Array<ArrayBuffer>> {
  const roll = seeded(4242), high = new Float32Array(size * size), pale = new Float32Array(size * size).fill(0.72);
  const waves = Array.from({ length: 22 }, (_, i) => { const f = 1.3 + i * 0.42, a = roll() * 6.28, b = Math.acos(roll() * 2 - 1); return [Math.sin(b) * Math.cos(a) * f, Math.sin(b) * Math.sin(a) * f, Math.cos(b) * f, roll() * 6.28, 1 / (1 + i * 0.4)] as const; });
  const depth = (x: number, y: number) => Math.sqrt(Math.max(0, 1 - x * x - y * y)), place = (i: number) => ((i + 0.5) / size) * 2 - 1;
  // The dark seas lie low and flat between lighter highlands.
  for (let j = 0, k = 0; j < size; j++, yield) for (let i = 0; i < size; i++, k++) {
    const x = place(i), y = place(j), z = depth(x, y); let s = 0;
    for (const [a, b, c, p, g] of waves) s += Math.sin((a * x + b * y + c * z) * 2.1 + p) * g;
    const sea = THREE.MathUtils.smoothstep(s, 0.3, 1.05);
    pale[k] = 0.76 - sea * 0.4 + s * 0.018; high[k] = s * 0.004 * (1 - sea) - sea * 0.012;
  }
  // Whatever fell on it: few great ones, very many small ones, the young ones with rays of pale dust.
  for (let n = 0; n < 6000; n++) {
    if (n % 4 === 0) yield;
    const R = Math.min(0.16, 0.0038 * Math.pow(1 - roll() * 0.9997, -0.47)), cx = roll() * 2 - 1, cy = roll() * 2 - 1; if (cx * cx + cy * cy > 0.985) continue;
    const cz = depth(cx, cy), young = R > 0.012 && roll() < 0.13, wide = young ? R * 9 : R * 1.7, at = Math.floor(((cy + 1) / 2) * size) * size + Math.floor(((cx + 1) / 2) * size);
    if (pale[at]! < 0.55 && R > 0.03 && roll() < 0.7) continue; // the seas came later, and drowned the old ones
    const from = (v: number) => Math.max(0, Math.floor(((v - wide + 1) / 2) * size)), to = (v: number) => Math.min(size - 1, Math.ceil(((v + wide + 1) / 2) * size)), floor = R > 0.05 ? 0.55 : 1, rays = 5 + Math.floor(roll() * 8), spin = roll() * 6.28;
    for (let j = from(cy); j <= to(cy); j++) {
      if (wide * size > 40) yield; // a great one is a hundred rows of it
      for (let i = from(cx); i <= to(cx); i++) {
        const x = place(i), y = place(j); if (x * x + y * y >= 1) continue;
        const d = Math.hypot(x - cx, y - cy, depth(x, y) - cz) / R, k = j * size + i;
        if (d < 1.7) {
          const bowl = d < 1 ? Math.max(d * d - 1, -floor) * 0.3 : 0, rim = Math.exp(-(((d - 1) / 0.13) ** 2)) * 0.06, peak = R > 0.05 ? Math.exp(-((d / 0.17) ** 2)) * 0.1 : 0;
          high[k] += (bowl + rim + peak) * R * 0.75;
        }
        if (young) { const a = Math.atan2(y - cy, x - cx) * rays + spin, ray = Math.pow(0.5 + 0.5 * Math.sin(a + Math.sin(a * 0.37) * 2.1), 5); pale[k] = Math.min(1, pale[k]! + 0.3 * Math.exp(-d * 0.75) + 0.3 * ray * Math.exp(-d * 0.3)); }
      }
    }
  }
  const out = new Uint8Array(size * size * 4), at = (i: number, j: number) => high[Math.min(size - 1, Math.max(0, j)) * size + Math.min(size - 1, Math.max(0, i))]!;
  for (let j = 0, k = 0; j < size; j++, yield) for (let i = 0; i < size; i++, k++) {
    const rough = (roll() - 0.5) * 0.03, sx = (at(i - 1, j) - at(i + 1, j)) * size * 0.25, sy = (at(i, j - 1) - at(i, j + 1)) * size * 0.25;
    out[k * 4] = 128 + 127 * THREE.MathUtils.clamp(sx, -1, 1); out[k * 4 + 1] = 128 + 127 * THREE.MathUtils.clamp(sy, -1, 1); out[k * 4 + 2] = 255 * THREE.MathUtils.clamp(pale[k]! + rough, 0, 1); out[k * 4 + 3] = 255;
  }
  return out;
}

const _up = new THREE.Vector3(0, 1, 0), RIGHT = new THREE.Vector3().crossVectors(_up, WAY).normalize(), TOP = new THREE.Vector3().crossVectors(WAY, RIGHT), _s = new THREE.Vector3();
/** So long a frame its painting may take, ms. */
const PAINTS_MS = 6;
/** And the face of the moon of other lands, which is small in the sky and a quarter of the work. */
const SMALL = 512, SMALL_MS = 1.5;
let painting: ReturnType<typeof paintMoon> | null = null, wanted = 0, painted = 0, last = 0;
/** A little more of a face `size` points wide, or all of it at last. */
function someMore(size: number, ms: number): Uint8Array<ArrayBuffer> | null {
  if (wanted !== size) { wanted = size; painting = null; }
  painting ??= paintMoon(size);
  for (const till = performance.now() + ms; performance.now() < till;) { const { done, value } = painting.next(); if (done) { painting = null; return value; } }
  return null;
}
/** Once a frame: how much of it there is, and where the sun is; `up` whether the other lands' moon is in the sky, which wears the same face. */
export function setNearMoon(much: number, sunDir: readonly number[], up = false) {
  nearMoon.at.value.w = much;
  // A machine that takes a second over a frame gives it a share of that, or its moon would have no face all night.
  const size = much > 0 ? SIZE : SMALL, now = performance.now(), share = Math.min(150, (now - last) * 0.08); last = now;
  const pixels = painted < size && (much > 0 || up) ? someMore(size, Math.max(much > 0 ? PAINTS_MS : SMALL_MS, share)) : null;
  if (pixels) {
    const t = new THREE.DataTexture(pixels, size, size); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
    if (painted) face.value.dispose();
    face.value = t; painted = size;
  }
  if (much <= 0) return;
  _s.fromArray(sunDir as number[]).normalize();
  // It never wanes to less than a third: it is there to be looked at.
  nearMoon.sun.value.set(_s.dot(RIGHT), _s.dot(TOP) * 0.6 + 0.1, Math.max(-_s.dot(WAY), -0.2) + 0.62).normalize();
}

/** A moon's face at `p`, which is -1 to 1 across it: the way its ground turns there, and how light its stone is. */
export const moonFace = (p: Vec2) => { const map = face.sample(p.mul(0.5).add(0.5)).toVar(), z = sqrt(max(float(1).sub(dot(p, p)), 0)); return { n: normalize(vec3(p.add(map.xy.sub(128 / 255).mul(2.4)), z.add(0.05))).toVar(), stone: map.z }; };

const HAZE = vec3(0.5, 0.63, 0.95);
/** The sky along `dir`, `col`, with the near moon in it. `night` 0 by day, when the lit air lies before it, to 1. */
export const withNearMoon = Fn(([col, dir, night, low]: [Vec3, Vec3, Float, Vec3]) => {
  const out = col.toVar(), much = nearMoon.at.w;
  If(much.greaterThan(0.004), () => {
    const way = vec3(...WAY.toArray()), right = vec3(...RIGHT.toArray()), top = cross(way, right), c = dot(dir, way).toVar();
    // Its own light in the air round it.
    const off = max(asin(clamp(sqrt(max(float(1).sub(c.mul(c)), 0)), 0, 1)).sub(NEAR_R), 0), front = smoothstep(0, 0.2, c);
    out.addAssign(HAZE.mul(exp(off.mul(-7)).mul(0.17).add(exp(off.mul(-38)).mul(0.16))).mul(night.mul(0.85).add(0.15)).mul(front).mul(much));
    If(c.greaterThan(Math.cos(NEAR_R * 1.02)), () => {
      const p = vec2(dot(dir, right), dot(dir, top)).div(Math.sin(NEAR_R)).toVar(), rr = dot(p, p).toVar(), z = sqrt(max(float(1).sub(rr), 0));
      const map = face.sample(p.mul(0.5).add(0.5)).toVar(), slope = map.xy.sub(128 / 255).mul(2.4), n = normalize(vec3(p.add(slope), z.add(0.05)));
      const L = nearMoon.sun, bare = dot(vec3(p, z), L), lit = pow(max(dot(n, L), 0), 0.72).mul(smoothstep(-0.05, 0.16, bare)).toVar();
      const stone = map.z.mul(map.z).mul(vec3(1.06, 1, 0.92).mul(map.z).add(vec3(0.72, 0.86, 1.12).mul(map.z.oneMinus()))).toVar();
      const edge = smoothstep(1.004, 0.992, sqrt(rr)).mul(much), deep = smoothstep(0.02, 0.2, dir.y);
      // Near the horizon it is seen through more air, and takes that colour.
      const warm = mix(low.div(max(dot(low, vec3(0.2126, 0.7152, 0.0722)), 0.02)), vec3(1), smoothstep(0.05, 0.42, dir.y).mul(0.75).add(0.25));
      const shine = stone.mul(lit.mul(1.22)).mul(warm).add(vec3(0.05, 0.075, 0.13).mul(stone).mul(abs(z).mul(0.6).add(0.4)));
      // Somebody has a lamp lit up there, on the side the sun has left.
      const lamp = p.sub(vec2(-0.36, 0.17)); shine.addAssign(vec3(1, 0.62, 0.2).mul(exp(dot(lamp, lamp).mul(-9000)).mul(1.6)).mul(lit.oneMinus().max(0)));
      out.assign(mix(out.add(shine.mul(edge).mul(deep.mul(0.42).add(0.1))), mix(out, shine, edge.mul(deep.mul(0.55).add(0.45))), night));
    });
  });
  return out;
});

/** What of it a still water gives back along `dir`. */
export const nearMoonIn = (dir: Vec3) => HAZE.mul(1.25).mul(smoothstep(Math.cos(NEAR_R * 1.06), Math.cos(NEAR_R * 0.92), dot(dir, nearMoon.at.xyz))).mul(nearMoon.at.w).mul(0.5);
