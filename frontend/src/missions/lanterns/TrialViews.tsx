// TrialViews.tsx: the storm bells and the stone king as they are drawn (bells.ts, volley.ts say what they do).
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { realDelta, worldDelta, worldNow } from '../../game/worldClock.ts';
import { PooledLight } from '../../render/lightPool.tsx';
import { useHeldModel } from '../../render/playerRender.tsx';
import { carve, kingFace, gearUrl, uncarve } from '../../night/lords/carved.ts';
import { Bell, Block, BRONZE, IRON, OAK, Rock, type Look } from '../pieces.tsx';
import { kit, light, pulse } from './glow.ts';
import { me } from '../../net/players.ts';
import { BELLS } from './bells.ts';
import type { RoadRun } from './run.ts';
import type { StoneKing, StormBell } from './trials.ts';

const RUNG: Look = { ...BRONZE, color: '#FFC765', glow: '#FFB03A', glowing: 0.9 }, ROCK: Look = { kind: 'rock', color: '#9A93A0' };
const KING_M = 8, TAIL = 16;
const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color(), _hot = new THREE.Color('#FFF1C4'), _flash = new THREE.Color('#CFE4FF');
/** How far a bell that rang `ms` ago has swung, radians. */
const swung = (ms: number) => (ms < 0 || ms > 6000 ? 0 : 0.5 * Math.sin(ms / 190) * Math.exp(-ms / 1500));
const HANGS_M = 2.75;

