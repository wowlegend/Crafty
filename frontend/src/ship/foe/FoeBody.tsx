// FoeBody.tsx: a ship that fights, drawn (foeShip.ts sails her): her body, the mist about a ghost's, and where her shots will fall.
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { worldDelta, worldNow } from '../../game/worldClock.ts';
import { PooledLight } from '../../render/lightPool.tsx';
import { useGameStore } from '../../store/useGameStore.tsx';
import { SEA_LEVEL } from '../../world/oceanProfile.ts';
import { seaFaceAt } from '../../world/seaFace.ts';
import { ShipBody } from '../ShipBody.tsx';
import { FLIGHT_S, SHIP_HIT_M } from './helm.ts';
import type { FoeShip } from './foeShip.ts';

const ease = (t: number) => { const k = t < 0 ? 0 : t > 1 ? 1 : t; return k * k * (3 - 2 * k); };

/** `sails`, asked each frame: the suit she wears (sailClothPicture.ts DYES). `paint`: her timbers'. */
export function FoeBody({ foe, ghost = false, sails, paint }: { foe: FoeShip; ghost?: boolean; sails?: () => number; paint?: string }) {
  const root = useRef<THREE.Group>(null), light = useRef<THREE.PointLight>(null), puffs = useRef<THREE.Group>(null);
  const soft = useMemo(softDot, []);
  useEffect(() => () => soft.dispose(), [soft]);
  const look = useMemo(() => ({ set: 1, fill: 0.8, side: 0.4, wheel: 0, rudder: 0, gunYaw: 0, gunPitch: 0.2, recoil: 0, night: 0, ghost: 1, sink: 0, sails: 0 }), []);
  useFrame((_, delta) => {
    const g = root.current;
    if (!g) return;
    const shown = g.visible = foe.shown(), reel = shown ? foe.reel() : 0;
    if (light.current) light.current.intensity = 60 * reel * reel;
    if (!shown) return;
    const h = foe.hull, s = foe.sink(), t = worldNow() / 1000;
    const down = ease((s - 0.12) / 0.88);
    g.position.set(h.x, h.y - down * 21 + 0.25 * Math.sin(t * 0.8), h.z);
    g.rotation.set(h.pitch + down * 0.75, h.yaw + down * 0.7, h.roll + Math.sin(t * 34) * 0.05 * reel + down * 0.5, 'YXZ');
    look.side = h.spin > 0 ? 0.42 : -0.42;
    look.fill = 0.65 + 0.3 * Math.sin(t * 0.6);
    look.rudder = h.rudder * 0.55;
    look.night += ((useGameStore.getState().isDay === false ? 1 : 0) - look.night) * (1 - Math.exp(-0.8 * worldDelta(delta)));
    look.sails = sails?.() ?? 0;
    look.sink = s;
    if (!ghost) return;
    // A blow knocks her half out of this world, and she flickers back.
    look.ghost = 1 - 0.6 * reel * (0.5 + 0.5 * Math.sin(t * 12));
    // Mist at her waterline, falling astern.
    puffs.current?.children.forEach((q, i) => {
      const u = (t * 0.11 + i / PUFFS) % 1, a = i * 2.4, wide = 2.6 + 1.4 * u;
      q.position.set(Math.cos(a) * wide, 0.5 + 0.9 * u, -8 + 19 * ((i * 0.618 + t * 0.05) % 1));
      q.scale.setScalar(4.5 + 4 * u);
      (q as THREE.Sprite).material.opacity = 0.34 * Math.sin(Math.PI * u) * (1 - down);
    });
  });
  return (
    <group ref={root} visible={false}>
      <ShipBody ghost={ghost} paint={paint} look={look} />
      {ghost && <group ref={puffs}>{Array.from({ length: PUFFS }, (_, i) => <sprite key={i}><spriteMaterial map={soft} color="#BFFBEA" transparent opacity={0} depthWrite={false} /></sprite>)}</group>}
      <PooledLight ref={light} position={[0, 5, 0]} intensity={0} distance={34} decay={1.3} color={ghost ? '#6CFFCB' : '#FFB46A'} />
    </group>
  );
}

