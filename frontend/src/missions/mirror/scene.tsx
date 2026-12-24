// scene.tsx — what stands in the Mirror Shrine beside its stone: the lens, the standing mirrors, the sleeping doors and
// their eyes, the light itself and the chests. All of it is drawn from the run
// (missions/mirror/run.ts) and the plan's numbers.
import { eyeOf } from '../../render/playerEye.ts';
import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { RigidBody, CylinderCollider } from '@react-three/rapier';
import { useGameStore } from '../../store/useGameStore.jsx';
import { worldDelta, worldNow } from '../../game/worldClock.ts';
import { ShutDoor } from '../ShutDoor.tsx';
import { PooledLight } from '../../render/lightPool.jsx';
import { casterMoved } from '../../render/shadowSchedule.js';
import { GLOAM_MODEL_URL, loadCharacterModel } from '../../render/characterModels.ts';
import { BRONZE, Block, GILT, GLASS, Glow, Post, Ring, type Look } from '../pieces.tsx';
import { Chest, GlowLamp } from '../props.tsx';
import { Burst } from '../Burst.tsx';
import { BLAZE } from './run.ts';
import { siteYaw } from '../sites.ts';
import { Stonework } from '../StoneworkView.tsx';
import { HallView } from '../halls/HallView.tsx';
import { WEBGPU } from '../../render/rendererBackend.js';
import { weathered, type Shade } from '../stonework.ts';
import type { Local } from '../types.ts';
import { mirrorPlan, DOORS, LENS, MIRRORS, MIRROR_KEYS, OUT, PAST, POWER_CHEST, SHAFT, SUN_MIRROR, TREASURE, type Door as Doorway, type MirrorKey } from './plan.ts';
import type { MirrorRun } from './run.ts';
import { sanitize } from './rules.ts';

interface RunProps { run: MirrorRun }

const STONE: Look = { kind: 'marble', color: '#F4ECDC' }, SLAB: Look = { kind: 'marble', color: '#4FA6C4' };
const LIGHT = '#FFF0B8', GOLD = '#FFD98A';
/** No water here, and in the court a dark that lifts when its keeper falls. */
const SUNLIT = { face: -1e6, strength: 0, dry: true, clean: 0.5 }, COURT_AIR = { ...SUNLIT, dusk: 1 };
const SEGMENTS = 28;
const Z = new THREE.Vector3(0, 0, 1);

/** The light, a bright core in a soft halo for each straight run of it. A fixed pool of runs, moved every frame. */
function Beams({ run }: RunProps) {
  const core = useRef<THREE.InstancedMesh>(null), halo = useRef<THREE.InstancedMesh>(null);
  const tmp = useMemo(() => ({ m: new THREE.Matrix4(), q: new THREE.Quaternion(), d: new THREE.Vector3(), p: new THREE.Vector3(), s: new THREE.Vector3() }), []);
  useFrame(() => {
    if (!core.current || !halo.current) return;
    let n = 0;
    for (const b of run.beams()) {
      for (const { from, to } of b.segments) {
        if (n >= SEGMENTS) break;
        tmp.d.set(to.x - from.x, to.h - from.h, to.z - from.z);
        const len = tmp.d.length();
        if (len < 0.02) continue;
        tmp.q.setFromUnitVectors(Z, tmp.d.divideScalar(len));
        tmp.p.set((from.x + to.x) / 2, (from.h + to.h) / 2, (from.z + to.z) / 2);
        const throb = 1 + 0.08 * Math.sin(worldNow() / 260 + n);
        core.current.setMatrixAt(n, tmp.m.compose(tmp.p, tmp.q, tmp.s.set(0.07, 0.07, len)));
        halo.current.setMatrixAt(n, tmp.m.compose(tmp.p, tmp.q, tmp.s.set(0.24 * throb, 0.24 * throb, len)));
        n++;
      }
    }
    for (const mesh of [core.current, halo.current]) { mesh.count = n; mesh.instanceMatrix.needsUpdate = true; }
  });
  return (
    <>
      <instancedMesh ref={core} args={[undefined, undefined, SEGMENTS]} frustumCulled={false} renderOrder={5}>
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial color="#FFFBE8" toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={halo} args={[undefined, undefined, SEGMENTS]} frustumCulled={false} renderOrder={5}>
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial color={LIGHT} transparent opacity={0.28} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
      </instancedMesh>
    </>
  );
}