/** The old bronze of one that no hand has rung. */
const GREEN: Look = { ...BRONZE, color: '#4E7568' };
/** One bell in its frame of oak. Green and cold while it waits for the storm, with a ring round it as wide as the lightning may come down; gold and alight once it has rung, and no ring. */
function StormBellView({ run, i, rung }: { run: RoadRun; i: number; rung: boolean }) {
  const root = useRef<THREE.Group>(null), swing = useRef<THREE.Group>(null), shine = useRef<THREE.Mesh>(null), near = useRef<THREE.Mesh>(null), glow = useMemo(() => light(kit().halo, { color: rung ? '#FFB84A' : '#8FD8FF' }), [rung]), edge = useMemo(() => light(kit().ring, { color: '#9FE0FF' }), []);
  useEffect(() => () => glow.dispose(), [glow]);
  useEffect(() => () => edge.dispose(), [edge]);
  useFrame(({ camera }) => {
    const at = run.bells()[i], b: StormBell | undefined = run.trial()?.bells?.()[i], g = root.current;
    if (!at || !g) return;
    const ms = worldNow() - (b?.at ?? -Infinity);
    g.position.set(at.x, at.y, at.z);
    if (swing.current) swing.current.rotation.x = swung(ms);
    glow.opacity = rung ? 0.35 + 0.65 * Math.max(0, 1 - ms / 1600) : 0.16 + 0.2 * pulse(worldNow(), 1500, i);
    shine.current?.quaternion.copy(camera.quaternion);
    // The lens hangs behind a hero who stands under it: it is not drawn across the whole picture.
    if (swing.current) swing.current.visible = Math.hypot(camera.position.x - at.x, camera.position.z - at.z) > 1.5;
    if (near.current) { const p = me(), d = Math.hypot(p.x - at.x, p.z - at.z); near.current.visible = !rung; edge.opacity = d < BELLS.near ? 1 : 0.35 + 0.25 * pulse(worldNow(), 1100, i); }
  });
  return (
    <group ref={root} rotation={[0, 0, 0]}>
      <mesh ref={near} material={edge} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.12, 0]} scale={BELLS.near * 2.12} renderOrder={4}><planeGeometry args={[1, 1]} /></mesh>
      {[-1.15, 1.15].map((x) => <group key={x}><Block position={[x, 1.5, 0]} size={[0.24, 3.1, 0.26]} look={OAK} /><Rock seed={i} position={[x, 0.1, 0]} scale={0.42} look={ROCK} /></group>)}
      <Block position={[0, 3, 0]} size={[2.9, 0.26, 0.3]} look={OAK} /><Block position={[0, HANGS_M + 0.05, 0]} size={[0.3, 0.3, 0.16]} look={IRON} />
      <mesh position={[0, 3.5, 0]} castShadow material={kit().brass}><coneGeometry args={[0.09, 0.9, 8]} /></mesh>
      <group ref={swing} position={[0, HANGS_M, 0]}><group position={[0, -1.75, 0]}><Bell height={1.65} radius={0.86} look={rung ? RUNG : GREEN} /><Rock position={[0, 0.02, 0]} scale={0.17} look={IRON} /></group></group>
      <mesh ref={shine} material={glow} position={[0, 1.9, 0]} scale={5.4} renderOrder={5}><planeGeometry args={[1, 1]} /></mesh>
    </group>
  );
}
/** The cloud the lightning comes out of: dark puffs that turn slowly over the island and light up from within, now here, now there. */
const PUFFS = 16, RIM = 10, CLOUD_M = 15.5, WIDE_M = 25;
function StormCloud({ run }: { run: RoadRun }) {
  const root = useRef<THREE.InstancedMesh>(null), dark = useMemo(() => light(kit().cloud, { blending: THREE.NormalBlending, toneMapped: true, opacity: 0.94, side: THREE.DoubleSide }), []), since = useRef(worldNow());
  useEffect(() => () => dark.dispose(), [dark]);
  useFrame(({ camera }) => {
    const m = root.current, all = run.bells(), now = worldNow();
    if (!m || !all.length) return;
    let x = 0, y = 0, z = 0; for (const b of all) { x += b.x / all.length; y += b.y / all.length; z += b.z / all.length; }
    const grown = Math.min(1, (now - since.current) / 2200), gone = run.record().run?.phase === 'trial' ? 1 : 0.001;
    for (let i = 0; i < PUFFS; i++) {
      const a = (i < RIM ? (i / RIM) * Math.PI * 2 + 0.3 * Math.sin(i * 5) : i * 2.4) + now / 26000, d = i < RIM ? WIDE_M : WIDE_M * 0.62 * Math.sqrt((i - RIM + 0.5) / (PUFFS - RIM)), flick = Math.max(0, Math.sin(now / 610 + i * 1.7)) ** 24 + Math.max(0, Math.sin(now / 431 + i * 2.9)) ** 40;
      m.setMatrixAt(i, _m.compose(_p.set(x + Math.sin(a) * d, y + CLOUD_M + 1.6 * Math.sin(i * 1.9) + 6 * (1 - grown), z + Math.cos(a) * d), camera.quaternion, _s.set(i % 2 ? 1 : -1, 0.6, 1).multiplyScalar((24 + 7 * Math.sin(i * 3.1)) * grown * gone)));
      m.setColorAt(i, _c.set(i % 3 ? '#5B6583' : '#75809F').lerp(_flash, 0.75 * Math.min(1, flick)));
    }
    m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true;
  });
  return <instancedMesh ref={root} args={[undefined, dark, PUFFS]} frustumCulled={false} renderOrder={3}><planeGeometry args={[1, 1]} /></instancedMesh>;
}
export function StormBells({ run }: { run: RoadRun }) {
  const [told, setTold] = useState('');
  useFrame(() => { const now = run.bells().map((_, i) => (run.trial()?.bells?.()[i]?.rung ?? run.record().run?.phase !== 'trial' ? 1 : 0)).join(''); if (now !== told) setTold(now); });
  return <>{!!told && <StormCloud run={run} />}{[...told].map((r, i) => <StormBellView key={i} run={run} i={i} rung={r === '1'} />)}</>;
}

