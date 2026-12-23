// scene.jsx — the Lost Pup's place: the storm round the player, the prints on the snow, the standing stones, the den and the
// hollow log, the pup before it is anyone's and its mother. Drawn from the run (missions/pup/run.js) each frame.
import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { RigidBody, CuboidCollider, CylinderCollider, BallCollider } from '@react-three/rapier';
import { useGameStore } from '../../store/useGameStore';
import { worldDelta, worldNow } from '../../game/worldClock.js';
import { PooledLight } from '../../render/lightPool.jsx';
import { TIERS } from '../../render/quality.js';
import { lightningFlashRef } from '../../render/mood.js';
import { HoundBody, type HoundAt } from '../../pets/HoundBody.tsx';
import { MOUNTS, riding } from '../../pets/ride.ts';
import { STAGES } from '../../pets/pup.ts';
import { STEP_M, type Spot } from './trail.ts';
import { LAST, LEGS, sanitize } from './rules.ts';
import { stonesOf, windOver, type PupRun } from './run.ts';

type At = [number, number, number];
type Disc = [x: number, z: number, rx: number, rz: number];
interface Print { x: number; z: number; yaw: number; leg: number }
type Shell = THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
type Flecks = THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
interface RunProps { run: PupRun }

const DAY = new THREE.Color('#DCE8F4'), NIGHT = new THREE.Color('#33415E'), FLASH = new THREE.Color('#FFFFFF');
const SHELLS: [number, number][] = [[11, 0.2], [17, 0.34], [26, 0.52], [38, 0.8]]; // metres from the eye, and how much of what is past it each hides
const FLAKES = 900, BOX = 26;

/** The storm: the air whitening with distance, and snow driven across it. It rides on the camera. */
function Storm({ run }: RunProps) {
  const camera = useThree((s) => s.camera);
  const air = useRef<THREE.Group>(null), snow = useRef<Flecks>(null);
  const tier = useGameStore((s) => s.qualityTier);
  const count = Math.round(FLAKES * (TIERS[tier as keyof typeof TIERS] || TIERS.low).weather);
  const flakes = useMemo(() => Array.from({ length: FLAKES }, (_, i) => [((i * 0.754877) % 1) * BOX, ((i * 0.569840) % 1) * BOX, ((i * 0.431) % 1) * BOX, 0.7 + ((i * 0.317) % 1) * 0.6]), []);
  const tmp = useMemo(() => ({ m: new THREE.Matrix4(), q: new THREE.Quaternion(), p: new THREE.Vector3(), s: new THREE.Vector3(), v: new THREE.Vector3(), x: new THREE.Vector3(1, 0, 0), c: new THREE.Color(), off: new THREE.Vector3() }), []);
  useFrame((_, delta) => {
    if (!air.current || !snow.current) return;
    const k = run.storm(), dt = worldDelta(delta);
    air.current.visible = snow.current.visible = k > 0.01;
    if (k <= 0.01) return;
    const g = run.gust();
    air.current.position.copy(camera.position);
    tmp.c.copy(useGameStore.getState().isDay ? DAY : NIGHT).lerp(FLASH, Math.min(0.8, (lightningFlashRef.current || 0) * 0.5));
    (air.current.children as Shell[]).forEach((m, i) => { m.material.opacity = Math.min(0.97, SHELLS[i][1] * k * (1 + g * 0.35)); m.material.color.copy(tmp.c); });
    // The wind the snow rides: hard and level in a gust, falling between them.
    const n = run.windyLeg(), pts = run.site()!.points;
    const w = n ? windOver(pts[n - 1], pts[n]) : { x: 0.8, z: 0.6 };
    const speed = 9 + 22 * g;
    tmp.v.set(w.x * speed, -5 + 2 * g, w.z * speed);
    tmp.off.addScaledVector(tmp.v, dt);
    tmp.q.setFromUnitVectors(tmp.x, tmp.p.copy(tmp.v).normalize());
    const wrap = (v: number) => ((v % BOX) + BOX) % BOX - BOX / 2;
    const cx = camera.position.x, cy = camera.position.y, cz = camera.position.z;
    for (let i = 0; i < count; i++) {
      const [x, y, z, s] = flakes[i];
      tmp.p.set(cx + wrap(x + tmp.off.x * s - cx), cy + wrap(y + tmp.off.y * s - cy), cz + wrap(z + tmp.off.z * s - cz));
      snow.current.setMatrixAt(i, tmp.m.compose(tmp.p, tmp.q, tmp.s.set(0.12 + speed * 0.014, 0.028 * s, 0.028 * s)));
    }
    snow.current.count = Math.round(count * Math.min(1, k * 1.2));
    snow.current.instanceMatrix.needsUpdate = true;
  });
  return (
    <>
      <group ref={air} visible={false}>
        {SHELLS.map(([r], i) => (
          <mesh key={r} renderOrder={40 - i} frustumCulled={false}>
            <sphereGeometry args={[r, 24, 16]} />
            <meshBasicMaterial side={THREE.BackSide} transparent opacity={0} depthWrite={false} fog={false} />
          </mesh>
        ))}
      </group>
      <instancedMesh ref={snow} args={[undefined, undefined, FLAKES]} frustumCulled={false} renderOrder={45} visible={false}>
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial color="#FFFFFF" transparent opacity={0.85} depthWrite={false} fog={false} />
      </instancedMesh>
    </>
  );
}

