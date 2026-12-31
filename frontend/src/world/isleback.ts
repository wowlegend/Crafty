// The Isleback: half whale and half ray, as long as the village is wide, with a piece of the broken land on its back, a wood on that, a
// pond, and somebody's house whose window is lit at night. Now and then it comes from behind the mountain and swims over the Hearth, its shadow
// first (render/islebackShade.ts), with one long call. Nothing touches it and it touches nothing. Where it is follows from the
// world's clock alone, so friends see it in one place. Its body, its skin and what grows on it are sculpted beforehand
// (scripts/art/bake-isleback.py): one mesh, one draw.
import * as THREE from 'three';
import { MeshBasicNodeMaterial, type Node, type NodeBuilder } from 'three/webgpu';
import {
  Fn, abs, atan, attribute, cameraPosition, clamp, cos, dFdx, dFdy, dot, float, interleavedGradientNoise, max, mix, normalize, normalLocal, positionLocal, positionPrevious, positionWorld, pow, screenCoordinate, select, sign, sin, smoothstep, texture, uniform, varying, vec2, vec3, vec4,
} from 'three/tsl';
import type { Float, Vec3 } from '../types/nodes.ts';
import { looksBack } from '../render/windNode.ts';
import { cloudShadowNode } from '../render/cloudFieldNode.ts';
import { islebackAt, islebackHeads } from '../render/islebackShade.ts';
import { cloths } from './farLandMaps.ts';
import { packPhoto } from '../render/packPictures.ts';
import { skyFrameRef } from '../render/mood.ts';
import { SMALL } from '../render/small.ts';
import { askAgain } from '../utils/askAgain.ts';
import { surfaceBlockAt } from './climate.ts';
import { HUB_FIRE } from './hubLayout.ts';
import { callOver, readyCall } from './islebackCall.ts';
import bodyFile from './range/isleback-body.bin?url';
import skinFile from './range/isleback-skin.avif?url';
import skinSmall from './range/isleback-skin.small.avif?url';
import lieFile from './range/isleback-lie.avif?url';
import lieSmall from './range/isleback-lie.small.avif?url';
import { shedWater } from './islebackFalls.ts';

/** What its way is laid by: metres it swims in a unit of the game's clock (a day has 1200), and so many units before and after it crosses over the fire it is
 *  in the sky at all. It comes out of the haze and goes into it for so many of those. */
const PACE = 5, STAY = 165, HAZE = 26;
/** How long before it is over the fire it calls. */
const CALLS = 96;
/** How high over the ground it keeps at the least, its usual height, and its turn: from so long before the fire to so long before, and the sharpest it takes. */
const OVER = 80, HIGH = 156, TURNS = [112, 38] as const, MOST = 1.75;
/** From head to tail, and out to the tip of a wing (scripts/art/bake-isleback.py). */
const HEAD = -62, LONG = 140, SPAN = 78;
/** Its wings' beat, radians a second. */
const BEATS = 0.82;

/** For a film or a picture: the clock it goes by in place of the world's. */
export const islebackLive: { clock: number | null } = { clock: null };

/** When it crosses over the fire, and where the light stands then (east and south, from the ground to the sun or the moon). A new world sees it once in its
 *  first three minutes and again in its first night; after that it comes once a day, at dusk, at dawn or by night in turn, so nobody can say when. */
const DAY = 1200, FIRST = { at: 360, light: [-0.57, -0.82] }, DUSK = { at: 575, light: [0.68, -0.74] }, DAWN = { at: 125, light: [-0.74, 0.67] }, NIGHT = { at: 910, light: [0.38, -0.92] };
interface Visit { at: number; light: readonly number[] }
/** The visit that `clock` is in, or null: most of the time it is somewhere else. */
export function visitAt(clock: number): Visit | null {
  const today = Math.floor(clock / DAY);
  for (let day = Math.max(0, today - 1); day <= today + 1; day++) for (const v of day === 0 ? [FIRST, NIGHT] : [[NIGHT, DUSK, DAWN][day % 3]!]) {
    if (Math.abs(clock - day * DAY - v.at) <= STAY) return { at: day * DAY + v.at, light: v.light };
  }
  return null;
}

/** Its way through one visit, a place for each unit of the clock: x, y, z and its bearing. */
export interface Way { visit: Visit; path: Float32Array }
/**
 * It swims away from the light, so its shadow is over the fire a good while before it is. It comes from the north, where the mountain is, and leans into a
 * turn on its way, which shows the wood on its back to whoever stands in the village; at dawn that would be too sharp a turn, and it comes out of the sun.
 */
