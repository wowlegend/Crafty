// What grows on the Isleback's back, for whoever is near it or on it: the game's own trees where its picture has small carved ones (scripts/art/bake-isleback.py
// stood them there), grass by the blade on what its picture shows green, and water in its pond. All in its own space: metres, and it swims along -z.
import * as THREE from 'three';
import { MeshBasicNodeMaterial, type Node } from 'three/webgpu';
import {
  Fn, attribute, cameraPosition, clamp, cos, dot, exp, float, fract, length, max, min, mix, modelWorldMatrix, normalLocal, normalize, positionGeometry, positionWorld, pow, select, sin, smoothstep, sqrt, texture, uniform, vec2, vec3, vec4,
} from 'three/tsl';
import type { Float, Vec3 } from '../types/nodes.ts';
import type { Point } from '../types/place.ts';
import { mulberry32 } from '../game/seededRandom.ts';
import { CoverNodeMaterial, coverVaryings, eye } from '../render/coverNodes.ts';
import { sight } from '../render/seeThroughNode.ts';
import type { CarriedTree } from '../render/trees/carriedTrees.ts';
import { windTime } from '../render/windNode.ts';
import type { Tier } from '../render/tierGovernor.ts';
import { cloths } from './farLandMaps.ts';
import { HOME, POND } from './islebackShape.ts';

// TREES: the foot and the height of each it was carved with: firs, green trees, and the few that have turned.
const FIRS = [[-5.7, 16, -35.9, 5.4], [-1.5, 15, -35.5, 8.1], [3.8, 15.2, -35.2, 4.5], [2.6, 17.9, -32.2, 4.8], [-1.2, 17.6, -31.5, 5.9], [-6.4, 18.2, -31.3, 7.8], [-3.2, 18, -28, 7.2], [-6.9, 17, -26.7, 5.5], [3.9, 26.1, -26.5, 4.8], [-9.7, 14.4, -24.8, 5.5], [-6.5, 15.4, -23.1, 5.3], [6.6, 25.5, -23, 6.3], [0.2, 21.4, -22.3, 6.9], [-15.9, 7.4, -22.2, 6.1], [9.8, 20, -19.7, 6.5], [-7.2, 13.9, -19.5, 4.6], [10.8, 13.7, -13.6, 5.8], [1, 13.9, -12.7, 6.3], [6.3, 15, -12.5, 5.7], [-0.1, 12.7, -2.8, 7.1], [11.7, 10.9, -2.8, 5.4], [10.5, 11.1, 1.1, 6.6], [-3.1, 13.9, 3.3, 7.9], [11.7, 9.7, 4.9, 5.3], [-8.3, 14.8, 6.4, 5.4], [-1.3, 15, 8.1, 6.9], [-0.9, 14.8, 12.3, 5.6], [-2.5, 14.3, 15.2, 4.9], [-5.1, 13.8, 18.2, 4.7]] as const;
const GREEN = [[-0.8, 12.9, -40, 4.4], [-11.9, 11.8, -21.2, 5.9], [-12.6, 10.6, -14.1, 5.3], [13.5, 10.7, -9.4, 5.4], [4.1, 13.4, -9.3, 5.6], [-13.9, 9.5, -9, 4.6], [6.6, 12.9, -5.3, 4.4], [-13.4, 9.4, -3.5, 5.4], [-27.9, 3.1, -0, 4.6], [-20, 3.5, 0.6, 4.3], [-9.1, 12.4, 2.9, 4.9], [8.3, 11, 8.3, 5.1], [9.4, 9.6, 13.7, 4.6], [4.5, 12.1, 15, 4.6], [2.8, 11.8, 19.4, 5.7], [8.2, 8.9, 20.2, 4.4], [-2.2, 11.9, 20.8, 5.1]] as const;
const TURNED = [[-15.7, 4.3, 6, 5.5], [3.9, 10, 25.8, 5.8], [-1.2, 9.4, 28.8, 4.9]] as const;
const trees = (list: readonly (readonly [number, number, number, number])[], shapes: readonly CarriedTree['shape'][], more: number): CarriedTree[] =>
  list.map(([x, y, z, h], i) => { const lot = fractOf(x * 7.13 + z * 3.71); return { x, y: y + 0.15, z, tall: h * more, yaw: lot * 6.28, shape: shapes[i % shapes.length]!, lot }; });