/** Discs on the ground, as one geometry facing up: [x, z, radius x, radius z] each, the foot's front at +z. */
function printShape(discs: Disc[]) {
  const pos: number[] = [], idx: number[] = [];
  for (const [x, z, rx, rz] of discs) {
    const at = pos.length / 3, n = 12;
    pos.push(x, 0, z);
    for (let i = 0; i < n; i++) pos.push(x + Math.cos((i / n) * Math.PI * 2) * rx, 0, z + Math.sin((i / n) * Math.PI * 2) * rz);
    for (let i = 0; i < n; i++) idx.push(at, at + 1 + ((i + 1) % n), at + 1 + i);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setIndex(idx);
  return g;
}
const PAW: Disc[] = [[0, -0.05, 0.13, 0.11], [-0.14, 0.1, 0.05, 0.07], [-0.05, 0.17, 0.05, 0.075], [0.05, 0.17, 0.05, 0.075], [0.14, 0.1, 0.05, 0.07]];
const HOOF: Disc[] = [[-0.075, 0, 0.06, 0.17], [0.075, 0, 0.06, 0.17]];

/** Every print of the trail, and of the ox's that crosses it: { x, z, yaw, leg } in the world. */
function trailPrints(points: readonly Spot[]) {
  const paws: Print[] = [], hooves: Print[] = [];
  const along = (a: Spot, b: Spot, n: number, gap: number, side: number, bend: number, out: Print[], leg: number, from = 0) => {
    const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz), steps = Math.floor(d / gap);
    for (let i = from; i < steps; i++) {
      const u = i / steps, sway = Math.sin(u * Math.PI) * bend, foot = i % 2 ? side : -side;
      const slope = (Math.cos(u * Math.PI) * bend * Math.PI) / d;
      out.push({ x: a.x + dx * u + (-dz / d) * (sway + foot), z: a.z + dz * u + (dx / d) * (sway + foot), yaw: Math.atan2(dx - dz * slope, dz + dx * slope), leg });
    }
  };
  for (let n = 1; n <= LAST; n++) if (LEGS[n] !== 'cry') along(points[n - 1], points[n], n, 0.62, 0.17, n % 2 ? 3 : -3, paws, n);
  const f = LEGS.indexOf('fork'), a = points[f - 1], b = points[f];
  // The ox went the other way: as plain a trail, longer in the stride, and it only leads to where the ox lay down.
  const t = Math.atan2(b.z - a.z, b.x - a.x) + 1.15;
  along(a, { x: a.x + Math.cos(t) * STEP_M * 1.1, z: a.z + Math.sin(t) * STEP_M * 1.1 }, f, 0.95, 0.26, 2, hooves, f, 1);
  return { paws, hooves };
}