/** A standing mirror: a bronze ring and its glass on a stone foot, ground round an eighth of a turn by a blow. */
function StandingMirror({ run, name }: RunProps & { name: MirrorKey }) {
  const head = useRef<THREE.Group>(null);
  const { at } = MIRRORS[name];
  useFrame((_, delta) => {
    if (!head.current) return;
    // The glass faces its normal, (cos, sin) on (x, z): a turn about y the other way round.
    const to = -(run.record().turns[name] * Math.PI) / 4;
    const cur = head.current.rotation.y;
    const gap = Math.atan2(Math.sin((to - cur) * 2), Math.cos((to - cur) * 2)) / 2; // either face will do
    head.current.rotation.y = cur + gap * Math.min(1, worldDelta(delta) * 9);
    casterMoved(head.current);
  });
  return (
    <group position={[at.x, 0, at.z]}>
      {WEBGPU ? <HallView name="mirrorStand" water={SUNLIT} /> : <>
        <Post r={0.5} r1={0.56} h={0.24} sides={8} look={STONE} position={[0, 0.12, 0]} />
        <Post r={0.17} r1={0.27} h={0.62} look={STONE} position={[0, 0.54, 0]} />
        <Ring r={0.2} thick={0.05} look={GILT} position={[0, 0.82, 0]} rotation={[Math.PI / 2, 0, 0]} />
      </>}
      <group ref={head} position={[0, at.h, 0]}>
        {WEBGPU ? <HallView name="mirrorRing" water={SUNLIT} /> : <Ring r={0.62} thick={0.085} look={BRONZE} rotation={[0, Math.PI / 2, 0]} />}
        <Post r={0.58} h={0.05} sides={48} look={GLASS} rotation={[0, 0, Math.PI / 2]} />
        <Glow position={[0, 0.78, 0]} size={0.15} color={GOLD} intensity={1.6} />
      </group>
      <RigidBody type="fixed" colliders={false}><CylinderCollider args={[1, 0.42]} position={[0, 1, 0]} /></RigidBody>
    </group>
  );
}

const SUN_GLASS: Look = { ...GLASS, glow: '#FFE3A0', glowing: 0.35 };
/** The great mirror over the roof, turning slowly with the day. */
function SunMirror() {
  const glass = useRef<THREE.Group>(null);
  useFrame(() => { if (glass.current) { glass.current.rotation.y = 0.35 * Math.sin(worldNow() / 9000); casterMoved(glass.current); } });
  const { at, radius } = SUN_MIRROR;
  return (
    <group ref={glass} position={[at.x, at.h, at.z]}>
      <Ring r={radius} thick={0.26} look={GILT} />
      <Post r={radius - 0.1} h={0.12} sides={64} look={SUN_GLASS} rotation={[Math.PI / 2, 0, 0]} />
      {[0, 1, 2, 3, 4, 5, 6, 7].map((k) => (
        <group key={k} rotation={[0, 0, (k * Math.PI) / 4]}><Post r={0.04} r1={0.24} h={0.75} sides={4} look={GILT} position={[0, radius + 0.55, 0]} /></group>
      ))}
    </group>
  );
}

/** A stone eye: shut to a line while it sleeps, wide and gold once woken. */
function Eye({ at, yaw, awake }: { at: Readonly<Local>; yaw: number; awake: boolean }) {
  const lid = useRef<THREE.Group>(null);
  useFrame((_, delta) => {
    if (!lid.current) return;
    const to = awake ? 1 : 0.12;
    lid.current.scale.y += (to - lid.current.scale.y) * Math.min(1, worldDelta(delta) * 6);
  });
  return (
    <group position={[at.x, at.h, at.z]} rotation={[0, yaw, 0]}>
      <Post r={0.62} r1={0.7} h={0.16} sides={32} look={STONE} rotation={[Math.PI / 2, 0, 0]} />
      <Ring r={0.6} thick={0.05} look={GILT} position={[0, 0, 0.08]} />
      <group ref={lid} position={[0, 0, 0.1]} scale={[1, 0.12, 1]}>
        <mesh><circleGeometry args={[0.46, 20]} /><meshStandardMaterial color={GOLD} emissive="#FFB347" emissiveIntensity={awake ? 2.2 : 0.8} toneMapped={false} /></mesh>
        <mesh position={[0, 0, 0.02]}><circleGeometry args={[0.17, 14]} /><meshBasicMaterial color="#2A1C12" /></mesh>
      </group>
    </group>
  );
}