const fractOf = (v: number) => v - Math.floor(v);
export const WOOD: readonly CarriedTree[] = [
  ...trees(FIRS, ['pine-0', 'pine-2', 'pine-0', 'pine-1'], 1.2), ...trees(GREEN, ['oak-0', 'birch-1', 'oak-2'], 1.25), ...trees(TURNED, ['maple-0', 'maple-2'], 1.25),
  { x: -8.5, y: 15, z: 13, tall: 17, yaw: 0.7, shape: 'great-3', lot: 0.5 }, // the old one, of gold
];

// ITS GROUND, read off its picture's triangles as heights on a grid.
const CELL = 0.5, WEST = -34, NORTH = -52, ACROSS = 104, LONG = 184;
export interface Lie { height(x: number, z: number): number; /** How far up it looks, 0 to 1. */ flat(x: number, z: number): number }
export function lieOf(g: THREE.BufferGeometry): Lie {
  const h = new Float32Array(ACROSS * LONG).fill(NaN), p = g.getAttribute('position'), kind = g.getAttribute('kind'), index = g.index!;
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2);
    if (kind.getX(a) > 0.5) continue;
    const ax = p.getX(a), az = p.getZ(a), bx = p.getX(b) - ax, bz = p.getZ(b) - az, cx = p.getX(c) - ax, cz = p.getZ(c) - az, d = bz * cx - bx * cz;
    if (d < 1e-6) continue; // it looks down, or away
    const ay = p.getY(a), by = p.getY(b) - ay, cy = p.getY(c) - ay;
    const x0 = Math.max(0, Math.ceil((ax + Math.min(0, bx, cx) - WEST) / CELL)), x1 = Math.min(ACROSS - 1, Math.floor((ax + Math.max(0, bx, cx) - WEST) / CELL));
    const z0 = Math.max(0, Math.ceil((az + Math.min(0, bz, cz) - NORTH) / CELL)), z1 = Math.min(LONG - 1, Math.floor((az + Math.max(0, bz, cz) - NORTH) / CELL));
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      const px = WEST + x * CELL - ax, pz = NORTH + z * CELL - az, u = (pz * cx - px * cz) / d, v = (bz * px - bx * pz) / d;
      if (u < -1e-4 || v < -1e-4 || u + v > 1.0001) continue;
      const y = ay + by * u + cy * v, at = z * ACROSS + x;
      if (!(h[at]! > y)) h[at] = y;
    }
  }
  const height = (x: number, z: number) => {
    const gx = Math.min(ACROSS - 2, Math.max(0, (x - WEST) / CELL)), gz = Math.min(LONG - 2, Math.max(0, (z - NORTH) / CELL)), i = Math.floor(gx), j = Math.floor(gz), u = gx - i, v = gz - j, at = j * ACROSS + i;
    return (h[at]! * (1 - u) + h[at + 1]! * u) * (1 - v) + (h[at + ACROSS]! * (1 - u) + h[at + ACROSS + 1]! * u) * v;
  };
  return { height, flat: (x, z) => { const dx = height(x + 0.5, z) - height(x - 0.5, z), dz = height(x, z + 0.5) - height(x, z - 0.5); return 1 / Math.hypot(dx, dz, 1); } };
}

/** Where its skin's picture shows a place seen from over it. */
export const overUv = (x: Float, z: Float) => vec2(x.add(80).div(320), z.add(80).div(160));

// WHOEVER STANDS ON IT casts a shadow there: the sun's maps lag behind ground that moves, so it is worked out, a soft post as tall as they are.
const hero = uniform(new THREE.Vector4(0, -99, 0, 0)), toSun = uniform(new THREE.Vector3(0, 1, 0)), HEAD = 1.62;
/** How much of the sun gets past them to a place in its space. */
export const pastHero = (p: Vec3): Float => {
  const w = p.sub(hero.xyz).toVar(), sun = toSun as unknown as Vec3, b = sun.y.mul(HEAD), e = w.y.mul(HEAD), c = HEAD * HEAD;
  const s = max(b.mul(e).sub(dot(sun, w).mul(c)).div(max(float(c).sub(b.mul(b)), 0.02)), 0).toVar(), u = clamp(e.add(b.mul(s)).div(c), 0, 1);
  const off = length(w.add(sun.mul(s)).sub(vec3(0, u.mul(HEAD), 0)));
  return smoothstep(float(0.13), s.mul(0.05).add(0.36), off).oneMinus().mul(hero.w).mul(0.85).oneMinus() as Float;
};

