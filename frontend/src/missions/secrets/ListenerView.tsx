// ListenerView.tsx: the frozen bay that lies nearest (world/frozenBays.ts): its floor of clear ice, the old white wyrm that swims under it, and what happens when it is called
// (listener.ts, listenerWay.ts). Its head and its hide are the Tidewyrm's (fishing/serpent.ts), bleached.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { CuboidCollider, RigidBody, TrimeshCollider } from '@react-three/rapier';
import * as THREE from 'three';
import { BIG, BONES, skinGeometry, STEP, wrapSkin } from '../../fishing/serpent.ts';
import { loadWyrm } from '../../fishing/SerpentView.tsx';
import { worldDelta, worldNow } from '../../game/worldClock.ts';
import { clearIce, iceShape, type Ice } from '../../render/clearIce.ts';
import { cloneSkinned } from '../../render/cloneSkinned.ts';
import { PooledLight } from '../../render/lightPool.jsx';
import { paleHide, type Shines } from '../../render/paleHide.ts';
import { useGameStore } from '../../store/useGameStore.tsx';
import { edgeAt, HOLE_R, ICE_FACE, ICE_THICK, type FrozenBay } from '../../world/frozenBays.ts';
import { SEA_LEVEL } from '../../world/oceanProfile.ts';
import { roll } from '../glows.ts';
import { alongTrail, aside, over, swim } from './listenerWay.ts';
import type { Listener } from './listener.ts';

const SOLID_M = 130, WYRM_M = 110, SHARDS = 44;
const UP = new THREE.Vector3(0, 1, 0), _o = new THREE.Object3D(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _e = new THREE.Euler();

/** A piece of a broken floor: flat, with corners. */
function broken() {
  const g = new THREE.CylinderGeometry(1, 0.86, 0.62, 5, 1).toNonIndexed(), p = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), a = Math.round(Math.atan2(z, x) * 5), far = Math.hypot(x, z) > 0.1 ? 0.72 + 0.5 * roll(a + 40, 8) : 1; p.setXYZ(i, x * far, p.getY(i) * (0.9 + 0.25 * roll(a + 40, 9)), z * far); }
  g.computeVertexNormals();
  return g;
}

export function FrozenBays({ listener }: { listener: Listener }) {
  const [near, setNear] = useState<FrozenBay | null>(null), [close, setClose] = useState(false), [open, setOpen] = useState(false);
  useFrame(({ camera }) => {
    const b = listener.near(), by = !!b && Math.hypot(b.x - camera.position.x, b.z - camera.position.z) < SOLID_M;
    if (b !== near) setNear(b);
    if (by !== close) setClose(by);
    if (listener.broken() !== open) setOpen(listener.broken());
  });
  return near && <Bay key={near.key} bay={near} solid={close} open={open} listener={listener} />;
}

/** The floor one stands on: a ring about the hole, once there is one. */
function Floor({ bay, open }: { bay: FrozenBay; open: boolean }) {
  const { points, index } = useMemo(() => {
    const p: number[] = [], index: number[] = [], N = 48;
    for (let i = 0; i < N; i++) { const a = (i / N) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), r = edgeAt(bay, a); for (const [k, y] of [[HOLE_R + 0.4, 0], [r, 0], [r, -ICE_THICK], [HOLE_R + 0.4, -ICE_THICK]] as const) p.push(c * k, y, s * k); }
    for (let i = 0; i < N; i++) for (let k = 0; k < 4; k++) { const a = i * 4 + k, b = i * 4 + ((k + 1) % 4), c = ((i + 1) % N) * 4 + k, d = ((i + 1) % N) * 4 + ((k + 1) % 4); index.push(a, c, b, b, c, d); }
    return { points: new Float32Array(p), index: new Uint32Array(index) };
  }, [bay]);
  return (
    <RigidBody type="fixed" colliders={false}>
      <TrimeshCollider args={[points, index]} />
      {!open && <CuboidCollider args={[HOLE_R + 0.6, ICE_THICK / 2, HOLE_R + 0.6]} position={[0, -ICE_THICK / 2, 0]} />}
    </RigidBody>
  );
}