/** A door slab that sinks into the floor once it is `open`. */
function Door({ door, open }: { door: Doorway; open: boolean }) {
  const slab = useRef<THREE.Group>(null);
  const { at, width, height, across } = door;
  useFrame((_, delta) => {
    if (!slab.current) return;
    const to = open ? -(height + 0.4) : 0, step = worldDelta(delta) * 2.2;
    slab.current.position.y += Math.max(-step, Math.min(step, to - slab.current.position.y));
    casterMoved(slab.current);
  });
  return (
    <group position={[at.x, at.h, at.z]} rotation={[0, across === 'z' ? Math.PI / 2 : 0, 0]}>
      <group ref={slab}>
        {WEBGPU ? <HallView name="mirrorDoor" water={SUNLIT} /> : <>
          <Block position={[0, height / 2, 0]} size={[width + 0.1, height, 0.5]} look={SLAB} />
          <Block position={[0, height - 0.5, 0]} size={[width + 0.14, 0.16, 0.56]} look={GILT} />
          <Block position={[0, 0.4, 0]} size={[width + 0.14, 0.16, 0.56]} look={GILT} />
        </>}
      </group>
      {!open && <ShutDoor half={[width / 2 + 0.05, height / 2, 0.25]} at={[0, height / 2, 0]} />}
    </group>
  );
}

// A length of sunlight, bright where it starts and gone where it ends: the unit cone down -y, or the unit rod along +z.
const fading = (geometry: THREE.BufferGeometry, axis: number, from: number, to: number) => {
  const p = geometry.attributes.position, c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) c.fill(from + (to - from) * p.array[i * 3 + axis], i * 3, i * 3 + 3);
  return geometry.setAttribute('color', new THREE.BufferAttribute(c, 3));
};
const FALL = fading(new THREE.CylinderGeometry(0.42, 1, 1, 28, 6, true).translate(0, 0.5, 0), 1, 0.12, 1);
const THROW = fading(new THREE.CylinderGeometry(1, 1, 1, 20, 8, true).rotateX(Math.PI / 2).translate(0, 0, 0.5), 2, 1, 0.25);
const sunlight = (opacity: number) => new THREE.MeshBasicMaterial({ color: '#FFE3A0', vertexColors: true, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false, fog: false });
const DAWN_MS = 1500;
/** Where the sun comes down in the court once its keeper is gone: [x, z, how wide, how strong]. */
const FALLS = [[0.5, -19.5, 3.4, 0.5], [-5.2, -15.6, 1.7, 0.34], [5.8, -23.4, 1.9, 0.34], [-4.4, -24, 1.5, 0.3], [6, -15.4, 1.4, 0.3]] as const;

/** The court in sunlight. It comes down through the roof when the keeper's dark breaks, and stays. */
function Dawn({ run }: RunProps) {
  const all = useRef<THREE.Group>(null);
  const skins = useMemo(() => FALLS.map(([, , , strong]) => sunlight(strong)), []);
  useEffect(() => () => skins.forEach((s) => s.dispose()), [skins]);
  useFrame(() => {
    if (!all.current) return;
    const from = run.fx.dawn, t = worldNow();
    all.current.children.forEach((shaft, i) => {
      const k = from < 0 ? 1 : Math.min(1, Math.max(0, (t - from - 250 - i * 170) / DAWN_MS)), wide = FALLS[i][2] * (0.12 + 0.88 * k * k * (3 - 2 * k));
      shaft.visible = k > 0;
      shaft.scale.set(wide, 11, wide);
      skins[i].opacity = (WEBGPU ? 0.4 : 1) * FALLS[i][3] * (1 + 0.1 * Math.sin(t / 900 + i * 2)) * (1 + 1.6 * (1 - k));
    });
  });
  return (
    <>
      <group ref={all}>{FALLS.map(([x, z], i) => <mesh key={i} geometry={FALL} material={skins[i]} position={[x, -0.02, z]} renderOrder={6} />)}</group>
      <PooledLight position={[0.5, 6.5, -19.5]} intensity={16} distance={24} color={GOLD} />
      <PooledLight position={[-5, 4, -16]} intensity={7} distance={15} color={GOLD} />
    </>
  );
}