export function layWay(visit: Visit, groundAt: (x: number, z: number) => number): Way {
  const n = STAY * 2 + 1, path = new Float32Array(n * 4), away = Math.atan2(-visit.light[1]!, -visit.light[0]!), from = Math.atan2(0.98, -0.18), off = Math.atan2(Math.sin(from - away), Math.cos(from - away)), turn = Math.abs(off) > MOST ? 0 : off;
  const bears = (t: number) => away + turn * THREE.MathUtils.smoothstep(-t, TURNS[1], TURNS[0]) - Math.sign(turn) * 0.7 * THREE.MathUtils.smoothstep(t, 30, 130);
  let x = HUB_FIRE.x, z = HUB_FIRE.z;
  for (let t = 0; t <= STAY; t++) { path.set([x, 0, z, bears(t)], (t + STAY) * 4); x += Math.cos(bears(t + 0.5)) * PACE; z += Math.sin(bears(t + 0.5)) * PACE; }
  x = HUB_FIRE.x; z = HUB_FIRE.z;
  for (let t = 0; t >= -STAY; t--) { path.set([x, 0, z, bears(t)], (t + STAY) * 4); x -= Math.cos(bears(t - 0.5)) * PACE; z -= Math.sin(bears(t - 0.5)) * PACE; }
  // Over the hills by a good deal, and never in a hurry to be: the highest within a stretch of its way, then smoothed.
  const HOP = 15, hops = (n - 1) / HOP + 1, rough = Array.from({ length: hops }, (_, i) => {
    const at = i * HOP * 4; let top = 0;
    for (const [dx, dz] of [[0, 0], [60, 0], [-60, 0], [0, 60], [0, -60]] as const) top = Math.max(top, groundAt(path[at]! + dx, path[at + 2]! + dz));
    return Math.max(HIGH, top + OVER);
  });
  const near = (i: number) => rough[THREE.MathUtils.clamp(i, 0, hops - 1)]!, high = rough.map((_, i) => { let sum = 0; for (let k = -2; k <= 2; k++) sum += Math.max(near(i + k - 2), near(i + k - 1), near(i + k), near(i + k + 1), near(i + k + 2)); return sum / 5; });
  for (let i = 0; i < n; i++) { const f = i / HOP, a = Math.min(hops - 2, Math.floor(f)), k = THREE.MathUtils.smoothstep(f - a, 0, 1); path[i * 4 + 1] = high[a]! * (1 - k) + high[a + 1]! * k; }
  return { visit, path };
}

export interface Pose { at: THREE.Vector3; heads: THREE.Vector2; climb: number; bank: number; here: number }
export const newPose = (): Pose => ({ at: new THREE.Vector3(), heads: new THREE.Vector2(0, -1), climb: 0, bank: 0, here: 0 });
/** Where it is on `way` at `clock`, which way it goes, how it leans into its turn, and how much of it the haze leaves. */
export function poseAt(clock: number, { visit, path }: Way, out: Pose): Pose {
  const t = clock - visit.at, f = THREE.MathUtils.clamp(t + STAY, 0, STAY * 2 - 0.001), i = Math.floor(f), k = f - i, of = (j: number, c: number) => path[THREE.MathUtils.clamp(j, 0, STAY * 2) * 4 + c]!;
  out.at.set(of(i, 0) * (1 - k) + of(i + 1, 0) * k, of(i, 1) * (1 - k) + of(i + 1, 1) * k + 5 * Math.sin(clock * 0.05), of(i, 2) * (1 - k) + of(i + 1, 2) * k);
  const bears = of(i, 3) * (1 - k) + of(i + 1, 3) * k, bend = (j: number) => (of(j + 8, 3) - of(j - 8, 3)) / 16;
  out.heads.set(Math.cos(bears), Math.sin(bears));
  out.climb = Math.atan2(of(i + 9, 1) - of(i - 9, 1), 18 * PACE);
  out.bank = THREE.MathUtils.clamp((bend(i) * (1 - k) + bend(i + 1) * k) * -26, -0.6, 0.6);
  out.here = THREE.MathUtils.smoothstep(STAY - Math.abs(t), 0, HAZE);
  return out;
}