export function Bay({ bay, solid, open, listener }: { bay: FrozenBay; solid: boolean; open: boolean; listener: Listener }) {
  const tier = useGameStore((s) => s.qualityTier), ice = useMemo<Ice>(() => ({ under: new THREE.Vector4(0, 0, 5, 0), cracks: new THREE.Vector4(0, 0, 0, 0), hole: 0 }), []);
  const shape = useMemo(() => iceShape(bay), [bay]), look = useMemo(() => clearIce(bay, ice, tier), [bay, ice, tier]), shards = useRef<THREE.InstancedMesh>(null);
  const shard = useMemo(() => ({ g: broken(), m: new THREE.MeshStandardMaterial({ color: '#BFE6F6', roughness: 0.12, metalness: 0, emissive: '#1B6E94', emissiveIntensity: 0.35, flatShading: true }) }), []);
  useEffect(() => () => shape.dispose(), [shape]);
  useEffect(() => () => look.dispose(), [look]);
  useEffect(() => () => { shard.g.dispose(); shard.m.dispose(); }, [shard]);
  useFrame((_, frameDelta) => {
    const dt = worldDelta(frameDelta), it = listener.state(), t = worldNow() / 1000;
    if (!it) return;
    ice.hole = it.hole >= 0 ? 1 : 0;
    ice.under.set(it.swims.head.x, it.swims.head.z, Math.max(0.5, ICE_FACE - it.swims.head.y), it.light * 1.1);
    const run = it.knocks ? 3 + it.knocks * 4.5 : 0;
    ice.cracks.x = it.at.x - bay.x; ice.cracks.y = it.at.z - bay.z;
    ice.cracks.z += (run - ice.cracks.z) * (1 - Math.exp(-dt * 7));
    ice.cracks.w = it.light * (0.5 + 0.5 * Math.sin(t * 5) ** 2);
    const m = shards.current;
    if (!m) return;
    m.visible = it.hole >= 0;
    if (!m.visible) return;
    for (let i = 0; i < SHARDS; i++) {
      const a = roll(i, 1) * 6.283, r0 = HOLE_R * 0.9 * Math.sqrt(roll(i, 2)), v = 2.2 + 6 * roll(i, 3), up = 6 + 9 * roll(i, 4), size = 0.22 + 0.75 * roll(i, 5) ** 2, u = it.hole, y = up * u - 5.4 * u * u, lands = (up + Math.sqrt(up * up + 21.6 * 1)) / 10.8, k = Math.min(u, lands), r = r0 + v * k * 0.6;
      const swims = r < HOLE_R - 0.3, rest = swims ? SEA_LEVEL - ICE_FACE + 0.05 + 0.06 * Math.sin(t * 1.4 + i) : size * 0.32;
      _e.set(u < lands ? u * (3 + 5 * roll(i, 6)) : lands * (3 + 5 * roll(i, 6)), a, u < lands ? u * 4 * roll(i, 7) : lands * 4 * roll(i, 7));
      m.setMatrixAt(i, _m.compose(_a.set(Math.cos(a) * r, u < lands ? Math.max(rest, y) : rest, Math.sin(a) * r), _q.setFromEuler(_e), _s.set(size, size * 0.55, size * 0.8)));
    }
    m.instanceMatrix.needsUpdate = true;
  });
  return (
    <group name="frozen-bay" position={[bay.x, ICE_FACE, bay.z]}>
      <mesh geometry={shape} material={look} renderOrder={3} />
      <instancedMesh ref={shards} args={[shard.g, shard.m, SHARDS]} frustumCulled={false} castShadow receiveShadow visible={false} />
      <PooledLight position={[0, 2.2, 0]} color="#4fd0ff" intensity={open ? 40 : 0} distance={26} decay={1.5} />
      {solid && <Floor bay={bay} open={open} />}
      <group position={[-bay.x, -ICE_FACE, -bay.z]}><Wyrm bay={bay} listener={listener} /></group>
    </group>
  );
}

type Body = Awaited<ReturnType<typeof loadWyrm>>;
function Wyrm({ bay, listener }: { bay: FrozenBay; listener: Listener }) {
  const [of, setOf] = useState<Body | null>(null);
  useEffect(() => {
    let on = true;
    loadWyrm().then((m) => { if (on) setOf(m); }, (e: unknown) => { console.warn('Nobody swims under the ice:', e); });
    return () => { on = false; };
  }, []);
  return of && <Swimming of={of} bay={bay} listener={listener} />;
}

