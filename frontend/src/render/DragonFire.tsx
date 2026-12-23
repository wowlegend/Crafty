// DragonFire.tsx: everything about the dragon that burns. One pool of soft sparks drawn in one call: its breath, the trail
// of a fireball and its burst, the lava's flames, the dust it throws up when it comes down. Emitted from the fight's one
// frame loop (render/BossEntity.jsx) through `fire`; nothing here knows what a spark is for.
import React, { useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { worldDelta } from '../game/worldClock.ts';
import { PaintedTexture } from './paintedTexture.ts';
import type { Triple } from '../types/place.ts';

const COUNT = 420;
/** Each kind's colour as it lives: hot, burning, gone (added to what is behind it, so black is nothing). */
type Kind = 'flame' | 'breath' | 'violet' | 'dust';
type Ramp = readonly [hot: Triple, burning: Triple, gone: Triple];
const RAMP: Readonly<Record<Kind, Ramp>> = {
  flame: [[0.55, 0.3, 0.09], [0.4, 0.105, 0.012], [0.07, 0.012, 0.006]],
  // The breath is many deep, so each of its sparks gives little.
  breath: [[0.5, 0.26, 0.06], [0.6, 0.16, 0.015], [0.2, 0.03, 0.005]],
  violet: [[0.6, 0.42, 0.85], [0.34, 0.1, 0.6], [0.04, 0.01, 0.08]],
  dust: [[0.34, 0.27, 0.2], [0.24, 0.18, 0.13], [0.05, 0.04, 0.03]],
};

/** A fresh pool, and the way to light a spark in it: at a place, with a velocity, `size` metres across at its widest,
 *  for `life` seconds. `rise` is what lifts it, metres a second squared. */
export function makeFire() {
  const live = Array.from({ length: COUNT }, () => ({ left: 0, life: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, size: 1, rise: 0, ramp: RAMP.flame }));
  let next = 0;
  return {
    live,
    spark(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, kind: Kind = 'flame', rise = 1.5) {
      const p = live[next]!;
      next = (next + 1) % COUNT;
      p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz;
      p.size = size; p.life = life; p.left = life; p.rise = rise; p.ramp = RAMP[kind];
    },
    /** `n` sparks thrown out in a ball from one place at up to `v` metres a second. */
    burst(x: number, y: number, z: number, n: number, v: number, size: number, life: number, kind?: Kind, rise?: number) {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, u = Math.random(), r = v * (0.4 + 0.6 * Math.random());
        const flat = Math.sqrt(1 - u * u);
        this.spark(x, y, z, Math.cos(a) * flat * r, u * r * 0.8, Math.sin(a) * flat * r, size * (0.6 + Math.random() * 0.8), life * (0.6 + Math.random() * 0.6), kind, rise);
      }
    },
  };
}

function softDot() {
  const map = new PaintedTexture(64, 64), g = map.ctx;
  map.colorSpace = THREE.NoColorSpace;
  if (g) {
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, '#fff'); r.addColorStop(0.35, 'rgba(255,255,255,0.75)'); r.addColorStop(0.7, 'rgba(255,255,255,0.18)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  }
  map.take();
  return map;
}

const _m = new THREE.Matrix4();
const _at = new THREE.Vector3();
const _size = new THREE.Vector3();
const _c = new THREE.Color();

export function DragonFire({ fire }: { fire: Pick<ReturnType<typeof makeFire>, 'live'> }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const { camera } = useThree();
  const map = useMemo(softDot, []);
  useFrame((_, delta) => {
    const mesh = ref.current;
    if (!mesh) return;
    const dt = worldDelta(delta);
    let n = 0;
    for (const p of fire.live) {
      if (!(p.left > 0)) continue;
      p.left -= dt;
      if (!(p.left > 0)) continue;
      const drag = Math.max(0, 1 - 1.4 * dt);
      p.vx *= drag; p.vz *= drag; p.vy = p.vy * drag + p.rise * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      const t = 1 - p.left / p.life;
      // One upon the eye is a white screen, not a fire: it thins out as it nears.
      const near = Math.min(1, Math.max(0, (Math.hypot(p.x - camera.position.x, p.y - camera.position.y, p.z - camera.position.z) - 0.8) / 4));
      _m.compose(_at.set(p.x, p.y, p.z), camera.quaternion, _size.setScalar(p.size * (0.35 + 0.65 * Math.sqrt(t))));
      mesh.setMatrixAt(n, _m);
      const [a, b] = t < 0.4 ? [p.ramp[0], p.ramp[1]] : [p.ramp[1], p.ramp[2]];
      const k = t < 0.4 ? t / 0.4 : (t - 0.4) / 0.6;
      const out = (t > 0.8 ? (1 - t) / 0.2 : 1) * near;
      mesh.setColorAt(n, _c.setRGB((a[0] + (b[0] - a[0]) * k) * out, (a[1] + (b[1] - a[1]) * k) * out, (a[2] + (b[2] - a[2]) * k) * out));
      n += 1;
    }
    mesh.count = n;
    mesh.visible = n > 0;
    if (n === 0) return;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  });
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, COUNT]} frustumCulled={false} renderOrder={3} visible={false}>
      <planeGeometry args={[1, 1]} />
      <meshBasicMaterial map={map} transparent depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} fog={false} />
    </instancedMesh>
  );
}
