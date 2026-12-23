// KingView.tsx: the fallen king awake (king.ts): the light in his eyes while he speaks, the answers hanging over his table,
// and the stone they become in his crown.
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useGameStore } from '../../store/useGameStore';
import { worldDelta, worldNow } from '../../game/worldClock.ts';
import { PooledLight } from '../../render/lightPool.jsx';
import { ANSWERS, FLY, HANG, SETTING } from './king.ts';
import { OPEN } from './kind.ts';
import type { Statue } from './statues.ts';
import type { Secrets } from './secrets.ts';

const GOLD = '#FFC24A';
const ORB = { fire: '#FF7A32', frost: '#9FE6FF', storm: '#C7AEFF', void: '#8C6BFF' } as const;
/** The head as scripts/art/build-landmark.py sets it down: where, how it leans, how big. */
const HEAD = { at: [0.4, -2, -8.4], turn: new THREE.Euler(0, (9 * Math.PI) / 180, (7 * Math.PI) / 180, 'YXZ'), size: 5.6 } as const;
const SPEAKS_MS = 3200;

const smooth = (k: number) => { const x = Math.min(1, Math.max(0, k)); return x * x * (3 - 2 * x); };
const add = (color: string) => new THREE.MeshBasicMaterial({ color, vertexColors: true, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false, fog: false });
let kept: ReturnType<typeof make> | null = null;
function make() {
  const halo = new THREE.RingGeometry(0, 1, 28, 8), p = halo.getAttribute('position'), c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) c.fill((1 - Math.min(1, Math.hypot(p.getX(i), p.getY(i)))) ** 2, i * 3, i * 3 + 3);
  halo.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return {
    halo, eye: new THREE.SphereGeometry(1, 20, 12), orb: new THREE.IcosahedronGeometry(0.2, 3), gem: new THREE.OctahedronGeometry(1, 0).scale(0.8, 1, 0.42),
    orbs: ANSWERS.map((el) => new THREE.MeshBasicMaterial({ color: ORB[el], toneMapped: false })),
    stone: new THREE.MeshStandardMaterial({ color: '#FFB030', emissive: '#FF7A10', emissiveIntensity: 0.75, metalness: 0.3, roughness: 0.12, flatShading: true }),
  };
}

export function KingSecret({ at: king, secrets }: { at: Statue; secrets: Secrets }) {
  const n = useGameStore((s) => { void s.missions; return secrets.found(king.key); }), open = n >= OPEN;
  const k = useMemo(() => (kept ??= make()), []);
  const own = useMemo(() => ({ eyes: new THREE.MeshBasicMaterial({ color: GOLD, transparent: true, opacity: 0, toneMapped: false }), look: add(GOLD), shine: add(GOLD), auras: ANSWERS.map((el) => add(ORB[el])) }), []);
  const eyes = useRef<THREE.Group>(null), orbs = useRef<THREE.Group>(null), gem = useRef<THREE.Group>(null), lit = useRef(0);
  useFrame(({ camera }, delta) => {
    if (!eyes.current || !orbs.current || !gem.current) return;
    const now = worldNow(), since = secrets.since(king.key), near = Math.hypot(camera.position.x - king.x, camera.position.z - king.z) < 60;
    const speaks = near && (secrets.king.quiet() < SPEAKS_MS || (open && since < 6000));
    lit.current += (Number(speaks) - lit.current) * Math.min(1, worldDelta(delta) * (speaks ? 5 : 1.4));
    eyes.current.visible = lit.current > 0.02;
    own.eyes.opacity = lit.current * (0.86 + 0.14 * Math.sin(now / 90));
    own.look.opacity = 0.5 * lit.current;

    // The answers so far go round over his table. At the last they rise together into his crown.
    const fly = open ? smooth((since - FLY.from) / (FLY.to - FLY.from)) : 0, count = open ? (fly < 1 ? ANSWERS.length : 0) : n;
    orbs.current.children.forEach((o, i) => {
      o.visible = i < count;
      if (!o.visible) return;
      const a = now / 900 + (i / ANSWERS.length) * Math.PI * 2 + fly * 9, r = 0.85 * (1 - fly), born = i === count - 1 && !open ? smooth(since / 700) : 1;
      o.position.set(HANG.x + (SETTING.x - HANG.x) * fly + Math.cos(a) * r, HANG.up + (SETTING.up - HANG.up) * fly + 0.12 * Math.sin(now / 500 + i * 2) + 2.2 * Math.sin(Math.PI * fly), HANG.z + (SETTING.z - HANG.z) * fly + Math.sin(a) * r);
      o.scale.setScalar(Math.max(0.01, born));
      o.quaternion.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, Math.atan2(camera.position.x - king.x, camera.position.z - king.z) - king.yaw);
      own.auras[i].opacity = 0.75;
    });
    gem.current.visible = open && fly >= 1;
    if (gem.current.visible) {
      const flash = Math.max(0, 1 - (since - FLY.to) / 900);
      own.shine.opacity = 0.3 + 0.08 * Math.sin(now / 800) + 0.7 * flash;
      gem.current.children[1].scale.setScalar(0.16 + 0.5 * flash);
    }
  });
  return (
    <group position={[king.x, king.y, king.z]} rotation={[0, king.yaw, 0]}>
      <group position={HEAD.at as unknown as THREE.Vector3} rotation={HEAD.turn} scale={HEAD.size}>
        <group ref={eyes} visible={false}>
          {[-0.14, 0.17].map((x) => (
            <group key={x} position={[x, 1.385, 0.49]}>
              <mesh geometry={k.eye} material={own.eyes} scale={[0.062, 0.017, 0.02]} dispose={null} />
              <mesh geometry={k.halo} material={own.look} scale={[0.2, 0.14, 1]} position={[0, 0, 0.07]} dispose={null} renderOrder={5} />
            </group>
          ))}
        </group>
        <group ref={gem} position={[0.005, 1.985, 0.575]} visible={false}>
          <mesh geometry={k.gem} material={k.stone} scale={0.085} dispose={null} />
          <mesh geometry={k.halo} material={own.shine} position={[0, 0, 0.05]} dispose={null} renderOrder={5} />
        </group>
      </group>
      <group ref={orbs}>
        {ANSWERS.map((el, i) => (
          <group key={el} visible={false}>
            <mesh geometry={k.orb} material={k.orbs[i]} dispose={null} />
            <mesh geometry={k.halo} material={own.auras[i]} scale={0.75} dispose={null} renderOrder={5} />
          </group>
        ))}
      </group>
      {n > 0 && !open && <PooledLight position={[HANG.x, HANG.up, HANG.z]} intensity={7} distance={8} color={ORB[ANSWERS[n - 1]]} />}
      {open && <PooledLight position={[SETTING.x, SETTING.up, SETTING.z + 1.4]} intensity={6} distance={9} color={GOLD} />}
    </group>
  );
}
