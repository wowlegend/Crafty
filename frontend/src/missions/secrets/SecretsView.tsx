// SecretsView.tsx: the stone owl awake (secrets.ts): its eyes, the gold that falls from them, the mouse it watches and the
// chest that comes up. Nothing of it is drawn by day until its secret is out, and nothing at all with no owl about.
import { useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { CuboidCollider, RigidBody } from '@react-three/rapier';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { useGameStore } from '../../store/useGameStore';
import { worldDelta, worldNow } from '../../game/worldClock.ts';
import { surfaceBlockAt } from '../../world/climate.ts';
import { PooledLight } from '../../render/lightPool.jsx';
import { Burst } from '../Burst.tsx';
import { Block, GILT, type Look } from '../pieces.tsx';
import { Chest } from '../props.tsx';
import { EYES, HOME, OPEN, PERCH, RISE_MS } from './owl.ts';
import type { Owl, Secrets } from './secrets.ts';

const GOLD = '#FFC24A';
const EARTH: Look = { kind: 'rock', color: '#8A6A48', tile: 0.8 };

const painted = (g: THREE.BufferGeometry, bright: (x: number, y: number) => number) => {
  const p = g.getAttribute('position'), c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) c.fill(bright(p.getX(i), p.getY(i)), i * 3, i * 3 + 3);
  return g.setAttribute('color', new THREE.BufferAttribute(c, 3));
};
const pair = (g: THREE.BufferGeometry) => mergeGeometries([g.clone().translate(-EYES.apart, 0, 0), g.translate(EYES.apart, 0, 0)])!;
const soft = (r: number) => (1 - Math.min(1, r)) ** 2;

/** The light on the ground: rings of points that lie on the land, wherever the eyes turn. */
const POOL = { r: 2.1, rings: 5, round: 26 } as const;
function pool() {
  const { r, rings, round } = POOL, pos: number[] = [0, 0, 0], col: number[] = [1, 1, 1], index: number[] = [];
  for (let j = 1; j <= rings; j++) for (let i = 0; i < round; i++) {
    const a = (i / round) * Math.PI * 2, k = j / rings, b = j === rings ? 0 : 0.55 * (1 - k) + (j === rings - 1 ? 0.75 : 0.12);
    pos.push(Math.cos(a) * r * k, 0, Math.sin(a) * r * k); col.push(b, b, b);
    const at = 1 + (j - 1) * round + i, next = 1 + (j - 1) * round + ((i + 1) % round);
    if (j === 1) index.push(0, next, at); else index.push(at - round, next, at, at - round, next - round, next);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(index);
  return g;
}

/** A mouse of gold about 80 cm long, its nose along +z. */
function mouse() {
  const ball = (r: number, sx: number, sy: number, sz: number, x: number, y: number, z: number) => new THREE.SphereGeometry(r, 18, 12).scale(sx, sy, sz).translate(x, y, z);
  const tail = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0, 0.12, -0.3], [0.05, 0.06, -0.52], [-0.08, 0.07, -0.74], [0.03, 0.16, -0.95]].map(([x, y, z]) => new THREE.Vector3(x, y, z))), 14, 0.022, 6);
  const parts = [
    ball(0.2, 0.95, 0.95, 1.5, 0, 0.21, -0.06), ball(0.14, 0.9, 0.92, 1.25, 0, 0.29, 0.29), ball(0.028, 1, 1, 1, 0, 0.27, 0.47),
    ...[-1, 1].flatMap((s) => [ball(0.105, 1, 1, 0.28, s * 0.12, 0.43, 0.22), ball(0.055, 0.8, 0.7, 1.5, s * 0.1, 0.1, 0.17), ball(0.06, 0.8, 0.6, 1.7, s * 0.13, 0.03, -0.16)]),
    tail,
  ];
  return mergeGeometries(parts)!;
}

const lit = (opacity: number) => new THREE.MeshBasicMaterial({ color: GOLD, vertexColors: true, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false, fog: false });

let kept: ReturnType<typeof make> | null = null;
function make() {
  return {
    eyes: pair(new THREE.CircleGeometry(0.27, 28)), pupils: pair(new THREE.CircleGeometry(0.115, 20)), halos: pair(painted(new THREE.RingGeometry(0, 1.1, 28, 8), (x, y) => soft(Math.hypot(x, y) / 1.1))),
    // From the eyes down: half a metre wide there and as wide as its pool at the ground, brightest where it begins.
    beam: painted(new THREE.PlaneGeometry(2, 1, 16, 14).translate(0, 0.5, 0), (x, y) => (1 - Math.abs(x)) ** 1.6 * (0.95 - 0.5 * y) * Math.min(1, y * 14) * (1 - y ** 6)),
    mouse: mouse(),
    amber: new THREE.MeshBasicMaterial({ color: '#FFB52E', toneMapped: false }), dark: new THREE.MeshBasicMaterial({ color: '#2A1606' }),
    fur: new THREE.MeshStandardMaterial({ color: '#FFB43A', emissive: '#FF9A20', emissiveIntensity: 0.16, metalness: 0.75, roughness: 0.34 }),
  };
}
function shaped(g: THREE.BufferGeometry) {
  const p = g.getAttribute('position'), wide = (y: number) => 0.24 + (POOL.r * 0.86 - 0.24) * y;
  for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) * wide(p.getY(i)));
  return g;
}