/** Prints on the ground, each laid when the player comes near enough to need it, and the wind's to cover. */
function Prints({ run, list, discs }: RunProps & { list: Print[]; discs: Disc[] }) {
  const mesh = useRef<Flecks>(null);
  const geometry = useMemo(() => printShape(discs), [discs]);
  const tmp = useMemo(() => ({ m: new THREE.Matrix4(), q: new THREE.Quaternion(), t: new THREE.Quaternion(), p: new THREE.Vector3(), n: new THREE.Vector3(), up: new THREE.Vector3(0, 1, 0), s: new THREE.Vector3(1, 1, 1), at: 0, laid: 0 }), []);
  const spots = useRef<boolean[]>([]);
  useFrame(({ camera }) => {
    if (!mesh.current) return;
    const { getMobFloor } = useGameStore.getState(), ground = run.site()!.ground, r = run.record();
    const fades = run.windyLeg() ? run.gust() : 0;
    mesh.current.material.opacity = 0.62 * (1 - fades * 0.9);
    if (!getMobFloor || tmp.laid === list.length) { mesh.current.count = r.found ? 0 : tmp.laid; return; }
    // A handful of casts a frame, over the whole list in about a second.
    for (let k = 0; k < 24; k++) {
      const i = tmp.at = (tmp.at + 1) % list.length;
      const f = list[i];
      if (spots.current[i] || Math.hypot(f.x - camera.position.x, f.z - camera.position.z) > 34) continue;
      const feet = ground(f.x, f.z) + 0.6;
      const floor = (x: number, z: number) => getMobFloor(x, z, feet) ?? NaN; // null: no ground there yet
      const y = floor(f.x, f.z), yx = floor(f.x + 0.4, f.z), yz = floor(f.x, f.z + 0.4);
      if (![y, yx, yz].every(Number.isFinite)) continue;
      spots.current[i] = true;
      tmp.n.set(-(yx - y) / 0.4, 1, -(yz - y) / 0.4).normalize();
      tmp.q.setFromUnitVectors(tmp.up, tmp.n).multiply(tmp.t.setFromAxisAngle(tmp.up, f.yaw));
      tmp.p.set(f.x, y, f.z).addScaledVector(tmp.n, 0.035);
      mesh.current.setMatrixAt(tmp.laid++, tmp.m.compose(tmp.p, tmp.q, tmp.s));
      mesh.current.instanceMatrix.needsUpdate = true;
    }
    mesh.current.count = r.found ? 0 : tmp.laid;
  });
  return (
    <instancedMesh ref={mesh} args={[geometry, undefined, list.length]} frustumCulled={false} renderOrder={2}>
      <meshBasicMaterial color="#24406E" transparent opacity={0.62} depthWrite={false} polygonOffset polygonOffsetFactor={-4} polygonOffsetUnits={-4} />
    </instancedMesh>
  );
}

const rock = { color: '#7C8796', roughness: 0.95 };

/** A boulder: a rough ball, squashed, half sunk. */
function Boulder({ at, r, squash = 0.8, turn = 0 }: { at: At; r: number; squash?: number; turn?: number }) {
  return (
    <group position={at} rotation={[0, turn, 0]}>
      <mesh scale={[r, r * squash, r * 0.9]} castShadow receiveShadow><dodecahedronGeometry args={[1, 1]} /><meshStandardMaterial {...rock} flatShading /></mesh>
      <mesh position={[0, r * squash * 0.55, 0]} scale={[r * 0.86, r * squash * 0.5, r * 0.78]}><dodecahedronGeometry args={[1, 1]} /><meshStandardMaterial color="#F3F8FF" roughness={0.85} /></mesh>
      <RigidBody type="fixed" colliders={false}><BallCollider args={[r * 0.86]} position={[0, r * (squash - 0.86) * 0.5, 0]} /></RigidBody>
    </group>
  );
}