/** The great mirror's beam over the land, from the moment the treasure is taken. */
function Blaze({ run }: RunProps) {
  const beam = useRef<THREE.Group>(null), flare = useRef<THREE.Mesh>(null);
  const skins = useMemo(() => [sunlight(0.95), sunlight(0.36)], []);
  useEffect(() => () => skins.forEach((s) => s.dispose()), [skins]);
  useFrame(() => {
    const { blaze, over } = run.fx, t = worldNow() - blaze, on = blaze >= 0 && over && t > 0 && t < BLAZE.ms;
    if (!beam.current || !flare.current) return;
    beam.current.visible = flare.current.visible = !!on;
    if (!on) return;
    const { at } = SUN_MIRROR, out = 1 - (1 - Math.min(1, t / 900)) ** 3, fade = Math.min(1, (BLAZE.ms - t) / 1500);
    const dx = over.x - at.x, dh = over.h - at.h, dz = over.z - at.z, far = Math.hypot(dx, dh, dz);
    beam.current.quaternion.setFromUnitVectors(Z, aim.set(dx / far, dh / far, dz / far));
    const wide = fade * (1 + 0.12 * Math.sin(t / 70));
    beam.current.children[0].scale.set(0.8 * wide, 0.8 * wide, far * out);
    beam.current.children[1].scale.set(2.5 * wide, 2.5 * wide, far * out);
    flare.current.scale.setScalar(fade * (2.6 + 0.3 * Math.sin(t / 90)));
    flare.current.scale.z *= 0.35;
  });
  return (
    <group position={[SUN_MIRROR.at.x, SUN_MIRROR.at.h, SUN_MIRROR.at.z]}>
      <group ref={beam} visible={false}>{skins.map((s, i) => <mesh key={i} geometry={THROW} material={s} frustumCulled={false} renderOrder={6} />)}</group>
      <mesh ref={flare} visible={false} material={skins[1]} geometry={FLARE} />
    </group>
  );
}
const aim = new THREE.Vector3();
const FLARE = fading(new THREE.SphereGeometry(1, 24, 16), 1, 1, 1);

const HAND_MIRROR = (
  <>
    <Ring r={0.3} thick={0.05} look={GILT} position={[0, 0.2, 0]} />
    <Post r={0.29} h={0.03} sides={36} look={GLASS} position={[0, 0.2, 0]} rotation={[Math.PI / 2, 0, 0]} />
    <Post r={0.045} r1={0.06} h={0.42} look={BRONZE} position={[0, -0.32, 0]} />
  </>
);
const SUNSTONE = (
  <>
    <mesh><octahedronGeometry args={[0.3, 1]} /><meshStandardMaterial color="#FFC65A" emissive="#FF9A2E" emissiveIntensity={1.7} roughness={0.15} flatShading toneMapped={false} /></mesh>
    <Ring r={0.38} thick={0.035} look={GILT} rotation={[Math.PI / 2, 0, 0]} />
  </>
);
const DARK: Look = { kind: 'rock', color: '#3B2A66', rough: 0.5 };

const IVORY = new THREE.Color('#E6DAC2'), LAPIS = new THREE.Color('#4A83BC'), ROSE = new THREE.Color('#D99A78');
const tone = new THREE.Color();
/** Ivory stone, a rose foot and a course of lapis round every room. */
const dayShade: Shade = (cell) => {
  const { open, course, indoors, side } = cell;
  tone.copy(side && indoors && course === 4 ? LAPIS : side && indoors && course === 0 ? ROSE : IVORY);
  if (!indoors) weathered(tone, cell);
  return tone.multiplyScalar((0.45 + 0.55 * open) * (indoors ? 1.5 : 1)).toArray() as [number, number, number];
};
const DUSK = new THREE.Color('#4B3FA8');
/** The same rooms while the court still keeps its dark. */
const gloamShade: Shade = (cell) => {
  const day = dayShade(cell);
  if (!cell.indoors || Math.abs(cell.x - 0.5) > 12.2 || cell.z > -11.4 || cell.z < -27.6) return day;
  return [day[0] * DUSK.r * 0.75, day[1] * DUSK.g * 0.75, day[2] * DUSK.b * 0.75];
};
const SUN_WALL = { kind: 'ashlar', color: '#FFFFFF', tile: 3 } as const, SUN_FLOOR = { kind: 'tiles', color: '#FFFFFF', rough: 0.32 } as const;

