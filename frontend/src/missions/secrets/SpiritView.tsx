// SpiritView.tsx: the forest spirit coming into leaf (spirit.ts): the stiller the player by it, the more of its antlers are
// green, and once somebody has kept it company they stay so, with its eyes open.
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useGameStore } from '../../store/useGameStore';
import { worldDelta, worldNow } from '../../game/worldClock.ts';
import { PooledLight } from '../../render/lightPool.jsx';
import { light, patch, roll, smooth } from './glows.ts';
import { OPEN } from './kind.ts';
import { FACE } from './spirit.ts';
import type { Statue } from './statues.ts';
import type { Secrets } from './secrets.ts';

/** The points along its right antler, root to tips (scripts/art/shapes/forest-spirit.npz as `spirit` sets it down). */
const ANTLER: readonly (readonly [number, number, number])[] = [[1.04, 10.4, -8.64], [1.35, 10.98, -8.62], [1.61, 9.98, -9.37], [1.95, 10.25, -9.2], [2.44, 10.85, -9.52], [2.55, 11.24, -10.6]];
const LEAVES = 180, MOTES = 36, SEEN_M = 150;
const m = new THREE.Matrix4(), q = new THREE.Quaternion(), _turn = new THREE.Quaternion(), at = new THREE.Vector3(), size = new THREE.Vector3();

let kept: ReturnType<typeof make> | null = null;
function make() {
  // A leaf bent along its spine, so each catches the light twice.
  const leaf = new THREE.BufferGeometry();
  leaf.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, -0.5, 0.45, 0.12, 0, 0.5, 0, 0.5, 0.45, 0.12, 0, 1.25, 0.1], 3));
  leaf.setIndex([0, 2, 1, 0, 3, 2, 1, 2, 4, 2, 3, 4]);
  leaf.computeVertexNormals();
  return { leaf, halo: patch(2), eye: new THREE.SphereGeometry(1, 14, 10), green: new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.7, side: THREE.DoubleSide, emissive: '#3C5A12', emissiveIntensity: 0.5 }) };
}
const GREENS = ['#7FB23A', '#9CC94A', '#5E9A34', '#C4D65A'].map((c) => new THREE.Color(c));