// GRASS
const STEP = 0.3, SPREAD = 0.27;
/** Its tufts close by and further off: how many blades, in how many pieces, how much wider, and from how far. */
const SORTS = [{ blades: 20, cuts: [0, 0.36, 0.72], wide: 0.8, from: 0 }, { blades: 8, cuts: [0, 0.5], wide: 1.5, from: 9 }] as const;
/** Of its tufts so many are left `d` metres off, as their size on the screen falls; those left are wider. */
const ALL_TO = 8, THINS = 1.15;
const rankOf = (lot: number) => fractOf(lot * 97.3);
/** How far off it stands, metres, by tier. */
const GRASS_TO: Readonly<Record<Tier, number>> = { low: 12, med: 20, high: 30 };
function tuftsOn(lie: Lie) {
  const rnd = mulberry32(11), out: number[] = [];
  for (let z = NORTH + 2; z < 40; z += STEP) for (let x = WEST + 1; x < 18; x += STEP) {
    const px = x + rnd() * STEP, pz = z + rnd() * STEP, lot = rnd(), y = lie.height(px, pz);
    if (!Number.isFinite(y) || y < 1.5 || lie.flat(px, pz) < 0.76 || Math.hypot(px - HOME.x, pz - HOME.z) < 2.6) continue;
    out.push(px, y, pz, lot);
  }
  // Reeds along its pond, in stands: one more in their lot.
  for (let i = 0; i < 260; i++) {
    const a = rnd() * Math.PI * 2, r = 0.9 + rnd() * 0.16, x = POND.x + Math.cos(a) * POND.wide * r, z = POND.z + Math.sin(a) * POND.long * r;
    if (Math.sin(a * 3 + 1) + Math.sin(a * 7) * 0.7 > 0.1) out.push(x, Math.max(lie.height(x, z), POND.y - 0.5), z, 1 + rnd() * 0.999);
  }
  return new Float32Array(out);
}
function tuftShape({ blades, cuts, wide }: (typeof SORTS)[number]) {
  const at: number[] = [], index: number[] = [];
  for (let b = 0; b < blades; b++) {
    const n = at.length / 3, r = (b + 0.5) / blades;
    cuts.forEach((t, i) => { at.push(-wide, t, r, wide, t, r); if (i) index.push(n + i * 2 - 2, n + i * 2 - 1, n + i * 2 + 1, n + i * 2 - 2, n + i * 2 + 1, n + i * 2); });
    at.push(0, 1, r); index.push(n + cuts.length * 2 - 2, n + cuts.length * 2 - 1, n + cuts.length * 2);
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); g.setIndex(index);
  return g;
}
/** Its flowers: rose, violet, white and gold. */
const PETALS = [vec3(0.92, 0.25, 0.55), vec3(0.42, 0.24, 0.9), vec3(0.95, 0.93, 0.86), vec3(1, 0.62, 0.08)] as const;
function grass(skin: THREE.Texture, end: Float) {
  return new CoverNodeMaterial('isleback grass', Fn(() => {
    const side = positionGeometry.x, t = positionGeometry.y, rank = positionGeometry.z, told = attribute<'vec4'>('iTuft', 'vec4'), reed = told.w.greaterThanEqual(1), at = vec4(told.xyz, fract(told.w)).toVar();
    const lot = fract(rank.mul(7.31).add(at.w.mul(13.7))).toVar(), lot2 = fract(lot.mul(57.3).add(at.w.mul(31.1))).toVar(), turn = lot.mul(6.2831853).add(at.w.mul(11));
    const out = vec2(cos(turn), sin(turn)).toVar(), root = at.xyz.add(vec3(out.x, 0, out.y).mul(sqrt(lot2).mul(SPREAD))).toVar();
    const shown = texture(skin, overUv(root.x as Float, root.z as Float)).level(0).rgb, land = shown.mul(shown).toVar();
    const lens = (modelWorldMatrix as unknown as Node<'mat4'>).mul(vec4(root, 1)).xyz.toVar(), d = length(lens.sub(eye)).toVar();
    // Only where its picture is green, fewer and wider the further off, and none right before the lens.
    const share = pow(clamp(float(ALL_TO).div(max(d, 0.1)), 0, 1), THINS).toVar(), thin = clamp(share.sub(fract(at.w.mul(97.3))).mul(9).add(0.9), 0, 1), green = select(reed, float(1), smoothstep(0.012, 0.05, min(land.g.sub(land.r.mul(1.03)), land.g.sub(land.b.mul(1.3)))));
    const grow = green.mul(thin).mul(smoothstep(end, end.mul(0.7), d.add(lot.mul(3)))).mul(smoothstep(mix(float(0.25), float(0.8), sight.w), mix(float(0.8), float(2), sight.w), d)).toVar();
    const bloom = reed.not().and(fract(lot2.mul(17.3).add(at.w)).lessThan(smoothstep(-0.2, 0.9, sin(at.x.mul(0.31).add(1)).mul(sin(at.z.mul(0.23)))).mul(0.07).add(0.006))).toVar();
    const high = select(reed, float(1.7), mix(float(0.24), float(0.52), fract(at.w.mul(41)))).mul(mix(float(0.55), float(1.15), lot2)).mul(select(bloom, float(1.05), float(1))).mul(grow).toVar();
    // It leans out of its tuft, streams back from the way the beast swims, and shivers.
    const stir = sin(windTime.mul(3.1).add(at.x.mul(0.7)).add(at.z.mul(0.9))).mul(0.5).add(0.5), lean = out.mul(mix(float(0.15), float(0.75), fract(lot.mul(7.3)))).mul(select(bloom.or(reed), float(0.3), float(1)))
      .add(vec2(sin(windTime.mul(5.3).add(lot.mul(31))).mul(0.1), stir.mul(0.42).add(0.18)).mul(select(reed, float(0.5), float(1)))).toVar();
    const bow = t.mul(t), centre = root.add(vec3(lean.x.mul(bow), t.mul(float(1).sub(min(length(lean), 1).mul(0.28).mul(t))), lean.y.mul(bow)).mul(high)).sub(vec3(0, 0.04, 0)).toVar();
    const seen = (modelWorldMatrix as unknown as Node<'mat4'>).mul(vec4(centre, 1)).xyz.sub(eye), turned = (modelWorldMatrix as unknown as Node<'mat4'>).mul(vec4(1, 0, 0, 0)).xyz, ahead = (modelWorldMatrix as unknown as Node<'mat4'>).mul(vec4(0, 0, 1, 0)).xyz;
    const off = vec2(dot(seen, turned), dot(seen, ahead)), across = normalize(vec2(off.y.negate(), off.x).add(1e-4)), faced = normalize(mix(vec2(out.y.negate(), out.x), across, 0.72).add(1e-4));
    const taper = select(bloom, select(t.greaterThan(0.9), float(0), select(t.greaterThan(0.45), float(2.2), float(0.3))), pow(t.oneMinus(), 0.6).mul(t.mul(0.9).add(0.8)));
    const wide = float(0.0115).mul(pow(share, -0.62)).mul(mix(float(0.75), float(1.3), lot)).mul(taper).mul(smoothstep(0, 0.2, grow));
    const p = centre.add(vec3(faced.x, 0, faced.y).mul(side.mul(wide))).toVar();
    const { albedo, normal, world, fx } = coverVaryings, lit = select(reed, vec3(0.13, 0.27, 0.05), land).mul(vec3(0.92, 1.02, 1)).add(vec3(0.012, 0.028, 0.012)).mul(vec3(0.82, 0.92, 0.85).add(vec3(0.26, 0.1, -0.1).mul(at.w))).mul(mix(float(0.85), float(1.2), lot));
    const petal = select(at.w.lessThan(0.35), PETALS[0], select(at.w.lessThan(0.6), PETALS[1], select(at.w.lessThan(0.82), PETALS[2], PETALS[3])));
    const own = mix(select(reed, vec3(0.05, 0.12, 0.03), land.mul(0.62)), select(bloom.and(t.greaterThan(0.45)), petal, lit), smoothstep(0, 0.75, t));
    albedo.assign(own.mul(mix(float(0.42), float(1), pastHero(p))));
    const up = normalize((modelWorldMatrix as unknown as Node<'mat4'>).mul(vec4(lean.x.mul(0.3), 1, lean.y.mul(0.3), 0)).xyz);
    normal.assign(up); normalLocal.assign(vec3(0, 1, 0));
    world.assign((modelWorldMatrix as unknown as Node<'mat4'>).mul(vec4(p, 1)).xyz);
    fx.assign(vec4(t.mul(0.75).add(0.1), t.mul(t).mul(stir).mul(0.6), mix(float(0.66), float(1), smoothstep(0, 0.6, t)), 0));
    return p;
  }) as unknown as () => Vec3);
}

