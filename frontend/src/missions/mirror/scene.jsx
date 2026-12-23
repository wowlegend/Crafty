// scene.jsx — what stands in the Mirror Shrine beside its stone: the lens, the standing mirrors, the sleeping doors and
// their eyes, the light itself, the chests and the dark the Gloam wears. All of it is drawn from the run
// (missions/mirror/run.js) and the plan's numbers.
import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { RigidBody, CuboidCollider, CylinderCollider } from '@react-three/rapier';
import { useGameStore } from '../../store/useGameStore';
import { worldDelta, worldNow } from '../../game/worldClock.js';
import { PooledLight } from '../../render/lightPool.jsx';
import { casterMoved } from '../../render/shadowSchedule.js';
import { BRONZE, Block, GILT, GLASS, Glow, Post, Ring } from '../pieces.tsx';
import { Chest, GlowLamp } from '../props.jsx';
import { siteYaw } from '../sites.js';
import { Stonework } from '../Stonework.tsx';
import { mirrorPlan, DOORS, LENS, MIRRORS, MIRROR_KEYS, OUT, PAST, POWER_CHEST, SHAFT, SUN_MIRROR, TREASURE } from './plan.js';
import { sanitize } from './rules.js';

const STONE = { kind: 'marble', color: '#F4ECDC' }, SLAB = { kind: 'marble', color: '#4FA6C4' };
const LIGHT = '#FFF0B8', GOLD = '#FFD98A';
const SEGMENTS = 28;
const Z = new THREE.Vector3(0, 0, 1);

/** The light, a bright core in a soft halo for each straight run of it. A fixed pool of runs, moved every frame. */
function Beams({ run }) {
  const core = useRef(null), halo = useRef(null);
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
function StandingMirror({ run, name }) {
  const head = useRef(null);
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
      <Post r={0.5} r1={0.56} h={0.24} sides={8} look={STONE} position={[0, 0.12, 0]} />
      <Post r={0.17} r1={0.27} h={0.62} look={STONE} position={[0, 0.54, 0]} />
      <Ring r={0.2} thick={0.05} look={GILT} position={[0, 0.82, 0]} rotation={[Math.PI / 2, 0, 0]} />
      <group ref={head} position={[0, at.h, 0]}>
        <Ring r={0.62} thick={0.085} look={BRONZE} rotation={[0, Math.PI / 2, 0]} />
        <Post r={0.58} h={0.05} sides={48} look={GLASS} rotation={[0, 0, Math.PI / 2]} />
        <Glow position={[0, 0.78, 0]} size={0.15} color={GOLD} intensity={1.6} />
      </group>
      <RigidBody type="fixed" colliders={false}><CylinderCollider args={[1, 0.42]} position={[0, 1, 0]} /></RigidBody>
    </group>
  );
}