export function SpiritSecret({ at: spirit, secrets }: { at: Statue; secrets: Secrets }) {
  const open = useGameStore((s) => { void s.missions; return secrets.found(spirit.key) >= OPEN; });
  const k = useMemo(() => (kept ??= make()), []);
  const own = useMemo(() => ({ look: light(), mote: light('#FFD27A'), eye: new THREE.MeshBasicMaterial({ color: '#FFC24A', transparent: true, opacity: 0, toneMapped: false }) }), []);
  const root = useRef<THREE.Group>(null), leaves = useRef<THREE.InstancedMesh>(null), motes = useRef<THREE.InstancedMesh>(null), eyes = useRef<THREE.Group>(null);
  const v = useRef({ grown: open ? 1 : 0, drawn: -1, eyes: open ? 1 : 0, lift: 0 }).current;
  // Each leaf's place on the antlers, and which way it hangs.
  const hung = useMemo(() => Array.from({ length: LEAVES }, (_, i) => {
    const a = roll(i, 1) * (ANTLER.length - 1), j = Math.floor(a), f = a - j, p = ANTLER[j], n = ANTLER[j + 1], side = i % 2 ? 1 : -1;
    return {
      x: side * (p[0] + (n[0] - p[0]) * f + (roll(i, 2) - 0.5) * 0.42), y: p[1] + (n[1] - p[1]) * f + (roll(i, 3) - 0.3) * 0.42, z: p[2] + (n[2] - p[2]) * f + (roll(i, 4) - 0.5) * 0.5,
      turn: new THREE.Euler((roll(i, 5) - 0.5) * 2.4, roll(i, 6) * 6.3, (roll(i, 7) - 0.5) * 2.4), when: roll(i, 8) * 0.72, big: 0.42 + 0.4 * roll(i, 10),
    };
  }), []);
  useFrame(({ camera }, delta) => {
    const foliage = leaves.current, dust = motes.current;
    if (!root.current || !foliage || !dust || !eyes.current) return;
    const seen = Math.hypot(camera.position.x - spirit.x, camera.position.z - spirit.z) < SEEN_M;
    root.current.visible = seen;
    if (!seen) return;
    const now = worldNow(), dt = worldDelta(delta), calm = open ? 1 : secrets.spirit.calm(spirit.key) * 0.92;
    // It comes slowly and is gone in a breath.
    v.grown += (calm - v.grown) * Math.min(1, dt * (calm > v.grown ? 2.5 : 4));
    if (Math.abs(calm - v.grown) < 0.002) v.grown = calm;
    foliage.visible = v.grown > 0.01;
    if (foliage.visible && v.grown !== v.drawn) {
      v.drawn = v.grown;
      hung.forEach((l, i) => {
        const s = smooth((v.grown - l.when) / 0.22) * l.big;
        foliage.setMatrixAt(i, m.compose(at.set(l.x, l.y, l.z), q.setFromEuler(l.turn), size.setScalar(Math.max(1e-4, s))));
      });
      foliage.instanceMatrix.needsUpdate = true;
      if (!foliage.instanceColor) { hung.forEach((_, i) => foliage.setColorAt(i, GREENS[i % GREENS.length])); foliage.instanceColor!.needsUpdate = true; }
    }
    const won = open ? Math.max(0, 1 - secrets.since(spirit.key) / 9000) : 0, lift = Math.max(won, open ? 0.12 : v.grown);
    v.lift += (lift - v.lift) * Math.min(1, dt * 3);
    dust.visible = v.lift > 0.02;
    if (dust.visible) {
      for (let i = 0; i < MOTES; i++) {
        const life = 5200 + 2600 * roll(i, 1), t = (now / life + roll(i, 2)) % 1, a = roll(i, 3) * 6.3 + t * 2.4, r = 1.6 + 3.6 * roll(i, 4);
        at.set(Math.sin(a) * r, 0.6 + t * 11, -6.4 + Math.cos(a) * r * 0.8);
        dust.setMatrixAt(i, m.compose(at, q.copy(camera.quaternion).premultiply(_turn.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, -spirit.yaw)), size.setScalar(0.16 * Math.sin(Math.PI * t) * (0.5 + roll(i, 5)))));
      }
      dust.instanceMatrix.needsUpdate = true;
      own.mote.opacity = v.lift;
    }
    v.eyes += (Number(open) - v.eyes) * Math.min(1, dt * 1.2);
    eyes.current.visible = v.eyes > 0.02;
    // Awake, it blinks: once in a very long while.
    const shut = open && now % 23000 < 220 ? 0.08 : 1;
    eyes.current.scale.y = shut;
    own.eye.opacity = v.eyes;
    own.look.opacity = 0.42 * v.eyes;
  });
  return (
    <group ref={root} position={[spirit.x, spirit.y, spirit.z]} rotation={[0, spirit.yaw, 0]}>
      <instancedMesh ref={leaves} args={[k.leaf, k.green, LEAVES]} visible={false} frustumCulled={false} castShadow dispose={null} />
      <instancedMesh ref={motes} args={[k.halo, own.mote, MOTES]} visible={false} frustumCulled={false} renderOrder={5} dispose={null} />
      <group ref={eyes} position={[0, FACE.up, FACE.z]} visible={false}>
        {[-FACE.x, FACE.x].map((x) => (
          <group key={x} position={[x, 0, 0]}>
            <mesh geometry={k.eye} material={own.eye} scale={[0.13, 0.085, 0.06]} dispose={null} />
            <mesh geometry={k.halo} material={own.look} scale={0.55} position={[0, 0, 0.1]} dispose={null} renderOrder={5} />
          </group>
        ))}
      </group>
      {open && <PooledLight position={[0, FACE.up + 1, FACE.z + 1.5]} intensity={6} distance={11} color="#FFD27A" />}
    </group>
  );
}