const PUFFS = 12;
/** A round of light, gone at its edge. */
function softDot() {
  const n = 32, data = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) { const d = Math.hypot((i % n) - 15.5, Math.floor(i / n) - 15.5) / 15.5; data.set([255, 255, 255, 255 * ease(1 - d)], i * 4); }
  const t = new THREE.DataTexture(data, n, n);
  t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

const MOST = 8, AROUND = 44;
/** Where her shots will fall: a ring as wide as the hurt, and a second that closes on it. Each lies on the waves. */
export function FoeShots({ foe, color = '#D8FFEF', glow = '#6CFFCB' }: { foe: FoeShip; color?: string; glow?: string }) {
  const mesh = useRef<THREE.Mesh>(null), balls = useRef<THREE.InstancedMesh>(null);
  const g = useMemo(() => {
    const quads = MOST * 2 * AROUND, geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(quads * 2 * 3), 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(quads * 2 * 4), 4));
    const index: number[] = [];
    for (let r = 0; r < MOST * 2; r++) for (let i = 0; i < AROUND; i++) { const a = (r * AROUND + i) * 2, b = (r * AROUND + ((i + 1) % AROUND)) * 2; index.push(a, b, a + 1, b, b + 1, a + 1); }
    geometry.setIndex(index);
    return geometry;
  }, []);
  const m = useMemo(() => new THREE.Matrix4(), []);
  useEffect(() => () => g.dispose(), [g]);
  useFrame(() => {
    const it = mesh.current, b = balls.current;
    if (!it || !b) return;
    const rings = foe.rings(), v = foe.volley();
    it.visible = b.visible = rings.length > 0;
    if (!it.visible) return;
    const P = g.attributes.position as THREE.BufferAttribute, C = g.attributes.color as THREE.BufferAttribute;
    let n = 0;
    const ring = (x: number, z: number, r: number, wide: number, red: number, a: number) => {
      for (let i = 0; i < AROUND; i++) {
        const c = Math.cos((i / AROUND) * Math.PI * 2), s = Math.sin((i / AROUND) * Math.PI * 2);
        for (const rr of [r - wide, r]) { const px = x + c * rr, pz = z + s * rr; P.setXYZ(n, px, seaFaceAt(px, pz) + 0.35, pz); C.setXYZW(n, 1, red, red * 0.55, a); n++; }
      }
    };
    for (const r of rings.slice(0, MOST)) {
      const k = 1 - r.left;
      ring(r.x, r.z, SHIP_HIT_M, 0.7, 0.22, 0.45 + 0.55 * k);
      ring(r.x, r.z, SHIP_HIT_M * (0.25 + 2.1 * r.left), 0.5 + 0.4 * k, 0.6, 0.35 + 0.65 * k);
    }
    g.setDrawRange(0, Math.min(rings.length, MOST) * 2 * AROUND * 6);
    P.needsUpdate = C.needsUpdate = true;
    // The shots themselves, up and over.
    b.count = 0;
    if (v) rings.forEach((r, i) => {
      const t = Math.min(1, foe.flown() / FLIGHT_S);
      m.makeScale(0.5, 0.5, 0.5).setPosition(v.from.x + (r.x - v.from.x) * t, SEA_LEVEL + 3 * (1 - t) + 26 * 4 * t * (1 - t) * 0.6, v.from.z + (r.z - v.from.z) * t);
      b.setMatrixAt(i, m);
      b.count = i + 1;
    });
    b.instanceMatrix.needsUpdate = true;
  });
  return (
    <>
      <mesh ref={mesh} geometry={g} frustumCulled={false} renderOrder={12} visible={false}>
        <meshBasicMaterial vertexColors transparent depthWrite={false} side={THREE.DoubleSide} toneMapped={false} fog={false} />
      </mesh>
      <instancedMesh ref={balls} args={[undefined, undefined, MOST]} frustumCulled={false} visible={false}>
        <sphereGeometry args={[1, 14, 10]} />
        <meshStandardMaterial color={color} emissive={glow} emissiveIntensity={3} toneMapped={false} />
      </instancedMesh>
    </>
  );
}
