// The Isleback: half whale and half ray, as long as the village is wide, with a piece of the broken land on its back, a wood on that, a
// pond, and somebody's house whose window is lit at night. It swims a great figure of eight that crosses over the Hearth, and its shadow
// goes over the meadow with it (render/islebackShade.ts). Nothing touches it and it touches nothing. Where it is follows from the
// world's clock alone, so friends see it in one place. Its body, its skin and what grows on it are sculpted beforehand
// (scripts/art/bake-isleback.py): one mesh, one draw.
import * as THREE from 'three';
import { MeshBasicNodeMaterial, type Node, type NodeBuilder } from 'three/webgpu';
import {
  Fn, abs, attribute, cameraPosition, dFdx, dFdy, dot, float, max, mix, normalize, normalLocal, positionLocal, positionPrevious, positionWorld, pow, select, sign, sin, smoothstep, texture, uniform, varying, vec2, vec3, vec4,
} from 'three/tsl';
import type { Float, Vec3 } from '../types/nodes.ts';
import { looksBack } from '../render/windNode.ts';
import { cloudShadowNode } from '../render/cloudFieldNode.ts';
import { islebackAt, islebackHeads } from '../render/islebackShade.ts';
import { cloths } from './farLandMaps.ts';
import { packPhoto } from '../render/packPictures.ts';
import { skyFrameRef } from '../render/mood.ts';
import { SMALL } from '../render/sward/swardShaders.ts';
import { surfaceBlockAt } from './climate.ts';

/** Units of the game's clock for one figure of eight (a day has 1200), and when in it the beast first crosses over the fire: a minute into a new world. */
const ROUND = 1000, FIRST = 190;
/** How far its way goes from the fire, north and south, and to the sides; how high over the ground it keeps at the least; and its usual height. */
const FAR = 640, WIDE = 235, OVER = 80, HIGH = 156;
/** From head to tail, and out to the tip of a wing (scripts/art/bake-isleback.py). */
const HEAD = -62, LONG = 140, SPAN = 78;

/** Where on its way it is at `clock`, x and z. */
function wayAt(clock: number, out: THREE.Vector3) {
  const a = ((clock - FIRST) / ROUND) * Math.PI * 2;
  return out.set(WIDE * Math.sin(2 * a), 0, FAR * Math.sin(a));
}

/** For a film or a picture: the clock it goes by in place of the world's. */
export const islebackLive: { clock: number | null } = { clock: null };

const HOPS = 48;
/** How high it swims all along its way in the world as it is: over the hills by a good deal, and never in a hurry to be. */
export function heightsOf(groundAt: (x: number, z: number) => number): Float32Array {
  const rough = new Float32Array(HOPS), _p = new THREE.Vector3();
  for (let i = 0; i < HOPS; i++) {
    let top = 0;
    wayAt(FIRST + (i / HOPS) * ROUND, _p);
    for (const [dx, dz] of [[0, 0], [60, 0], [-60, 0], [0, 60], [0, -60]] as const) top = Math.max(top, groundAt(_p.x + dx, _p.z + dz));
    rough[i] = Math.max(HIGH, top + OVER);
  }
  // The highest within two hops, then smoothed: it has risen before it is there.
  return rough.map((_, i) => { let sum = 0; for (let k = -3; k <= 3; k++) { let m = 0; for (let j = -2; j <= 2; j++) m = Math.max(m, rough[(i + k + j + HOPS * 2) % HOPS]!); sum += m; } return sum / 7; });
}

export interface Pose { at: THREE.Vector3; heads: THREE.Vector2; climb: number; bank: number }
const _a = new THREE.Vector3(), _b = new THREE.Vector3();
/** Where it is at `clock`, which way it goes, and how it leans into its turn. */
export function poseAt(clock: number, heights: Float32Array, out: Pose): Pose {
  const high = (t: number) => { const f = ((((t - FIRST) / ROUND) % 1) + 1) % 1 * HOPS, i = Math.floor(f), k = f - i; return heights[i % HOPS]! * (1 - k) + heights[(i + 1) % HOPS]! * k; };
  wayAt(clock, out.at); out.at.y = high(clock) + 5 * Math.sin(clock * 0.05);
  wayAt(clock - 4, _a); wayAt(clock + 4, _b);
  out.heads.set(_b.x - _a.x, _b.z - _a.z); const on = out.heads.length(); out.heads.divideScalar(on);
  out.climb = Math.atan2(high(clock + 6) - high(clock - 6), on * 1.5);
  const d = 2 * Math.PI / ROUND, a = (clock - FIRST) * d, vx = 2 * WIDE * Math.cos(2 * a), vz = FAR * Math.cos(a), ax = -4 * WIDE * Math.sin(2 * a), az = -FAR * Math.sin(a), v = Math.hypot(vx, vz);
  out.bank = THREE.MathUtils.clamp(((vz * ax - vx * az) / (v * v * v)) * 210, -0.5, 0.5);
  return out;
}