// THE POND
function pond({ key, keyDir, sky }: Light) {
  const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false }), own = positionGeometry, at = vec2(own.x.div(POND.wide), own.y.div(POND.long)), deep = exp(dot(at, at).mul(dot(at, at)).negate());
  const wave = (by: number, pace: number) => texture(cloths.cloth, own.xy.div(by).add(vec2(windTime.mul(pace), windTime.mul(pace * 0.7)))).rg.sub(0.5), rough = wave(5.3, 0.012).add(wave(2.1, -0.021)).mul(0.22);
  const n = normalize(vec3(rough.x, 1, rough.y)), view = normalize(cameraPosition.sub(positionWorld)), half = normalize(view.add(keyDir)), clear = pow(float(1).sub(max(dot(n, view), 0)), 4).mul(0.85).add(0.06);
  const body = mix(vec3(0.05, 0.24, 0.24), vec3(0.012, 0.085, 0.13), smoothstep(0.55, 0.95, deep)).mul(key.mul(max(keyDir.y, 0.08)).add(sky));
  m.colorNode = vec4(mix(body, sky.mul(1.5).add(key.mul(0.12)), clear).add(key.mul(pow(max(dot(n, half), 0), 420).mul(9))), smoothstep(0.2, 0.4, deep).mul(mix(float(0.74), float(0.95), clear))) as unknown as Node<'vec4'>;
  m.name = 'isleback pond';
  const mesh = new THREE.Mesh(new THREE.CircleGeometry(1, 40).scale(POND.wide * 1.12, POND.long * 1.12, 1), m);
  // A circle's own plane is x and y: laid down, its y runs toward +z.
  mesh.rotation.x = Math.PI / 2;
  mesh.position.set(POND.x, POND.y, POND.z);
  m.side = THREE.DoubleSide;
  mesh.name = 'isleback-pond';
  return mesh;
}

