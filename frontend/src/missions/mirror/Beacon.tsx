// Beacon.tsx: a small sun of gold standing in the sky over the Mirror Shrine, held up on the light its great mirror throws.
// The mountain hides its own top from anyone at its foot, so this stands high enough to clear the shoulder: what a player
// climbs towards, by day and by night. It is drawn from all over the land and never touched, so it is three draws.
import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { worldNow } from '../../game/worldClock.ts';
import { skyFrameRef } from '../../render/mood.ts';
import { siteYaw } from '../sites.ts';
import type { MirrorRun } from './run.ts';
import { BEACON, SUN_MIRROR } from './plan.ts';

/** Its own light goes no further than this: past it the far land has its own marks. */
const SEEN_M = 900;
const SPOKES = 16;

const paint = (g: THREE.BufferGeometry, strength: (x: number, y: number, z: number) => number) => {
  const p = g.getAttribute('position'), c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) c.fill(strength(p.getX(i), p.getY(i), p.getZ(i)), i * 3, i * 3 + 3);
  return g.setAttribute('color', new THREE.BufferAttribute(c, 3));
};
const ease = (k: number) => k * k * (3 - 2 * k);
const near = (v: number, from: number, to: number) => ease(Math.min(1, Math.max(0, (v - from) / (to - from))));

/** The sun itself, one metre across its rim: a ring open to the sky round a bright boss, and a crown of slim rays, long and short by turns. */
function sun() {
  const parts: THREE.BufferGeometry[] = [new THREE.TorusGeometry(1, 0.11, 10, 64), new THREE.SphereGeometry(0.5, 32, 16).scale(1, 1, 0.45)];
  for (let k = 0; k < SPOKES; k++) {
    const long = k % 2 ? 0.34 : 0.8;
    parts.push(new THREE.ConeGeometry(0.1, long, 4).scale(1, 1, 0.6).translate(0, 1.14 + long / 2, 0).rotateZ((k / SPOKES) * Math.PI * 2));
  }
  return mergeGeometries(parts)!;
}
/** The light it stands on: a strip two metres wide that turns to whoever looks, a bright core let go to nothing at its edges. */
const shaft = () => paint(new THREE.PlaneGeometry(2, 1, 24, 12).translate(0, 0.5, 0), (x, y) => (0.35 * (1 - Math.abs(x)) ** 2 + 0.9 * Math.exp(-x * x * 28)) * near(y, 0, 0.04) * (1 - 0.6 * y));
const halo = () => paint(new THREE.RingGeometry(0, 1, 40, 10), (x, y) => (1 - Math.min(1, Math.hypot(x, y))) ** 2.4);

const lit = (opacity: number) => new THREE.MeshBasicMaterial({ color: '#FFC04A', vertexColors: true, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false, fog: false });

let kept: ReturnType<typeof make> | null = null;
function make() {
  return {
    sun: sun(), shaft: shaft(), halo: halo(),
    gold: new THREE.MeshStandardMaterial({ color: '#FFB43A', emissive: '#FF9220', metalness: 0.9, roughness: 0.28, toneMapped: false, fog: false }),
    beam: lit(1), glow: lit(1),
  };
}

export function MirrorFar({ run }: { run: MirrorRun }) {
  const site = run.site(), camera = useThree((s) => s.camera);
  const k = useMemo(() => (kept ??= make()), []);
  const root = useRef<THREE.Group>(null), face = useRef<THREE.Group>(null), disc = useRef<THREE.Mesh>(null);
  const eye = useMemo(() => new THREE.Vector3(), []);
  useFrame(() => {
    const g = root.current, f = face.current;
    if (!g || !f || !disc.current) return;
    camera.getWorldPosition(eye);
    g.visible = Math.hypot(eye.x - g.position.x, eye.z - g.position.z) < SEEN_M;
    if (!g.visible) return;
    const now = worldNow(), day = skyFrameRef.current.daylight, breath = 0.5 + 0.5 * Math.sin(now / 1400), glint = Math.max(0, Math.sin(now / 2100)) ** 24;
    // Its face follows whoever looks, so it never stands edge on and never tips.
    f.rotation.y = Math.atan2(eye.x - g.position.x, eye.z - g.position.z) - g.rotation.y;
    disc.current.rotation.z = now / 9000;
    // The sky by day is brighter than any light laid over it, so by day the gold itself must burn.
    k.gold.emissiveIntensity = 0.75 + 0.35 * day + 0.2 * breath + 2 * glint;
    k.glow.opacity = 0.42 + 0.3 * day + 0.1 * breath + 0.5 * glint;
    k.beam.opacity = 0.6 + 0.4 * day + 0.06 * breath;
  });
  if (!site) return null;
  const up = BEACON.h - SUN_MIRROR.at.h;
  return (
    <group ref={root} name="mirror-beacon" position={[site.x, site.floor, site.z]} rotation={[0, siteYaw(site), 0]}>
      <group position={[SUN_MIRROR.at.x, SUN_MIRROR.at.h, SUN_MIRROR.at.z]}>
        <group ref={face}>
          <mesh geometry={k.shaft} material={k.beam} scale={[2.6, up, 1]} dispose={null} renderOrder={5} />
          <mesh ref={disc} geometry={k.sun} material={k.gold} scale={BEACON.radius} position={[0, up, 0]} dispose={null} />
          <mesh geometry={k.halo} material={k.glow} scale={BEACON.radius * 4.2} position={[0, up, -0.6]} dispose={null} renderOrder={5} />
        </group>
      </group>
    </group>
  );
}