const file = (name: 'skin' | 'lie') => `/isleback/${name}${SMALL ? '.small' : ''}.avif`;
async function picture(name: 'skin' | 'lie') {
  const plain = await new THREE.TextureLoader().loadAsync(file(name)) as unknown as THREE.Texture<ImageBitmap>;
  Object.assign(plain, { name: `isleback ${name}`, flipY: false, anisotropy: 4 });
  return packPhoto(plain);
}
async function shape() {
  const answer = await fetch('/isleback/body.bin');
  if (!answer.ok || !answer.body) throw new Error(`the Isleback: ${answer.status}`);
  const raw = await new Response(answer.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(), [points, corners] = new Uint32Array(raw, 0, 2) as unknown as [number, number], g = new THREE.BufferGeometry();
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

export interface Isleback { mesh: THREE.Mesh; follow(clock: number, seconds: number, seed: unknown, there: number): void; dispose(): void }
export async function loadIsleback(): Promise<Isleback> {
  const [geometry, skin, lie] = await Promise.all([shape(), picture('skin'), picture('lie')]);
  const beat = uniform(0), key = uniform(new THREE.Color()), keyDir = uniform(new THREE.Vector3(0, 1, 0)), sky = uniform(new THREE.Color()), land = uniform(new THREE.Color()), dark = uniform(0), turned = uniform(new THREE.Matrix3());

  /** How far a point is lifted by the beat of its wings, which runs out along them and back down its tail. */
  const lift = Fn(([x, z]: [Float, Float]) => {
    const r = abs(x).div(SPAN), s = z.sub(HEAD).div(LONG), aft = smoothstep(0.52, 1, s);
    return pow(r, 1.8).mul(13).mul(sin(beat.sub(r.mul(1.9)).sub(z.mul(0.016)))).add(aft.mul(aft).mul(6).mul(sin(beat.sub(2.3).sub(s.mul(1.4))))).sub(sin(beat).mul(1.3));
  }) as unknown as (x: Float, z: Float) => Float;
  const at = positionLocal, up = lift(at.x, at.z), slope = vec2(lift(at.x.add(1), at.z).sub(up), lift(at.x, at.z.add(1)).sub(up));
  const kind = varying(attribute<'float'>('kind', 'float')), hue = varying(attribute<'vec4'>('hue', 'vec4')).xyz, own = varying(at as unknown as Vec3), bent = varying(slope), stood = varying(normalLocal as unknown as Vec3);
  const m = new Hide();
  m.name = 'isleback';
  // A weed that trails from its hem has where it is along itself, and its lot, in place of a colour: it streams and sways, the end the most.
  const told0 = attribute<'vec4'>('hue', 'vec4'), weed = smoothstep(3.5, 3.6, attribute<'float'>('kind', 'float')), along = told0.y, stir = beat.mul(1.9).sub(along.mul(4.2)).add(told0.x.mul(40));
  m.positionNode = vec3(at.x.add(sin(stir).mul(along).mul(weed).mul(1.7)), at.y.add(up).add(sin(stir.mul(0.83).add(2)).mul(along).mul(weed).mul(1.5)), at.z);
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
    // The sun, past the clouds; what comes through a wing held against it; the sky; and the land's own light from under it.
    const sun = dot(face, keyDir), rays = key.mul(cloudShadowNode(positionWorld, keyDir as unknown as Vec3, float(0.7)));
    const through = max(sun.negate(), 0).mul(smoothstep(20, 74, abs(x))).mul(beast);
    const light = rays.mul(smoothstep(-0.12, 1, sun).mul(1.06)).add(rays.mul(vec3(0.42, 0.8, 0.86)).mul(through).mul(0.75)).add(mix(land, sky, smoothstep(-0.75, 0.8, face.y)));
    const eye = normalize(cameraPosition.sub(positionWorld)), half = normalize(eye.add(keyDir)), wet = pow(max(dot(face, half), 0), 36).mul(0.3).add(pow(float(1).sub(max(dot(face, eye), 0)), 4).mul(0.12)).mul(select(built, float(0), smoothstep(0.35, 0.2, paint.g.sub(paint.b))));
    // By night its freckles shine, and a slow light runs through them from its head to its tail; and somebody is at home.
    const run = sin(z.mul(0.055).sub(beat.mul(0.9))).mul(0.5).add(0.5), stars = paint.a.mul(select(built, float(0), float(1))).mul(run.mul(run).mul(0.85).add(0.3)).mul(dark);
    const lit = select(trails, vec3(0.3, 1.3, 1.9).mul(smoothstep(0.8, 1, hue.y).mul(hue.z).mul(dark).mul(1.6)), select(kind.greaterThan(2.5), vec3(2.6, 1.25, 0.4).mul(dark.mul(0.9).add(0.1)), vec3(0)));
    return vec4(albedo.mul(light).add(rays.mul(wet)).add(vec3(0.16, 0.62, 0.95).mul(stars).mul(1.35)).add(lit), 1);
  })() as unknown as Node<'vec4'>;
  // A crown is leaves and not a ball: where it turns away from the eye it is ragged, and the sky is seen between them.
  m.maskNode = Fn(() => {
    const leafy = kind.greaterThan(0.5).and(kind.lessThan(1.5)), turnedAway = abs(dot(normalize(turned.mul(stood)), normalize(cameraPosition.sub(positionWorld))));
    return leafy.not().or(texture(cloths.cloth, vec2(own.x.sub(own.z.mul(0.7)), own.y.add(own.z.mul(0.4))).div(4)).r.mul(1.25).sub(0.32).lessThan(turnedAway));
  })() as unknown as Node<'bool'>;
  m.side = THREE.DoubleSide;
  const mesh = new THREE.Mesh(geometry, m);
  Object.assign(mesh, { name: 'isleback', castShadow: false, receiveShadow: false, visible: false });

  const pose: Pose = { at: new THREE.Vector3(), heads: new THREE.Vector2(0, -1), climb: 0, bank: 0 }, turn = new THREE.Euler(0, 0, 0, 'YXZ');
  let heights: Float32Array | null = null, world: unknown = null;
  return {
    mesh,
    follow(clock, seconds, seed, there) {
      if (!heights || world !== seed) { heights = heightsOf((x, z) => surfaceBlockAt(x, z).groundY); world = seed; }
      poseAt(islebackLive.clock ?? clock, heights, pose);
      mesh.visible = there > 0;
      islebackAt.value.set(pose.at.x, pose.at.y, pose.at.z, there); islebackHeads.value.copy(pose.heads);
      if (!mesh.visible) return;
      mesh.position.copy(pose.at);
      mesh.quaternion.setFromEuler(turn.set(pose.climb, Math.atan2(-pose.heads.x, -pose.heads.y), pose.bank));
      mesh.updateMatrixWorld(); turned.value.setFromMatrix4(mesh.matrixWorld);
      beat.value = seconds * 0.82;
      const f = skyFrameRef.current;
      key.value.copy(f.keyColor).multiplyScalar(f.keyIntensity / Math.PI); keyDir.value.fromArray(f.keyDir);
      sky.value.copy(f.hemiSky).multiplyScalar(f.hemiIntensity / Math.PI);
      sky.value.r += f.ambient.r * f.ambientIntensity / Math.PI; sky.value.g += f.ambient.g * f.ambientIntensity / Math.PI; sky.value.b += f.ambient.b * f.ambientIntensity / Math.PI;
      const lie = Math.max(0, f.keyDir[1]!) * 0.42; land.value.setRGB(key.value.r * 0.86 * lie + sky.value.r * 0.5, key.value.g * lie + sky.value.g * 0.52, key.value.b * 0.72 * lie + sky.value.b * 0.54);
      dark.value = 1 - THREE.MathUtils.smoothstep(f.daylight, 0.08, 0.55);
    },
    dispose() { islebackAt.value.w = 0; geometry.dispose(); m.dispose(); skin.dispose(); lie.dispose(); },
  };
}