/** The drawn ground at a place, dug or built. */
const groundAt = (x: number, z: number) => {
  const land = surfaceBlockAt(x, z).groundY + 0.5, top = useGameStore.getState().getMobGroundLevel?.(x, z);
  return top != null && Number.isFinite(top) && Math.abs(top - land) < 2.5 ? top : land;
};
const eye = new THREE.Vector3(), from = new THREE.Vector3(), along = new THREE.Vector3(), side = new THREE.Vector3(), out = new THREE.Vector3(), frame = new THREE.Matrix4();

function OwlSecret({ owl, secrets }: { owl: Owl; secrets: Secrets }) {
  const n = useGameStore((s) => { void s.missions; return secrets.found(owl.key); }), camera = useThree((s) => s.camera);
  const k = useMemo(() => { if (!kept) { kept = make(); shaped(kept.beam); } return kept; }, []);
  const own = useMemo(() => ({ pool: pool(), beam: lit(0), glow: lit(0), spot: lit(0) }), []);
  const eyes = useRef<THREE.Group>(null), pupils = useRef<THREE.Mesh>(null), beam = useRef<THREE.Mesh>(null), spot = useRef<THREE.Mesh>(null), small = useRef<THREE.Group>(null), lamp = useRef<THREE.Group>(null), chest = useRef<THREE.Group>(null);
  const m = useRef({ open: 0, x: Infinity, z: Infinity, y: 0, laidX: Infinity, laidZ: Infinity, turn: 0 });
  const [lamps, setLamps] = useState(false), [up, setUp] = useState(false);
  useFrame((_, delta) => {
    const a = m.current, dt = worldDelta(delta), now = worldNow(), night = secrets.awake(), at = secrets.mouse(owl), gone = secrets.since(owl.key);
    a.open += (Number(night) - a.open) * Math.min(1, dt * 1.6);
    if (!night && a.open < 0.01) a.open = 0;
    if (!eyes.current || !beam.current || !spot.current || !small.current || !lamp.current || !pupils.current) return;
    // The eyes open like a lid going up, and close for a moment now and then.
    const blink = Math.abs(((now / 5300 + owl.x) % 1) - 0.5) < 0.012 ? 0.1 : 1;
    eyes.current.visible = a.open > 0;
    eyes.current.scale.y = Math.max(0.02, a.open * blink);
    own.glow.opacity = 0.55 * a.open * blink;
    if (lamps !== (night && n < OPEN)) setLamps(night && n < OPEN);
    if (up !== (n > HOME || (n === HOME && gone > RISE_MS * 0.8))) setUp(!up);

    // What it looks at, a moment behind it. One it has not seen before it finds at once.
    if (a.x === Infinity) { a.x = at.x; a.z = at.z; }
    const swift = Math.min(1, dt * 7);
    a.x += (at.x - a.x) * swift; a.z += (at.z - a.z) * swift;
    const looking = n <= HOME ? a.open : 0;
    beam.current.visible = spot.current.visible = looking > 0.02;
    if (beam.current.visible) {
      const p = own.pool.getAttribute('position') as THREE.BufferAttribute;
      if (Math.hypot(a.x - a.laidX, a.z - a.laidZ) > 0.04) {
        for (let i = 0; i < p.count; i++) p.setY(i, groundAt(a.x + p.getX(i), a.z + p.getZ(i)) + 0.1);
        p.needsUpdate = true;
        a.laidX = a.x; a.laidZ = a.z; a.y = p.getY(0);
      }
      spot.current.position.set(a.x, 0, a.z);
      lamp.current.position.set(a.x, a.y + 1.5, a.z);
      const c = Math.cos(owl.yaw), s = Math.sin(owl.yaw), breath = 0.92 + 0.08 * Math.sin(now / 700);
      from.set(owl.x + EYES.z * s, owl.y + EYES.up, owl.z + EYES.z * c);
      along.set(a.x, a.y, a.z).sub(from);
      const long = along.length();
      camera.getWorldPosition(eye);
      along.divideScalar(long); side.crossVectors(along, out.copy(eye).sub(from)).normalize(); out.crossVectors(side, along);
      beam.current.matrix.copy(frame.makeBasis(side, along, out)).scale(out.set(1, long, 1)).setPosition(from);
      beam.current.matrixWorldNeedsUpdate = true;
      own.beam.opacity = 0.9 * looking * breath;
      own.spot.opacity = 0.7 * looking * breath;
      // The dark of its eyes turns with the look.
      const lx = (a.x - owl.x) * c - (a.z - owl.z) * s;
      pupils.current.position.set(Math.max(-0.12, Math.min(0.12, lx * 0.012)), -0.05, 0.012);
    }

    // The mouse: it runs in leaps, sits up when it stops, and goes to ground at the end. Once the secret is out it lives on the owl's head.
    const g = small.current, running = at.k < 1;
    if (n >= OPEN) {
      const c = Math.cos(owl.yaw), s = Math.sin(owl.yaw);
      g.visible = true;
      g.position.set(owl.x + PERCH.z * s, owl.y + PERCH.up, owl.z + PERCH.z * c);
      g.rotation.set(-0.5 + 0.04 * Math.sin(now / 900), owl.yaw, 0);
      return;
    }
    g.visible = a.open > 0.3 && (n < HOME || running);
    if (!g.visible) return;
    if (running) {
      const dx = at.x - g.position.x, dz = at.z - g.position.z;
      if (Math.hypot(dx, dz) > 0.01) a.turn = Math.atan2(dx, dz);
      const leap = Math.abs(Math.sin(gone / 95));
      g.position.set(at.x, groundAt(at.x, at.z) + 0.1 + 0.42 * leap, at.z);
      g.rotation.set(0.3 - 0.6 * leap, a.turn, 0);
    } else {
      // Sitting up, it looks about in little turns.
      const about = Math.floor(now / 1100 + owl.z), turn = a.turn + Math.sin(about * 12.9) * 0.9;
      g.position.set(at.x, groundAt(at.x, at.z) + 0.22, at.z);
      g.rotation.set(-0.85 + 0.05 * Math.sin(now / 90), g.rotation.y + (turn - g.rotation.y) * Math.min(1, dt * 12), 0);
    }
  });
  useFrame(() => {
    if (chest.current) chest.current.position.y = -1.5 * (1 - Math.min(1, secrets.since(owl.key) / RISE_MS)) ** 3;
  });
  const floor = useMemo(() => groundAt(owl.burrow.x, owl.burrow.z) - 0.04, [owl]);
  return (
    <>
      <group position={[owl.x, owl.y, owl.z]} rotation={[0, owl.yaw, 0]}>
        <group ref={eyes} position={[0, EYES.up, EYES.z]} visible={false}>
          <mesh geometry={k.eyes} material={k.amber} dispose={null} />
          <mesh ref={pupils} geometry={k.pupils} material={k.dark} position={[0, 0, 0.012]} dispose={null} />
          <mesh geometry={k.halos} material={own.glow} position={[0, 0, 0.1]} dispose={null} renderOrder={5} />
        </group>
      </group>
      <mesh ref={beam} geometry={k.beam} material={own.beam} matrixAutoUpdate={false} frustumCulled={false} visible={false} dispose={null} renderOrder={5} />
      <mesh ref={spot} geometry={own.pool} material={own.spot} frustumCulled={false} visible={false} renderOrder={4} />
      <group ref={small} scale={1.35} visible={false} name="gold-mouse"><mesh geometry={k.mouse} material={k.fur} dispose={null} /></group>
      <group ref={lamp}>{lamps && <PooledLight position={[0, 0, 0]} intensity={14} distance={9} color={GOLD} />}</group>
      {n >= HOME && (
        <group position={[owl.burrow.x, floor, owl.burrow.z]} rotation={[0, owl.yaw, 0]}>
          <group ref={chest}><Chest at={{ x: 0, h: 0, z: 0 }} open={n >= OPEN} glow={GOLD} prize={<Block size={[0.34, 0.48, 0.1]} look={GILT} />} /></group>
          {up && <RigidBody type="fixed" colliders={false}><CuboidCollider args={[0.68, 0.45, 0.5]} position={[0, 0.45, 0]} /></RigidBody>}
          <Burst when={() => (n === HOME ? worldNow() - secrets.since(owl.key) : -1)} n={26} ring={0.9} up={5} out={1.4} size={0.16} secs={1.5} look={EARTH} />
        </group>
      )}
    </>
  );
}

export function SecretsScene({ secrets }: { secrets: Secrets }) {
  const [owls, setOwls] = useState(secrets.near);
  useFrame(() => { if (secrets.near() !== owls) setOwls(secrets.near()); });
  return <>{owls.map((o) => <OwlSecret key={`${o.key} ${o.x}`} owl={o} secrets={secrets} />)}</>;
}