/** A standing stone, broad enough to hide behind. `yaw` turns its face to the wind. */
function StandingStone({ at, yaw }: { at: At; yaw: number }) {
  return (
    <group position={at} rotation={[0, yaw, 0]}>
      <mesh position={[0, 1.3, 0]} rotation={[0.05, 0, 0.04]} castShadow receiveShadow><cylinderGeometry args={[0.8, 1.15, 3.6, 6]} /><meshStandardMaterial {...rock} flatShading /></mesh>
      <mesh position={[0, 3.12, 0]} rotation={[0.05, 0, 0.04]}><cylinderGeometry args={[0.62, 0.82, 0.22, 6]} /><meshStandardMaterial color="#F3F8FF" roughness={0.85} /></mesh>
      <RigidBody type="fixed" colliders={false}><CylinderCollider args={[1.8, 0.95]} position={[0, 1.3, 0]} /></RigidBody>
    </group>
  );
}

const BARK = [[0.86, 1.8], [0.86, -1.8], [1.14, -1.8], [1.2, -0.6], [1.12, 0.5], [1.18, 1.8], [0.86, 1.8]].map(([x, y]) => new THREE.Vector2(x, y));
/** The hollow log the pup hid in, open toward the way the player comes. */
function HollowLog({ at, yaw }: { at: At; yaw: number }) {
  return (
    <group position={at} rotation={[0, yaw, 0]}>
      <mesh position={[0, 0.85, 1.6]} rotation={[Math.PI / 2, 0, 0]} castShadow receiveShadow>
        <latheGeometry args={[BARK, 14]} /><meshStandardMaterial color="#6B4A35" roughness={0.95} flatShading />
      </mesh>
      {/* The cut wood at the mouth, bright enough to find through the snow. */}
      <mesh position={[0, 0.85, -0.215]} rotation={[0, Math.PI, 0]}><ringGeometry args={[0.86, 1.12, 14]} /><meshStandardMaterial color="#D9AE78" roughness={0.9} /></mesh>
      <mesh position={[1.12, 1.35, 1.1]} rotation={[0.3, 0, -0.9]} castShadow><cylinderGeometry args={[0.1, 0.2, 0.9, 7]} /><meshStandardMaterial color="#6B4A35" roughness={0.95} flatShading /></mesh>
      <mesh position={[0, 1.78, 1.6]} scale={[0.8, 0.2, 1.7]}><sphereGeometry args={[1, 12, 8]} /><meshStandardMaterial color="#F3F8FF" roughness={0.85} /></mesh>
      <RigidBody type="fixed" colliders={false}>
        {[-1.05, 1.05].map((x) => <CuboidCollider key={x} args={[0.15, 0.9, 1.8]} position={[x, 0.9, 1.6]} />)}
        <CuboidCollider args={[1.1, 0.12, 1.8]} position={[0, 1.95, 1.6]} />
        <CuboidCollider args={[1.1, 0.9, 0.15]} position={[0, 0.9, 3.4]} />
      </RigidBody>
    </group>
  );
}

const SPARKS = 7;
/** Blue sparks that fly from the player toward the whimper, so a player with the sound off can follow it too. */
function Sparks({ run }: RunProps) {
  const mesh = useRef<Flecks>(null);
  const tmp = useMemo(() => ({ m: new THREE.Matrix4(), q: new THREE.Quaternion(), p: new THREE.Vector3(), s: new THREE.Vector3(), from: new THREE.Vector3(), of: -1 }), []);
  useFrame(({ camera }) => {
    if (!mesh.current) return;
    const c = run.cry(), t = (worldNow() - c.at) / 1000;
    mesh.current.visible = t >= 0 && t < 3.4;
    if (!mesh.current.visible) return;
    if (tmp.of !== c.at) { tmp.of = c.at; tmp.from.copy(camera.position); }
    const dx = c.x - tmp.from.x, dz = c.z - tmp.from.z, d = Math.hypot(dx, dz) || 1, reach = Math.min(d, 15);
    for (let i = 0; i < SPARKS; i++) {
      const u = Math.min(1, Math.max(0, (t - i * 0.16) / 2.1)), life = Math.sin(Math.PI * u);
      const x = tmp.from.x + (dx / d) * (2 + reach * u) + Math.sin(t * 5 + i * 2) * 0.35, z = tmp.from.z + (dz / d) * (2 + reach * u) + Math.cos(t * 4 + i) * 0.35;
      tmp.p.set(x, Math.max(run.site()!.ground(x, z) + 0.7, tmp.from.y - 0.5 - u * 0.5) + Math.sin(t * 6 + i) * 0.2, z);
      mesh.current.setMatrixAt(i, tmp.m.compose(tmp.p, tmp.q, tmp.s.setScalar(0.001 + life * (0.13 - i * 0.008))));
    }
    mesh.current.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, SPARKS]} frustumCulled={false} renderOrder={46} visible={false}>
      <icosahedronGeometry args={[1, 1]} />
      <meshBasicMaterial color="#7FE3FF" toneMapped={false} fog={false} />
    </instancedMesh>
  );
}