const FILES = { skin: SMALL ? skinSmall : skinFile, lie: SMALL ? lieSmall : lieFile };
async function picture(name: 'skin' | 'lie') {
  const plain = await askAgain(() => new THREE.TextureLoader().loadAsync(FILES[name])) as unknown as THREE.Texture<ImageBitmap>;
  Object.assign(plain, { name: `isleback ${name}`, flipY: false, anisotropy: 4 });
  return packPhoto(plain);
}
async function shape() {
  const raw = await askAgain(async () => {
    const answer = await fetch(bodyFile);
    if (!answer.ok || !answer.body) throw new Error(`the Isleback: ${answer.status}`);
    return new Response(answer.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  }), [points, corners] = new Uint32Array(raw, 0, 2) as unknown as [number, number], g = new THREE.BufferGeometry();
  const place = new Int16Array(raw, 8, points * 4), xyz = new Float32Array(points * 4);
  for (let i = 0; i < points * 4; i++) xyz[i] = i % 4 === 3 ? place[i]! : place[i]! / 256;
  const all = new THREE.InterleavedBuffer(xyz, 4);
  g.setAttribute('position', new THREE.InterleavedBufferAttribute(all, 3, 0)); g.setAttribute('kind', new THREE.InterleavedBufferAttribute(all, 1, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(raw, 8 + points * 8, points * 4), 4, true));
  g.setAttribute('hue', new THREE.BufferAttribute(new Uint8Array(raw, 8 + points * 12, points * 4), 4, true));
  g.setIndex(new THREE.BufferAttribute(new Uint16Array(raw, 8 + points * 16, corners), 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 4, 8), 98);
  return g;
}

class Hide extends MeshBasicNodeMaterial {
  // It moved with its mesh since the last picture, and its wings hardly: the filter over time looks for each point where the mesh was.
  override setupPosition(builder: NodeBuilder) {
    const p = super.setupPosition(builder);
    if (looksBack(builder)) positionPrevious.assign(positionLocal);
    return p;
  }
}

export interface Isleback { mesh: THREE.Mesh; follow(clock: number, seconds: number, seed: unknown, there: number, eye: THREE.Vector3): void; dispose(): void }
export async function loadIsleback(): Promise<Isleback> {
  const [geometry, skin, lie] = await Promise.all([shape(), picture('skin'), picture('lie')]);
  const beat = uniform(0), key = uniform(new THREE.Color()), keyDir = uniform(new THREE.Vector3(0, 1, 0)), sky = uniform(new THREE.Color()), land = uniform(new THREE.Color()), dark = uniform(0), here = uniform(0), turned = uniform(new THREE.Matrix3());

  /** How far a point is lifted by the beat of its wings, which runs out along them and back down its tail. */
  const lift = Fn(([x, z, ago]: [Float, Float, Float]) => {
    const r = abs(x).div(SPAN), s = z.sub(HEAD).div(LONG), aft = smoothstep(0.52, 1, s), then = beat.sub(ago.mul(BEATS));
    return pow(r, 1.8).mul(13).mul(sin(then.sub(r.mul(1.9)).sub(z.mul(0.016)))).add(aft.mul(aft).mul(6).mul(sin(then.sub(2.3).sub(s.mul(1.4))))).sub(sin(then).mul(1.3));
  }) as unknown as (x: Float, z: Float, ago: Float) => Float;
  const now0 = float(0) as unknown as Float, at = positionLocal, up = lift(at.x, at.z, now0), slope = vec2(lift(at.x.add(1), at.z, now0).sub(up), lift(at.x, at.z.add(1), now0).sub(up));
  const kind = varying(attribute<'float'>('kind', 'float')), hue = varying(attribute<'vec4'>('hue', 'vec4')).xyz, own = varying(at as unknown as Vec3), bent = varying(slope), stood = varying(normalLocal as unknown as Vec3);
  const m = new Hide();
  m.name = 'isleback';
  // Its throat fills and sinks, slower than its wings beat.
  const breath = smoothstep(17, 6, abs(at.x)).mul(smoothstep(-60, -40, at.z)).mul(smoothstep(14, -14, at.z)).mul(smoothstep(0, -7, at.y)).mul(sin(beat.mul(0.61)).mul(0.9).add(0.5));
  // A weed that trails from its hem has where it is along itself, and its lot, in place of a colour: it streams and sways, the end the most.
  const told0 = attribute<'vec4'>('hue', 'vec4'), weed = smoothstep(3.5, 3.6, attribute<'float'>('kind', 'float')), along = told0.y, stir = beat.mul(1.9).sub(along.mul(4.2)).add(told0.x.mul(40));
  m.positionNode = vec3(at.x.add(sin(stir).mul(along).mul(weed).mul(1.7)), at.y.add(up).sub(breath).add(sin(stir.mul(0.83).add(2)).mul(along).mul(weed).mul(1.5)), at.z);
  m.colorNode = Fn(() => {
    const x = own.x, z = own.z, n = normalize(stood).toVar(), built = kind.greaterThan(0.5), side = sign(x);
    // Its picture is taken from over it, from under it and from the side.
    const row = z.add(80).div(160), over = vec2(x.add(80).div(320), row), under = vec2(abs(x).div(320).add(0.5), row), beside = vec2(own.y.add(16).div(320).add(0.75), row);
    const dx = vec2(dFdx(x).div(320), dFdx(row)), dy = vec2(dFdy(x).div(320), dFdy(row)), flat = smoothstep(0.86, 0.66, abs(n.x)).toVar(), at1 = select(n.y.greaterThan(-0.05), over, under);
    const look = (t: THREE.Texture) => mix(texture(t, beside).grad(vec2(dFdx(own.y).div(320), dFdx(row)), vec2(dFdy(own.y).div(320), dFdy(row))), texture(t, at1).grad(dx, dy), flat);
    const paint = look(skin).toVar(), told = look(lie).xyz.mul(2).sub(1).toVar();
    const mirrored = select(flat.greaterThan(0.5).and(n.y.greaterThan(-0.05)), float(1), side), fine = vec3(told.x.mul(mirrored), told.y, told.z);
    const face = select(built, n, normalize(fine.add(n.mul(0.35)))).toVar();
    face.assign(normalize(turned.mul(vec3(face.x.sub(bent.x.mul(face.y)), face.y, face.z.sub(bent.y.mul(face.y))))));
    const trails = kind.greaterThan(3.5), leafy = kind.greaterThan(0.5).and(kind.lessThan(1.5)), tufts = texture(cloths.cloth, vec2(own.x.add(own.z.mul(0.6)), own.y.mul(1.2).add(own.z.mul(0.5))).div(5.5)).toVar();
    const albedo = select(trails, mix(vec3(0.03, 0.12, 0.1), vec3(0.16, 0.42, 0.3), hue.y), select(built, hue.mul(hue).mul(select(leafy, tufts.g.mul(1.5).add(0.3), float(1))), paint.rgb.mul(paint.rgb))).toVar(), beast = select(built, float(0), smoothstep(16, 28, abs(x)).mul(smoothstep(24, 14, own.y)));
    // The sun, past the clouds; what comes through a wing held against it; the sky; and from under it the land's own
    // light, and the sun again off the meadows.
    const sun = dot(face, keyDir), rays = key.mul(cloudShadowNode(positionWorld, keyDir as unknown as Vec3, float(0.7)));
    // Out along a wing it is thin as a leaf: the light stands in it, but for the long fingers that hold it up.
    const r = clamp(abs(x).sub(6).div(SPAN - 6), 0, 1), lead = r.pow(1.75).mul(57).sub(36), trail = float(21).sub(sin(r.mul(2.7)).mul(9)), chord = clamp(z.sub(lead).div(max(trail.sub(lead), 1)), 0, 1);
    const fingers = pow(abs(cos(atan(z.sub(4), abs(x)).mul(17))), 14).mul(smoothstep(0.02, 0.3, r)), thin = max(smoothstep(0.1, 0.75, r), smoothstep(0.55, 1, chord).mul(smoothstep(0.03, 0.2, r))).mul(beast).mul(fingers.mul(0.62).oneMinus());
    const through = max(sun.negate(), 0).pow(0.6).mul(thin);
    const light = rays.mul(smoothstep(-0.12, 1, sun).mul(1.06)).add(mix(land, sky, smoothstep(-0.75, 0.8, face.y))).add(rays.mul(vec3(0.38, 0.33, 0.24)).mul(max(face.y.negate(), 0)).mul(max(keyDir.y, 0)));
    const eye = normalize(cameraPosition.sub(positionWorld)), half = normalize(eye.add(keyDir)), wet = pow(max(dot(face, half), 0), 36).mul(0.3).add(pow(float(1).sub(max(dot(face, eye), 0)), 4).mul(0.12)).mul(select(built, float(0), smoothstep(0.35, 0.2, paint.g.sub(paint.b))));
    // By night its freckles shine, and a slow light runs through them from its head to its tail; and somebody is at home.
    const run = sin(z.mul(0.055).sub(beat.mul(0.9))).mul(0.5).add(0.5), stars = paint.a.mul(select(built, float(0), float(1))).mul(run.mul(run).mul(0.85).add(0.3)).mul(dark);
    const lit = select(trails, vec3(0.3, 1.3, 1.9).mul(smoothstep(0.8, 1, hue.y).mul(hue.z).mul(dark).mul(1.6)), select(kind.greaterThan(2.5), vec3(2.6, 1.25, 0.4).mul(dark.mul(0.9).add(0.1)), vec3(0)));
    return vec4(albedo.mul(light).add(rays.mul(vec3(0.1, 0.36, 0.4).add(albedo.mul(0.35))).mul(through)).add(rays.mul(wet)).add(vec3(0.16, 0.62, 0.95).mul(stars).mul(2.1)).add(lit), 1);
  })() as unknown as Node<'vec4'>;
  // A crown is leaves and not a ball: where it turns away from the eye it is ragged, and the sky is seen between them.
  m.maskNode = Fn(() => {
    const leafy = kind.greaterThan(0.5).and(kind.lessThan(1.5)), turnedAway = abs(dot(normalize(turned.mul(stood)), normalize(cameraPosition.sub(positionWorld))));
    const leaves = leafy.not().or(texture(cloths.cloth, vec2(own.x.sub(own.z.mul(0.7)), own.y.add(own.z.mul(0.4))).div(4)).r.mul(1.25).sub(0.32).lessThan(turnedAway));
    return leaves.and(here.greaterThan((interleavedGradientNoise(screenCoordinate.xy) as unknown as Float).mul(0.98))); // into the haze, point by point
  })() as unknown as Node<'bool'>;
  m.side = THREE.DoubleSide;
  const mesh = new THREE.Mesh(geometry, m);
  Object.assign(mesh, { name: 'isleback', castShadow: false, receiveShadow: false, visible: false });
  const swum = uniform(0), water = shedWater({ lift, time: swum as unknown as Float, rays: key as unknown as Vec3, dome: sky as unknown as Vec3, sun: keyDir as unknown as Vec3, here: here as unknown as Float });
  mesh.add(water.mesh);

  const pose = newPose(), turn = new THREE.Euler(0, 0, 0, 'YXZ');
  let way: Way | null = null, world: unknown = null, heard = 0;
  return {
    mesh,
    follow(clock, seconds, seed, there, eye) {
      const now = islebackLive.clock ?? clock, visit = visitAt(now);
      if (!visit) { mesh.visible = false; islebackAt.value.w = 0; return; }
      if (way?.visit.at !== visit.at || world !== seed) { way = layWay(visit, (x, z) => surfaceBlockAt(x, z).groundY); world = seed; readyCall(); }
      poseAt(now, way, pose);
      there *= pose.here;
      mesh.visible = there > 0; here.value = there;
      islebackAt.value.set(pose.at.x, pose.at.y, pose.at.z, there); islebackHeads.value.copy(pose.heads);
      // Once a visit, as it comes over the ridge.
      if (heard !== visit.at && there > 0.9 && now > visit.at - CALLS && now < visit.at) { heard = visit.at; callOver(pose.at.distanceTo(eye)); }
      if (!mesh.visible) return;
      mesh.position.copy(pose.at);
      mesh.quaternion.setFromEuler(turn.set(pose.climb, Math.atan2(-pose.heads.x, -pose.heads.y), pose.bank));
      mesh.updateMatrixWorld(); turned.value.setFromMatrix4(mesh.matrixWorld);
      beat.value = seconds * BEATS; swum.value = seconds % 3600; water.hang(mesh.quaternion);
      const f = skyFrameRef.current;
      key.value.copy(f.keyColor).multiplyScalar(f.keyIntensity / Math.PI); keyDir.value.fromArray(f.keyDir);
      sky.value.copy(f.hemiSky).multiplyScalar(f.hemiIntensity / Math.PI);
      sky.value.r += f.ambient.r * f.ambientIntensity / Math.PI; sky.value.g += f.ambient.g * f.ambientIntensity / Math.PI; sky.value.b += f.ambient.b * f.ambientIntensity / Math.PI;
      const lie = Math.max(0, f.keyDir[1]!) * 0.42; land.value.setRGB(key.value.r * 0.86 * lie + sky.value.r * 0.5, key.value.g * lie + sky.value.g * 0.52, key.value.b * 0.72 * lie + sky.value.b * 0.54);
      dark.value = 1 - THREE.MathUtils.smoothstep(f.daylight, 0.08, 0.55);
    },
    dispose() { islebackAt.value.w = 0; geometry.dispose(); m.dispose(); water.dispose(); skin.dispose(); lie.dispose(); },
  };
}
