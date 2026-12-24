// LoftView.tsx: the hill that hangs in the air (loft.ts): the wind that turns up through its well with what it has picked up, the brook that runs off
// its edge and is mist before it lands, and what was left on top.
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { MeshBasicNodeMaterial, MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import { attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, cos, cross, float, fract, mix, mx_noise_float, normalize, positionGeometry, sin, smoothstep, uniform, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import { useFrame } from '@react-three/fiber';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CuboidCollider, RigidBody } from '@react-three/rapier';
import { useGameStore } from '../../store/useGameStore';
import { worldNow } from '../../game/worldClock.ts';
import { skyFrameRef } from '../../render/mood.ts';
import { TIMBER } from '../../world/structureColliders.ts';
import { loadPlace } from '../../render/placeModels.ts';
import { windAt } from '../../render/windNode.ts';
import file from '../../render/models/landmark-loft.glb?url';
import { makeSeededRandom } from '../../game/seededRandom.ts';
import { Block, GILT } from '../pieces.tsx';
import { Chest } from '../props.tsx';
import { GOLD } from '../glows.ts';
import { OPEN } from './kind.ts';
import { LEFT, LOFT } from './loftAir.ts';
import type { Statue } from './statues.ts';
import type { Secrets } from './secrets.ts';

type Any = Node;
const RIBBONS = 26, BITS = 150;
/** Where the brook leaves the turf: its way round, and how far it falls before it is all mist. */
const BROOK = { a: -2.42, r: 17.4, fall: 33, w: 2.6 } as const;

const time = uniform(0), day = uniform(new THREE.Color(1, 1, 1));

/** `n` quads, each with four throws of the dice. */
function quads(name: string, n: number, rows: number) {
  const plane = new THREE.PlaneGeometry(1, 1, 1, rows), g = new THREE.InstancedBufferGeometry(), r = makeSeededRandom(name);
  g.index = plane.index;
  for (const a of ['position', 'uv']) g.setAttribute(a, plane.getAttribute(a));
  g.setAttribute('dice', new THREE.InstancedBufferAttribute(Float32Array.from({ length: n * 4 }, () => r()), 4));
  g.instanceCount = n;
  return g;
}
const air = (name: string) => Object.assign(new MeshBasicNodeMaterial({ name, transparent: true, depthWrite: false, side: THREE.DoubleSide }), { fog: true });

/** Ribbons of wind, each a piece of a screw up through the well, drawn out along the way it goes and turned to the eye. */
function ribbons() {
  const m = air('loft wind'), d = attribute<'vec4'>('dice', 'vec4'), at = (up: Any) => {
    const h = up as ReturnType<typeof float>, a = d.y.mul(6.283).add(h.mul(0.13)), r = d.z.mul(3.4).add(0.9).add(smoothstep(LOFT.top - 2, LOFT.top + 6, h).mul(9));
    return vec3(cos(a).mul(r), h, sin(a).mul(r));
  };
  const head = fract(time.mul(d.w.mul(0.05).add(0.1)).add(d.x)).mul(LOFT.top + 14).sub(2), along = uv().y, h = head.sub(along.mul(d.w.mul(4).add(4)));
  const p = at(h), way = normalize(at(h.add(0.4)).sub(p)), world = positionLocalOf(p), side = normalize(cross(way, cameraPosition.sub(world)));
  m.vertexNode = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(world.add(side.mul(positionGeometry.x.mul(0.3))), 1)));
  const show = varying(smoothstep(-1, 3, h).mul(smoothstep(LOFT.top + 11, LOFT.top + 2, h)));
  const across = uv().x.sub(0.5).abs().mul(2).oneMinus();
  m.colorNode = vec4(day.mul(1.1), across.mul(across).mul(sin(along.mul(3.1416))).mul(show).mul(0.6));
  return m;
}
/** Turned leaves, grass and crumbs of earth that go up with it. */
function bits() {
  const m = air('loft bits'), d = attribute<'vec4'>('dice', 'vec4');
  const h = fract(time.mul(d.w.mul(0.05).add(0.06)).add(d.x)).mul(LOFT.top + 12).sub(1), a = d.y.mul(6.283).add(h.mul(0.17)).add(time.mul(0.25)), r = d.z.sqrt().mul(4.4).add(smoothstep(LOFT.top, LOFT.top + 9, h).mul(8));
  const p = vec3(cos(a).mul(r), h, sin(a).mul(r)), world = positionLocalOf(p), spin = time.mul(d.w.mul(3).add(1)).add(d.x.mul(40)), c = cos(spin), s = sin(spin);
  const q = vec2(positionGeometry.x.mul(c).sub(positionGeometry.y.mul(s)), positionGeometry.x.mul(s).add(positionGeometry.y.mul(c))).mul(vec2(cos(spin.mul(1.7)).mul(0.7).add(0.3), 1));
  const size = d.z.mul(0.12).add(0.09), eye = cameraViewMatrix.mul(vec4(world, 1));
  m.vertexNode = cameraProjectionMatrix.mul(vec4(eye.xy.add(q.mul(size)), eye.zw));
  const hue = varying(mix(mix(vec3(0.42, 0.62, 0.16), vec3(0.85, 0.62, 0.16), d.w), vec3(0.3, 0.2, 0.12), smoothstep(0.62, 0.66, d.x))), show = varying(smoothstep(-1, 1.5, h).mul(smoothstep(LOFT.top + 11, LOFT.top + 5, h)));
  const x = uv().x.sub(0.5).abs(), y = uv().y;
  m.colorNode = vec4(hue.mul(day), smoothstep(0, 0.12, sin(y.mul(3.1416)).mul(0.42).sub(x)).mul(show));
  return m;
}
const place = uniform(new THREE.Vector3()), turn = uniform(new THREE.Vector2(1, 0));
/** From the statue's frame into the world. */
const positionLocalOf = (p: ReturnType<typeof vec3>) => vec3(p.x.mul(turn.x).add(p.z.mul(turn.y)), p.y, p.z.mul(turn.x).sub(p.x.mul(turn.y))).add(place);