export function PupScene({ run }: RunProps) {
  const site = run.site()!;
  const raw = useGameStore((s) => s.missions?.pup);
  const r = useMemo(() => sanitize(raw), [raw]);
  const { paws, hooves } = useMemo(() => trailPrints(site.points), [site]);
  const g = site.ground;
  useFrame((_, delta) => run.frame(worldDelta(delta)));
  const readMother = useMemo(() => {
    const at = {} as HoundAt;
    return () => {
      const m = run.mother;
      if (!m.placed || riding() === 'mother') return null;
      at.x = m.x; at.y = m.y; at.z = m.z; at.yaw = m.yaw; at.mps = m.mps; at.scale = MOUNTS.mother.scale;
      return at;
    };
  }, [run]);
  const readCub = useMemo(() => {
    const at = {} as HoundAt;
    return () => {
      const c = run.cub;
      if (run.record().pet || !c.x) return null;
      const joy = Math.max(0, c.happyUntil - worldNow());
      at.x = c.x; at.y = c.y + (joy ? Math.abs(Math.sin(joy / 110)) * 0.2 : 0); at.z = c.z; at.yaw = c.yaw; at.mps = c.mps; at.scale = STAGES[1].scale;
      return at;
    };
  }, [run]);
  const last = site.points[LAST], from = site.points[LAST - 1];
  const inward = Math.atan2(last.x - from.x, last.z - from.z);
  const out = Math.atan2(site.points[1].x - site.x, site.points[1].z - site.z);
  return (
    <>
      <Storm run={run} />
      <Prints run={run} list={paws} discs={PAW} />
      <Prints run={run} list={hooves} discs={HOOF} />
      <Sparks run={run} />
      {[2.1, 2.75, 3.5, 4.15].map((a, i) => {
        const x = site.x + Math.sin(out + a) * 5.4, z = site.z + Math.cos(out + a) * 5.4;
        return <Boulder key={a} at={[x, g(x, z) + 0.7, z]} r={2.2 + (i % 2) * 0.7} squash={0.95} turn={a} />;
      })}
      {LEGS.flatMap((kind, n) => (kind !== 'wind' ? [] : stonesOf(site.points[n - 1], site.points[n]).map((s, i) => {
        const w = windOver(site.points[n - 1], site.points[n]);
        return <StandingStone key={`${n}${i}`} at={[s.x, g(s.x, s.z), s.z]} yaw={Math.atan2(w.x, w.z)} />;
      })))}
      <HollowLog at={[last.x, g(last.x, last.z) - 0.1, last.z]} yaw={inward} />
      <Boulder at={[last.x + Math.cos(inward) * 3.2, g(last.x + Math.cos(inward) * 3.2, last.z - Math.sin(inward) * 3.2) + 0.2, last.z - Math.sin(inward) * 3.2]} r={1.5} turn={1} />
      {!r.pet && <PooledLight position={[last.x, g(last.x, last.z) + 1, last.z]} intensity={5} distance={9} color="#7FE3FF" />}
      <HoundBody read={readMother} />
      <HoundBody read={readCub} />
    </>
  );
}

