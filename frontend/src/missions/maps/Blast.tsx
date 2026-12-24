// Blast.tsx — the powder going up by the wreck: a ball of fire, a pillar of smoke seen across the sea, and her planks flying.
// It hides behind the ship's own sail at the moment it matters, so it stands taller than her mast and takes its time.
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameStore } from '../../store/useGameStore';
import { worldDelta, worldNow } from '../../game/worldClock.js';
import { PooledLight } from '../../render/lightPool.jsx';
import { gun } from '../../ship/gun.ts';
import type { MapsRun } from './run.ts';
import type { Vec } from './places.ts';

const PUFFS = 34, FIRES = 12, PLANKS = 30, LASTS_S = 7;
const HOT = new THREE.Color(5, 3.1, 1), EMBER = new THREE.Color(1.7, 0.36, 0.04), SOOT = new THREE.Color(0.1, 0.08, 0.075), ASH = new THREE.Color(0.42, 0.38, 0.36);
const luck = (i: number, k: number) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };
const out = (t: number) => 1 - (1 - Math.min(1, Math.max(0, t))) ** 3;

/** A billow: soft and round, curls within curls, lit from above. */
function billow() {
  const n = 96, data = new Uint8Array(n * n * 4), high = new Float32Array(n * n);
  const ball = (i: number, near: number, wide: number): readonly [number, number, number] => { const a = i * 2.39996, r = near * Math.sqrt(luck(i, 13)); return [0.5 + Math.cos(a) * r, 0.5 + Math.sin(a) * r, wide * (0.7 + 0.6 * luck(i, 14))]; };
  const lumps = [...Array.from({ length: 9 }, (_, i) => ball(i, 0.22, 0.24)), ...Array.from({ length: 40 }, (_, i) => ball(i + 20, 0.36, 0.085))];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    let sum = 0;
    for (const [x, y, r] of lumps) { const d2 = ((i + 0.5) / n - x) ** 2 + ((j + 0.5) / n - y) ** 2; sum += r * 5 * Math.exp(-d2 / (r * r * 0.42)); }
    high[j * n + i] = sum;
  }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const h = high[j * n + i], slope = high[Math.max(0, j - 1) * n + i] - high[Math.min(n - 1, j + 1) * n + i], edge = Math.min(1, Math.hypot(i / n - 0.5, j / n - 0.5) * 2);
    const k = Math.min(1, Math.max(0, (h - 0.12) / 1.5)), light = 255 * Math.min(1, Math.max(0.42, 0.74 + slope * 1.5));
    data.set([light, light, light, 255 * k * k * (3 - 2 * k) * (1 - edge ** 6)], (j * n + i) * 4);
  }
  const t = new THREE.DataTexture(data, n, n);
  t.magFilter = t.minFilter = THREE.LinearFilter; t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true;
  return t;
}