/** The brook: a sheet that leaves the turf whole, tears as it falls and is mist at its foot. */
function water() {
  const m = air('loft water'), down = uv().y.oneMinus(), x = uv().x.sub(0.5).mul(2);
  const run = time.mul(1.5), tears = mx_noise_float(vec3(uv().x.mul(5), down.mul(7).sub(run), 1.7)), fine = mx_noise_float(vec3(uv().x.mul(17), down.mul(16).sub(run.mul(1.9)), 4.1));
  const body = smoothstep(1, 0.55, x.abs().add(tears.mul(0.3))), torn = smoothstep(down.mul(1.05).sub(0.55), down.mul(1.05).sub(0.1), tears.mul(0.7).add(fine.mul(0.45)).add(0.15));
  m.colorNode = vec4(mix(vec3(0.6, 0.8, 0.9), vec3(1), fine.mul(0.8).add(0.55).clamp(0, 1).max(down)).mul(day).mul(1.05), body.mul(torn).mul(smoothstep(1, 0.7, down)).mul(0.85));
  return m;
}
/** The way it falls: out from the edge and down, wider and more spread the lower, as a strip in the statue's frame. */
function fall() {
  const g = new THREE.PlaneGeometry(1, 1, 6, 22), p = g.getAttribute('position'), c = Math.cos(BROOK.a), s = Math.sin(BROOK.a);
  for (let i = 0; i < p.count; i++) {
    const t = 0.5 - p.getY(i), x = p.getX(i) * BROOK.w * (1 + t * 0.9), out = BROOK.r - 1.6 + 4.2 * Math.sqrt(Math.min(1, t * 2.2)) + (0.5 - Math.abs(p.getX(i))) * 0.5, up = LOFT.top + 0.35 - 0.6 * smooth(t * 12) - BROOK.fall * t ** 1.35;
    p.setXYZ(i, c * out - s * x, up, -(s * out + c * x));
  }
  return g;
}
/** How much grass there is on it, and flowers in it; how far off they are drawn, metres. */
const BLADES = 14000, BLOOMS = 260, GRASS_M = 75;
/** The share of the tufts a slower card draws, each the wider for it. */
const SHARE = { low: 0.35, med: 0.5, high: 1 } as const;
const stout = uniform(1);
/** Places on the turf, `n` of them: x, up, z and a throw of the dice, in the statue's frame, found on the model's own face. */
function turfSpots(g: THREE.BufferGeometry, n: number, name: string) {
  const p = g.getAttribute('position'), index = g.index!.array, r = makeSeededRandom(name), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), e = new THREE.Vector3(), f = new THREE.Vector3();
  const faces: number[] = [], sums: number[] = [];
  let sum = 0;
  for (let i = 0; i < index.length; i += 3) {
    a.fromBufferAttribute(p, index[i]); b.fromBufferAttribute(p, index[i + 1]); c.fromBufferAttribute(p, index[i + 2]);
    if (Math.min(a.y, b.y, c.y) < LOFT.top - 0.6 || Math.max(a.y, b.y, c.y) > LOFT.top + 2.6) continue;
    e.subVectors(b, a).cross(f.subVectors(c, a));
    const area = e.length() / 2;
    if (e.y / 2 < area * 0.8 || Math.hypot(a.x - LEFT.x, a.z - LEFT.z) < 3.4) continue;
    faces.push(i); sums.push(sum += area);
  }
  return Float32Array.from({ length: n * 4 }, (() => {
    const at = [0, 0, 0, 0];
    return (_: unknown, k: number) => {
      if (k % 4 === 0) {
        const want = r() * sum;
        let lo = 0, hi = sums.length - 1;
        while (lo < hi) { const mid = (lo + hi) >> 1; if (sums[mid] < want) lo = mid + 1; else hi = mid; }
        const i = faces[lo] ?? 0;
        let u = r(), v = r();
        if (u + v > 1) { u = 1 - u; v = 1 - v; }
        a.fromBufferAttribute(p, index[i]); b.fromBufferAttribute(p, index[i + 1]); c.fromBufferAttribute(p, index[i + 2]);
        a.addScaledVector(b.sub(a), u).addScaledVector(c.sub(e.fromBufferAttribute(p, index[i])), v);
        at[0] = a.x; at[1] = a.y; at[2] = a.z; at[3] = r();
      }
      return at[k % 4];
    };
  })());
}
const instanced = (shape: THREE.BufferGeometry, spots: Float32Array) => {
  const g = new THREE.InstancedBufferGeometry();
  g.index = shape.index;
  for (const name of ['position', 'normal', 'uv']) g.setAttribute(name, shape.getAttribute(name));
  g.setAttribute('spot', new THREE.InstancedBufferAttribute(spots, 4));
  g.instanceCount = spots.length / 4;
  return g;
};
/** Five blades that share a spot, told apart by their z. */
const tuft = () => mergeGeometries(Array.from({ length: 5 }, (_, i) => new THREE.PlaneGeometry(1, 1, 1, 2).translate(0, 0, i)))!;
/** Grass as the meadow's is, in a mass of tufts; or the flowers in it. */
function growing(name: string, bloom: boolean) {
  const m = new MeshStandardNodeMaterial({ name, roughness: 0.85, metalness: 0, side: THREE.DoubleSide }), at = attribute<'vec4'>('spot', 'vec4'), t = uv().y;
  // Which blade of its tuft: each stands a step off the spot, leans its own way and is as tall as it likes.
  const nth = bloom ? float(0) : positionGeometry.z, d = fract(at.w.mul(vec3(17.31, 57.77, 91.13)).add(nth.mul(vec3(0.37, 0.61, 0.23)))), way = at.w.mul(400).add(nth.mul(2.2)), off = vec2(cos(way.mul(3.1)), sin(way.mul(3.1))).mul(nth.mul(0.055)), tall = bloom ? d.x.mul(0.3).add(0.72) : d.x.mul(0.5).add(0.52).mul(mx_noise_float(at.xz.mul(0.35)).mul(0.5).add(1));
  const blows = windAt(place.xz.add(at.xz)) as unknown as ReturnType<typeof vec3>, air2 = blows.xy.mul(blows.z), lean = vec2(cos(way.mul(1.7)), sin(way.mul(1.7))).mul(d.y.mul(0.3).add(0.1)).add(vec2(turn.x.mul(air2.x).sub(turn.y.mul(air2.y)), turn.y.mul(air2.x).add(turn.x.mul(air2.y))).mul(0.3));
  if (bloom) {
    const c = cos(way), s = sin(way), q = positionGeometry;
    m.positionNode = at.xyz.add(vec3(q.x.mul(c).sub(q.z.mul(s)).mul(0.1), q.y.mul(0.1).add(tall), q.x.mul(s).add(q.z.mul(c)).mul(0.1))).add(vec3(lean.x, 0, lean.y).mul(tall));
    const out = uv().sub(0.5).length().mul(2);
    m.colorNode = mix(vec3(0.95, 0.6, 0.04), mix(vec3(0.92, 0.9, 0.86), mix(vec3(0.75, 0.24, 0.5), vec3(0.3, 0.34, 0.85), smoothstep(0.84, 0.86, d.z)), smoothstep(0.62, 0.64, d.z)), smoothstep(0.3, 0.36, out));
  } else {
    const side = positionGeometry.x.mul(t.oneMinus().mul(0.024).add(0.004)).mul(2).mul(stout), bent = lean.mul(t.mul(t)).mul(tall);
    m.positionNode = at.xyz.add(vec3(cos(way).mul(side).add(bent.x).add(off.x), t.mul(tall).mul(float(1).sub(lean.length().mul(t).mul(0.35))).sub(0.03), sin(way).mul(side).add(bent.y).add(off.y)));
    m.colorNode = mix(vec3(0.075, 0.2, 0.018), mix(vec3(0.27, 0.55, 0.06), vec3(0.6, 0.68, 0.12), d.z.mul(d.z)), t);
  }
  m.normalNode = normalize(cameraViewMatrix.mul(vec4(0, 1, 0, 0)).xyz);
  return m;
}
const smooth = (t: number) => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };

let kept: ReturnType<typeof make> | null = null;
function make() {
  return { wind: quads('loft wind', RIBBONS, 10), bits: quads('loft bits', BITS, 1), fall: fall(), ribbon: ribbons(), bit: bits(), water: water() };
}

interface Turf { grass: THREE.BufferGeometry; blooms: THREE.BufferGeometry; blade: THREE.Material; bloom: THREE.Material }
let turfKept: Turf | null = null, turfAsked: Promise<Turf | null> | null = null;
/** Its wind, its water and its grass. */
export function LoftAir({ at: loft }: { at: Statue }) {
  const k = useMemo(() => (kept ??= make()), []), [turf, setTurf] = useState<Turf | null>(turfKept), field = useRef<THREE.Group>(null);
  useEffect(() => {
    if (turf) return;
    let live = true;
    turfAsked ??= loadPlace(file).then(({ near }) => (turfKept = near ? {
      grass: instanced(tuft(), turfSpots(near, BLADES, 'loft grass')), blooms: instanced(new THREE.CircleGeometry(1, 7).rotateX(-Math.PI / 2 + 0.3), turfSpots(near, BLOOMS, 'loft blooms')),
      blade: growing('loft grass', false), bloom: growing('loft blooms', true),
    } : null));
    turfAsked.then((t) => { if (live) setTurf(t); }, () => { turfAsked = null; });
    return () => { live = false; };
  }, [turf]);
  useFrame(({ camera }) => {
    const share = SHARE[useGameStore.getState().qualityTier as keyof typeof SHARE] ?? 1;
    stout.value = share ** -0.4;
    if (turf) (turf.grass as THREE.InstancedBufferGeometry).instanceCount = Math.round(BLADES * share);
    if (field.current) field.current.visible = Math.hypot(camera.position.x - loft.x, camera.position.y - loft.y - LOFT.top, camera.position.z - loft.z) < GRASS_M;
    const f = skyFrameRef.current;
    time.value = worldNow() / 1000;
    place.value.set(loft.x, loft.y, loft.z);
    turn.value.set(Math.cos(loft.yaw), Math.sin(loft.yaw));
    day.value.copy(f.hemiSky).multiplyScalar(f.hemiIntensity * 0.32).add(tint.copy(f.keyColor).multiplyScalar(f.keyIntensity * 0.16));
  });
  return (
    <>
      <mesh geometry={k.wind} material={k.ribbon} frustumCulled={false} renderOrder={4} />
      <mesh geometry={k.bits} material={k.bit} frustumCulled={false} renderOrder={4} />
      <mesh geometry={k.fall} material={k.water} position={[loft.x, loft.y, loft.z]} rotation={[0, loft.yaw, 0]} renderOrder={3} />
      <group ref={field} position={[loft.x, loft.y, loft.z]} rotation={[0, loft.yaw, 0]}>
        {turf && <mesh geometry={turf.grass} material={turf.blade} frustumCulled={false} receiveShadow />}
        {turf && <mesh geometry={turf.blooms} material={turf.bloom} frustumCulled={false} receiveShadow />}
      </group>
    </>
  );
}

export function LoftSecret({ at: loft, secrets }: { at: Statue; secrets: Secrets }) {
  const open = useGameStore((s) => { void s.missions; return secrets.found(loft.key) >= OPEN; });
  return (
    <>
      <LoftAir at={loft} />
      <group position={[loft.x, loft.y, loft.z]} rotation={[0, loft.yaw, 0]}>
        <group position={[LEFT.x, LEFT.up, LEFT.z]}>
          <Chest at={{ x: 0, h: 0, z: 0 }} open={open} glow={GOLD} prize={<Block size={[0.34, 0.48, 0.1]} look={GILT} />} />
          <RigidBody type="fixed" colliders={false} userData={TIMBER}><CuboidCollider args={[0.68, 0.45, 0.5]} position={[0, 0.45, 0]} /></RigidBody>
        </group>
      </group>
    </>
  );
}
const tint = new THREE.Color();