const SUN_GLASS = { ...GLASS, glow: '#FFE3A0', glowing: 0.35 };
/** The great mirror over the roof, turning slowly with the day. */
function SunMirror() {
  const glass = useRef(null);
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
function Eye({ at, yaw, awake }) {
  const lid = useRef(null);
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
function Door({ door, open }) {
  const slab = useRef(null);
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
        <Block position={[0, height / 2, 0]} size={[width + 0.1, height, 0.5]} look={SLAB} />
        <Block position={[0, height - 0.5, 0]} size={[width + 0.14, 0.16, 0.56]} look={GILT} />
        <Block position={[0, 0.4, 0]} size={[width + 0.14, 0.16, 0.56]} look={GILT} />
      </group>
      {!open && <RigidBody type="fixed" colliders={false}><CuboidCollider args={[width / 2 + 0.05, height / 2, 0.25]} position={[0, height / 2, 0]} /></RigidBody>}
    </group>
  );
}

const SHROUD = [[0, 1.3, 0, 1.15], [0.6, 0.9, 0.5, 0.8], [-0.6, 0.95, 0.4, 0.8], [0.1, 0.8, -0.8, 0.9], [0, 2.0, -0.2, 0.75], [0.7, 1.6, -0.4, 0.6], [-0.7, 1.7, -0.3, 0.6]];

/** The dark the Gloam wears, torn away while the light holds it. */
function Shroud({ run }) {
  const group = useRef(null);
  useFrame(() => {
    if (!group.current) return;
    const e = run.keeper();
    group.current.visible = !!e?.crusted;
    if (!e?.crusted) return;
    const t = worldNow() / 1000;
    group.current.position.copy(e.position);
    group.current.position.y -= 0.5;
    group.current.children.forEach((m, i) => {
      const s = SHROUD[i][3] * (1 + 0.12 * Math.sin(t * 3 + i * 1.7));
      m.scale.setScalar(s);
      m.rotation.set(t * 0.6 + i, t * 0.8 + i * 2, 0);
    });
  });
  return (
    <group ref={group} visible={false}>
      {SHROUD.map(([x, y, z], i) => (
        <mesh key={i} position={[x, y, z]}>
          <icosahedronGeometry args={[1, 1]} />
          <meshStandardMaterial color="#0E0A1C" emissive="#2C1658" emissiveIntensity={0.3} transparent opacity={0.72} depthWrite={false} roughness={1} />
        </mesh>
      ))}
    </group>
  );
}

const IVORY = new THREE.Color('#FFE0A8'), LAPIS = new THREE.Color('#3E8FE8'), ROSE = new THREE.Color('#F5A878');
const tone = new THREE.Color();
/** Ivory stone, a rose foot and a course of lapis round every room. */
const dayShade = ({ open, course, indoors, side }) => {
  tone.copy(side && indoors && course === 4 ? LAPIS : side && indoors && course === 0 ? ROSE : IVORY);
  return tone.multiplyScalar((0.45 + 0.55 * open) * (indoors ? 1.5 : 1)).toArray();
};
const SUN_WALL = { kind: 'ashlar', color: '#FFFFFF' }, SUN_FLOOR = { kind: 'tiles', color: '#FFFFFF', rough: 0.32 };

export function MirrorScene({ run }) {
  const site = run.site();
  const camera = useThree((s) => s.camera);
  const look = useMemo(() => new THREE.Vector3(), []);
  const raw = useGameStore((s) => s.missions?.mirror);
  const r = useMemo(() => sanitize(raw), [raw]);
  useFrame(() => run.frame(0, null, camera.getWorldDirection(look)));
  return (
    <>
      <group position={[site.x, site.floor, site.z]} rotation={[0, siteYaw(site), 0]}>
        <Stonework plan={mirrorPlan()} ground={-1} shade={dayShade} wall={SUN_WALL} floor={SUN_FLOOR} />
        <Beams run={run} />
        <SunMirror />
        <group position={[LENS.at.x - 0.05, LENS.at.h, LENS.at.z]} rotation={[0, 0, -Math.PI / 2]}>
          <Post r={0.62} r1={0.8} h={0.22} sides={36} look={BRONZE} />
          <mesh position={[0, 0.12, 0]}><cylinderGeometry args={[0.44, 0.44, 0.06, 18]} /><meshStandardMaterial color={LIGHT} emissive={LIGHT} emissiveIntensity={3} toneMapped={false} /></mesh>
        </group>
        <PooledLight position={[LENS.at.x + 1.2, LENS.at.h + 0.6, LENS.at.z]} intensity={6} distance={16} color={GOLD} />
        {r.court && <PooledLight position={[SHAFT.at.x, 6, SHAFT.at.z]} intensity={5} distance={14} color={GOLD} />}
        {MIRROR_KEYS.map((k) => <StandingMirror key={k} run={run} name={k} />)}
        <Door door={DOORS.first.door} open={r.first} />
        <Door door={DOORS.hand.door} open={r.hand} />
        <Door door={DOORS.court.door} open={r.court} />
        <Door door={PAST} open={r.keeper} />
        <Door door={OUT} open={r.done} />
        {!r.first && <Eye at={{ x: DOORS.first.eye.x, h: DOORS.first.eye.h, z: 2.75 }} yaw={0} awake={false} />}
        {!r.hand && <Eye at={{ ...DOORS.hand.eye, x: 12.05 }} yaw={-Math.PI / 2} awake={false} />}
        <Eye at={DOORS.court.eye} yaw={0} awake={r.court} />
        <Chest at={POWER_CHEST} yaw={-Math.PI / 2} open={r.power} glow={LIGHT} />
        <Chest at={TREASURE} open={r.done} glow={GOLD} />
        <GlowLamp at={[-9.6, 0, -0.6]} lamp={6} color="#8FE6FF" />
        <GlowLamp at={[9.6, 0, -8.2]} color="#8FE6FF" />
        <GlowLamp at={[5.4, 0, 4]} color="#8FE6FF" />
        <GlowLamp at={[14.6, 0, -5.4]} lamp={4} color="#8FE6FF" />
        <GlowLamp at={[-10.2, 0, -13]} color="#B79CFF" />
        <GlowLamp at={[10.8, 0, -26]} lamp={3} color="#B79CFF" />
        <GlowLamp at={[-4.2, 0, -30.8]} lamp={5} color="#8FE6FF" />
      </group>
      <Shroud run={run} />
    </>
  );
}