/** His star: a white heart, its light, and a tail of what it leaves behind. Under whoever it flies at a ring closes, and is as small as they are when it is time to strike. */
function Star({ king }: { king: () => StoneKing | null }) {
  const heart = useRef<THREE.Mesh>(null), halo = useRef<THREE.Mesh>(null), tail = useRef<THREE.InstancedMesh>(null), ring = useRef<THREE.Mesh>(null), lamp = useRef<THREE.Group>(null), was = useRef<THREE.Vector3[]>([]), beat = useRef(0);
  const [core, shine, trail, rim] = useMemo(() => [new THREE.MeshBasicMaterial({ color: '#FFF6DC', toneMapped: false, fog: false }), light(kit().halo), light(kit().halo), light(kit().ring)] as const, []);
  useEffect(() => () => { for (const m of [core, shine, trail, rim]) m.dispose(); }, [core, shine, trail, rim]);
  useFrame(({ camera }, dt) => {
    const k = king(), s = k?.star, now = worldNow(), all = [heart, halo, tail, lamp];
    for (const o of all) if (o.current) o.current.visible = !!s;
    if (ring.current) ring.current.visible = !!s && !s.goes && s.grows === undefined;
    if (!s || !k || !heart.current || !halo.current || !tail.current || !lamp.current || !ring.current) { was.current = []; return; }
    const size = (s.grows ?? 1) * (0.42 + 0.05 * s.heat);
    _c.set('#FF8A2A').lerp(_hot, Math.min(1, s.heat / 6)); shine.color.copy(_c); trail.color.copy(_c); rim.color.copy(_c);
    heart.current.position.set(s.x, s.y, s.z); heart.current.scale.setScalar(size);
    halo.current.position.copy(heart.current.position); halo.current.quaternion.copy(camera.quaternion); halo.current.scale.setScalar(size * (8 + pulse(now, 170)));
    // It flies at the hero's back, where the lens is: near that it is a star and no white wall.
    const near = Math.min(1, Math.max(0, (camera.position.distanceTo(heart.current.position) - 1) / 5)); shine.opacity = 0.12 + 0.88 * near; trail.opacity = near * near;
    lamp.current.position.copy(heart.current.position);
    beat.current += realDelta(dt);
    if (beat.current > 0.016) { beat.current = 0; was.current.unshift(heart.current.position.clone()); was.current.length = Math.min(TAIL, was.current.length); }
    for (let i = 0; i < TAIL; i++) { const p = was.current[i], f = 1 - i / TAIL; tail.current.setMatrixAt(i, _m.compose(p ?? heart.current.position, camera.quaternion, _s.setScalar(p && s.grows === undefined ? size * 5 * f * f : 0.0001))); }
    tail.current.instanceMatrix.needsUpdate = true;
    const d = Math.hypot(k.looks.x - s.x, k.looks.z - s.z);
    ring.current.position.set(k.looks.x, k.looks.floor + 0.1, k.looks.z); ring.current.scale.setScalar(2 + Math.min(16, d) * 0.62); rim.opacity = Math.max(0.15, 1 - d / 18);
  });
  return (
    <>
      <mesh ref={heart} material={core} visible={false}><icosahedronGeometry args={[1, 2]} /></mesh>
      <mesh ref={halo} material={shine} visible={false} renderOrder={6}><planeGeometry args={[1, 1]} /></mesh>
      <instancedMesh ref={tail} args={[undefined, trail, TAIL]} frustumCulled={false} visible={false} renderOrder={5}><planeGeometry args={[1, 1]} /></instancedMesh>
      <mesh ref={ring} material={rim} rotation={[-Math.PI / 2, 0, 0]} visible={false} renderOrder={4}><planeGeometry args={[1, 1]} /></mesh>
      <group ref={lamp} visible={false}><PooledLight intensity={40} distance={16} color="#FFA040" /></group>
    </>
  );
}
function Face({ king }: { king: () => StoneKing | null }) {
  const gltf = useHeldModel(gearUrl)?.gltf, root = useRef<THREE.Group>(null), turn = useRef(0), carved = useMemo(() => (gltf ? carve(gltf) : null), [gltf]), face = useMemo(() => (carved ? kingFace(carved, KING_M) : null), [carved]);
  useEffect(() => () => { if (carved) uncarve(carved); }, [carved]);
  useFrame((_, dt) => {
    const k = king(), g = root.current;
    if (g) g.visible = !!k;
    if (!k || !g || !face) return;
    const to = Math.atan2(k.looks.x - k.x, k.looks.z - k.z);
    turn.current += Math.atan2(Math.sin(to - turn.current), Math.cos(to - turn.current)) * (1 - Math.exp(-realDelta(dt) * 3));
    g.position.set(k.x, k.y, k.z); g.rotation.y = turn.current;
    face.step({ broken: k.broken, breath: k.breath, hurt: k.hurt, now: worldNow(), dt: worldDelta(dt), floor: k.floor - k.y });
  });
  return <group ref={root}>{face && <primitive object={face.root} />}<PooledLight position={[0, -0.6, 4.4]} intensity={34} distance={22} color="#FF8A3A" /></group>;
}
export function King({ run }: { run: RoadRun }) {
  const [on, setOn] = useState(false), king = () => run.trial()?.king?.() ?? null;
  useFrame(() => { const now = !!run.trial()?.king; if (now !== on) setOn(now); });
  return on ? <><Face king={king} /><Star king={king} /></> : null;
}