export function MirrorScene({ run }: RunProps) {
  const site = run.site();
  const camera = useThree((s) => s.camera);
  const look = useMemo(() => new THREE.Vector3(), []);
  const raw = useGameStore((s) => s.missions?.mirror);
  const r = useMemo(() => sanitize(raw), [raw]);
  useEffect(() => { if (r.hand && !r.keeper) loadCharacterModel(GLOAM_MODEL_URL); }, [r.hand, r.keeper]);
  useFrame((_, delta) => {
    run.frame(0, null, eyeOf(camera).getWorldDirection(look));
    const to = r.keeper ? 0 : 1;
    COURT_AIR.dusk += Math.max(-1, Math.min(1, to - COURT_AIR.dusk)) * Math.min(1, worldDelta(delta) * 1.6);
  });
  if (!site) return null;
  return (
    <>
      <group position={[site.x, site.floor, site.z]} rotation={[0, siteYaw(site), 0]}>
        {WEBGPU ? <><HallView name="mirror" water={SUNLIT} /><HallView name="mirrorCourt" water={COURT_AIR} /></>
          : <Stonework plan={mirrorPlan()} ground={-1} shade={r.keeper ? dayShade : gloamShade} wall={SUN_WALL} floor={SUN_FLOOR} />}
        <Beams run={run} />
        <SunMirror />
        <group position={[LENS.at.x - 0.05, LENS.at.h, LENS.at.z]} rotation={[0, 0, -Math.PI / 2]}>
          <Post r={0.62} r1={0.8} h={0.22} sides={36} look={BRONZE} />
          <mesh position={[0, 0.12, 0]}><cylinderGeometry args={[0.44, 0.44, 0.06, 18]} /><meshStandardMaterial color={LIGHT} emissive={LIGHT} emissiveIntensity={3} toneMapped={false} /></mesh>
        </group>
        <PooledLight position={[LENS.at.x + 1.2, LENS.at.h + 0.6, LENS.at.z]} intensity={6} distance={16} color={GOLD} />
        {r.court && !r.keeper && <PooledLight position={[SHAFT.at.x, 6, SHAFT.at.z]} intensity={5} distance={14} color={GOLD} />}
        {r.keeper && <Dawn run={run} />}
        <Blaze run={run} />
        <Burst when={() => run.fx.dawn} n={70} ring={1.2} up={10} out={6} size={0.42} secs={2} look={DARK} position={[0.5, 0.6, -20]} />
        {MIRROR_KEYS.map((k) => <StandingMirror key={k} run={run} name={k} />)}
        <Door door={DOORS.first.door} open={r.first} />
        <Door door={DOORS.hand.door} open={r.hand} />
        <Door door={DOORS.court.door} open={r.court} />
        <Door door={PAST} open={r.keeper} />
        <Door door={OUT} open={r.done} />
        {!r.first && <Eye at={{ x: DOORS.first.eye.x, h: DOORS.first.eye.h, z: 2.75 }} yaw={0} awake={false} />}
        {!r.hand && <Eye at={{ ...DOORS.hand.eye, x: 12.05 }} yaw={-Math.PI / 2} awake={false} />}
        <Eye at={DOORS.court.eye} yaw={0} awake={r.court} />
        <Chest at={POWER_CHEST} yaw={-Math.PI / 2} open={r.power} glow={LIGHT} prize={HAND_MIRROR} />
        <Chest at={TREASURE} open={r.done} glow={GOLD} prize={SUNSTONE} />
        <GlowLamp at={[-9.6, 0, -0.6]} lamp={6} color="#8FE6FF" />
        <GlowLamp at={[9.6, 0, -8.2]} color="#8FE6FF" />
        <GlowLamp at={[5.4, 0, 4]} color="#8FE6FF" />
        <GlowLamp at={[14.6, 0, -5.4]} lamp={4} color="#8FE6FF" />
        <GlowLamp at={[-10.2, 0, -13]} color="#B79CFF" />
        <GlowLamp at={[10.8, 0, -26]} lamp={3} color="#B79CFF" />
        <GlowLamp at={[-4.2, 0, -30.8]} lamp={5} color="#8FE6FF" />
      </group>
    </>
  );
}