function Swimming({ of, bay, listener }: { of: Body; bay: FrozenBay; listener: Listener }) {
  const all = useRef<THREE.Group>(null), head = useRef<THREE.Group>(null), shines = useMemo<Shines>(() => ({ light: 0.4, at: 0 }), []);
  const spine = useMemo(() => Array.from({ length: BONES }, () => new THREE.Vector3()), []), hide = useMemo(() => skinGeometry(), []);
  const { root, jaw, bones, looks } = useMemo(() => {
    const root = cloneSkinned(of.head), looks: THREE.Material[] = [], bones: THREE.Skeleton[] = [];
    root.traverse((o) => { if (!o.isMesh) return; const m = o as THREE.SkinnedMesh; looks.push(m.material = paleHide(m.material as unknown as THREE.MeshStandardMaterial, shines, false)); m.frustumCulled = false; m.castShadow = true; if (m.skeleton) bones.push(m.skeleton); });
    return { root, jaw: root.getObjectByName('jaw'), bones, looks };
  }, [of, shines]);
  const skin = useMemo(() => paleHide(of.hide, shines, true), [of, shines]);
  useEffect(() => () => { hide.dispose(); skin.dispose(); for (const m of looks) m.dispose(); for (const b of bones) b.dispose(); }, [hide, skin, looks, bones]);
  useFrame(({ camera }, frameDelta) => {
    const dt = Math.min(0.1, worldDelta(frameDelta)), it = listener.state(), time = worldNow() / 1000, far = Math.hypot(camera.position.x - bay.x, camera.position.z - bay.z);
    if (!it || !all.current || !head.current) return;
    all.current.visible = far < WYRM_M;
    if (far > WYRM_M || !dt) return;
    swim(it.swims, bay, it.does, it.by, it.t, dt);
    alongTrail(spine, it.swims, STEP);
    // It swims in waves that run down it, and stands still where it stands.
    const calm = it.does === 'stands' ? 0.12 : 1;
    for (let i = 1; i < BONES; i++) { _a.copy(spine[i - 1]!).sub(spine[Math.min(BONES - 1, i + 1)]!).setY(0); if (_a.lengthSq() < 1e-4) continue; _a.normalize(); const w = Math.sin(time * 2.1 - i * 0.34) * 0.5 * BIG * Math.min(1, i / 14) * calm * Math.min(1, Math.max(0, (SEA_LEVEL - 1.5 - spine[i]!.y) / 2)); spine[i]!.x += -_a.z * w; spine[i]!.z += _a.x * w; }
    const dx = it.by ? bay.x - it.by.x : 1, dz = it.by ? bay.z - it.by.z : 0, l = Math.hypot(dx, dz) || 1;
    wrapSkin(hide, spine, dx / l, dz / l, time, true);
    shines.light += (it.light - shines.light) * (1 - Math.exp(-dt * 2.4)); shines.at = time;
    _a.copy(spine[0]!).sub(spine[2]!).normalize();
    const looksAt = it.does === 'stands' ? Math.min(1, Math.max(0, (it.t - 1) / 1.2)) : 0;
    if (looksAt) { _b.copy(camera.position).sub(spine[0]!).normalize(); _b.y -= 0.12; _a.lerp(_b, looksAt * 0.92).normalize().applyAxisAngle(UP, aside(it.t)); }
    head.current.position.copy(spine[0]!);
    _o.position.copy(spine[0]!); _o.lookAt(_b.copy(spine[0]!).add(_a));
    head.current.quaternion.slerp(_o.quaternion, 1 - Math.exp(-dt * 7));
    if (jaw) jaw.rotation.x = 0.08 + (it.does === 'stands' ? 0.2 * Math.max(0, Math.sin(Math.min(Math.PI, Math.max(0, (it.t - 4.2) / 2.4) * Math.PI))) : 0) + (over(it.swims) > 0 && it.t < 1.4 ? 0.4 : 0);
  }, -1);
  return (
    <group ref={all} name="pale-wyrm">
      <mesh geometry={hide} material={skin} frustumCulled={false} castShadow receiveShadow />
      <group ref={head} scale={BIG * 1.15}><primitive object={root} /></group>
    </group>
  );
}