export interface Light { key: Vec3; keyDir: Vec3; sky: Vec3 }
/** Its grass and its water, to be put on it; `near` once a frame with the eye, the way it looks and whoever stands there, all in its space, and the way to the sun. */
export function islebackTurf(g: THREE.BufferGeometry, skin: THREE.Texture, light: Light) {
  const lie = lieOf(g), all = tuftsOn(lie), end = uniform(20), material = grass(skin, end as unknown as Float), water = pond(light), from = new THREE.Vector3(Infinity, 0, 0), way = new THREE.Vector3(), group = new THREE.Group();
  const sorts = SORTS.map((sort, i) => {
    const shape = tuftShape(sort), held = new THREE.InstancedBufferAttribute(new Float32Array(all.length), 4), mesh = new THREE.Mesh(shape, material);
    shape.setAttribute('iTuft', held);
    group.add(Object.assign(mesh, { name: `isleback-grass-${i}`, frustumCulled: false, visible: false }));
    return { shape, held, mesh, from: sort.from, to: SORTS[i + 1]?.from ?? Infinity, n: 0 };
  });
  group.add(water);
  let told = 0;
  return {
    group,
    near(at: Readonly<Point>, looks: Readonly<Point>, who: Readonly<Point> | null, sun: THREE.Vector3, tier: Tier) {
      toSun.value.copy(sun);
      if (who) hero.value.set(who.x, who.y, who.z, Math.min(1, hero.value.w + 0.1)); else hero.value.w = 0;
      const reach = GRASS_TO[tier];
      end.value = reach;
      if (told === reach && Math.hypot(at.x - from.x, at.y - from.y, at.z - from.z) < 0.8 && way.dot(looks as THREE.Vector3) > 0.995) return;
      told = reach; from.set(at.x, at.y, at.z); way.set(looks.x, looks.y, looks.z);
      for (const sort of sorts) sort.n = 0;
      for (let i = 0; i < all.length; i += 4) {
        const x = all[i]! - at.x, y = all[i + 1]! - at.y, z = all[i + 2]! - at.z, d = Math.sqrt(x * x + y * y + z * z);
        // Not behind the lens, nor so far off that this one has given way to its neighbours.
        if (d > reach + 1 || (d > 5 && x * looks.x + y * looks.y + z * looks.z < d * 0.42)) continue;
        if (all[i + 3]! < 1 && rankOf(all[i + 3]!) > Math.min(1, ALL_TO / Math.max(d - 1, 0.1)) ** THINS + 0.1) continue;
        const sort = sorts.find(({ to }) => d < to)!, o = sort.n++ * 4;
        for (let k = 0; k < 4; k++) sort.held.array[o + k] = all[i + k]!;
      }
      for (const { shape, mesh, held, n } of sorts) { shape.instanceCount = n; mesh.visible = n > 0; held.clearUpdateRanges(); held.addUpdateRange(0, n * 4); held.needsUpdate = true; }
    },
    dispose() { for (const { shape } of sorts) shape.dispose(); material.dispose(); water.geometry.dispose(); (water.material as THREE.Material).dispose(); },
  };
}