/** `sea`: which way the water lies from the wreck, as a turn about y. */
export function Blast({ run, at, sea }: { run: MapsRun; at: Vec; sea: number }) {
  const light = useRef<THREE.PointLight>(null), puffs = useRef<THREE.Group>(null), planks = useRef<THREE.InstancedMesh>(null), told = useRef(-Infinity), spark = useRef(0);
  const map = useMemo(billow, []), o = useMemo(() => new THREE.Object3D(), []);
  useEffect(() => () => map.dispose(), [map]);
  const flung = useMemo(() => Array.from({ length: PLANKS }, (_, i) => ({
    // Out to the sea's side for the most part, where she was holed.
    a: (luck(i, 2) - 0.5) * 3.6, out: 4 + 12 * luck(i, 3), up: 7 + 9 * luck(i, 4), long: 0.6 + 1.3 * luck(i, 5), spin: 3 + 8 * luck(i, 6), tilt: 6.28 * luck(i, 7),
  })), []);
  useFrame((_, delta) => {
    const t = worldNow(), { wrecked, fuse } = run.times(), age = (t - wrecked) / 1000, on = age < LASTS_S;
    const s = useGameStore.getState() as { triggerGPUSparks?(at: Vec, colour: string, n: number, kind: string): void };
    if (light.current) light.current.intensity = age < 1.6 ? 170 * (1 - age / 1.6) ** 2 : fuse > t ? 7 + 1.5 * Math.sin(t / 90) : 0;
    spark.current -= worldDelta(delta);
    if (fuse > t && spark.current < 0) { spark.current = 0.09; s.triggerGPUSparks?.({ x: at.x, y: at.y + 1.1, z: at.z }, '#FFC860', 6, 'fireball'); }
    if (age < 2 && told.current !== wrecked) {
      told.current = wrecked;
      for (let i = 0; i < 5; i++) s.triggerGPUSparks?.({ x: at.x + (i - 2) * 0.8, y: at.y + 0.6 + (i % 2), z: at.z }, i % 2 ? '#FF9A3D' : '#FFE08A', 60, 'fireball');
      for (let i = 0; i < 3; i++) gun.landed.push({ x: at.x + (i - 1) * 1.6, y: at.y + 0.4 + i * 0.5, z: at.z, water: false });
    }
    const g = puffs.current, p = planks.current;
    if (!g || !p) return;
    g.visible = p.visible = on;
    if (!on) return;
    g.children.forEach((q, i) => {
      const m = (q as THREE.Sprite).material, fire = i >= PUFFS - FIRES, late = fire ? 0 : 0.9 * (i / PUFFS) ** 1.5, k = age - late, life = fire ? 0.9 + 0.5 * luck(i, 8) : 3.4 + 3 * luck(i, 8), u = k / life;
      q.visible = k > 0 && u < 1;
      if (!q.visible) return;
      const a = 6.283 * luck(i, 9), r = (fire ? 3.6 : 2.2 + 2.6 * luck(i, 10)) * out(k * 2.4), rise = fire ? 3.2 * out(k * 1.6) : (5 + 17 * luck(i, 11)) * out(u * 0.9);
      q.position.set(Math.cos(a) * r + 0.5 * k, 1 + rise + (fire ? 2.4 * luck(i, 12) : 0), Math.sin(a) * r);
      q.scale.setScalar(fire ? 2 + 5.4 * out(k * 3) : 2.6 + 6.6 * out(u * 1.2));
      m.rotation = a + k * 0.25 * (i % 2 ? 1 : -1);
      if (fire) m.color.copy(HOT).lerp(EMBER, Math.min(1, u * 1.2 + 0.35 * luck(i, 15))); else m.color.copy(EMBER).lerp(SOOT, Math.min(1, k * 2.6)).lerp(ASH, Math.min(1, u * 1.1));
      m.opacity = fire ? 1 - u * u : 0.86 * Math.min(1, k * 8) * (1 - u) ** 0.8;
    });
    flung.forEach((f, i) => {
      const low = 0.15 - 0.03 * (i % 3), fall = (f.up + Math.sqrt(f.up * f.up + 2 * 15 * 1.2)) / 15, k = Math.min(age, fall), down = age > fall;
      o.position.set(Math.sin(f.a) * f.out * k, Math.max(low, 1.2 + f.up * k - 7.5 * k * k), Math.cos(f.a) * f.out * k);
      o.rotation.set(down ? 0 : f.tilt + k * f.spin, f.tilt + k * 2, down ? 0.1 : k * f.spin * 0.6);
      o.scale.set(f.long, 0.09, 0.26).multiplyScalar(Math.min(1, (LASTS_S - age) * 1.5));
      o.updateMatrix();
      p.setMatrixAt(i, o.matrix);
    });
    p.instanceMatrix.needsUpdate = true;
  });
  return (
    <group position={[at.x, at.y, at.z]}>
      <PooledLight ref={light} position={[0, 2.4, 0]} intensity={0} distance={46} decay={1.2} color="#FFB154" />
      <group ref={puffs} visible={false}>{Array.from({ length: PUFFS }, (_, i) => <sprite key={i} renderOrder={5}><spriteMaterial map={map} transparent depthWrite={false} toneMapped={i < PUFFS - FIRES} /></sprite>)}</group>
      <instancedMesh ref={planks} args={[undefined, undefined, PLANKS]} rotation={[0, sea, 0]} frustumCulled={false} visible={false} castShadow>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color="#8A5A36" roughness={0.9} />
      </instancedMesh>
    </group>
  );
}
