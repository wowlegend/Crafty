// EyeFire.tsx: a great iron basket for one of the skull's eyes, dark with an ember in it until a shot lights it, and then a fire that is read
// from the sea: green round gold, or all gold.
import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { PooledLight } from '../../../render/lightPool.jsx';
import { worldDelta, worldNow } from '../../../game/worldClock.js';
import { ballPicture, flamePicture } from './pictures.ts';
import { useParts } from './parts.ts';

const TONGUES = 30, STAY = 9, SPARKS = 16;
const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _q = new THREE.Quaternion(), _w = new THREE.Vector3(), _c = new THREE.Color(), UP = new THREE.Vector3(0, 1, 0);
const CORE = new THREE.Color(2.2, 1.5, 0.36), GREEN = new THREE.Color(0.16, 1.25, 0.32), DEEP = new THREE.Color(0.03, 0.72, 0.36), AMBER = new THREE.Color(1.7, 0.72, 0.08), RED = new THREE.Color(1.05, 0.24, 0.02);
const LIGHT = { green: new THREE.Color('#9dffa0'), gold: new THREE.Color('#ffc24d') };
const wave = (x: number) => x - Math.floor(x);

/** 2.9 m across, 2.5 high, its fire 7 m tall. `lit` lights it; `gold` turns the green to gold. */
export function EyeFire({ lit, gold = false }: { lit: boolean; gold?: boolean }) {
  const parts = useParts('isles');
  const fire = useRef<THREE.InstancedMesh>(null), halo = useRef<THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>>(null), light = useRef<THREE.PointLight>(null);
  const kept = useRef({ k: lit ? 1 : 0, g: gold ? 1 : 0 });
  const made = useMemo(() => ({
    quad: new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), flat: new THREE.PlaneGeometry(1, 1),
    flame: new THREE.MeshBasicMaterial({ map: flamePicture(), transparent: true, depthWrite: false, toneMapped: false, fog: false, side: THREE.DoubleSide }),
    haze: new THREE.MeshBasicMaterial({ map: ballPicture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false }),
    coal: new THREE.MeshStandardMaterial({ color: '#17100e', roughness: 1, emissive: '#ff5a1a', emissiveIntensity: 0.2 }),
  }), []);
  React.useEffect(() => () => { for (const x of Object.values(made)) x.dispose(); }, [made]);
  useFrame(({ camera }, delta) => {
    const it = fire.current;
    if (!it || !halo.current) return;
    const now = kept.current, dt = worldDelta(delta) as number, t = worldNow() / 1000;
    now.k += ((lit ? 1 : 0) - now.k) * (1 - Math.exp(-dt * 2.6)); now.g += ((gold ? 1 : 0) - now.g) * (1 - Math.exp(-dt * 1.6));
    it.getWorldPosition(_w);
    const dx = camera.position.x - _w.x, dz = camera.position.z - _w.z, far = Math.hypot(dx, dz);
    // Over the water it is a beacon: it grows as the eye goes off, so it is never a dot.
    const big = 1 + 1.1 * Math.min(1, Math.max(0, (far - 35) / 95)), k = now.k;
    const yaw = Math.atan2(dx, dz), own = it.matrixWorld.elements, turned = Math.atan2(own[8], own[10]);
    _q.setFromAxisAngle(UP, yaw - turned);
    const ember = k < 0.02;
    for (let i = 0; i < TONGUES + SPARKS; i++) {
      const spark = i >= TONGUES, rate = spark ? 0.42 + (i % 5) * 0.07 : 0.62 + (i % 7) * 0.06, life = wave(t * rate + i * 0.61803), a = i * 2.39996;
      if (spark) {
        const r = 0.5 + life * (0.6 + (i % 4) * 0.3), sway = Math.sin(t * 2.1 + i) * 0.5 * life, z = 0.13 * (1 - life) * k;
        _p.set(Math.sin(a) * r + sway, 2 + life * 7.4 * big, Math.cos(a) * r + sway * 0.5); _s.set(z, z * 1.7, 1); _c.copy(CORE).multiplyScalar(1.6);
      } else {
        // Many tongues that climb and thin out, and over them, drawn last, a few broad ones that stay: green outside, gold within.
        const j = TONGUES - 1 - i, stay = j < STAY, r = stay ? 0.1 + Math.floor(j / 3) * 0.27 : 0.72 * Math.sqrt(wave(i * 0.37)), rise = stay ? 0 : life * 3.1;
        const lick = Math.sin(t * (5 + (i % 4)) + i * 1.7), tall = (stay ? 3.6 - r * 2.0 + 0.55 * lick : 2.7 * (1 - life * 0.55)) * big, wide = (stay ? 1.95 : 1.6 * Math.sin(Math.PI * Math.min(1, life * 0.85 + 0.12))) * (0.5 + 0.5 * big);
        _p.set(Math.sin(a) * r + 0.12 * lick * (stay ? 0.4 : life * 2), 1.3 + rise * big, Math.cos(a) * r); _s.set(wide * k, Math.max(0.001, tall * k * k), 1);
        const heat = stay ? 1.25 - Math.floor(j / 3) * 0.55 : Math.max(0, 0.5 - life), rim = i % 2 ? GREEN : DEEP, warm = i % 2 ? AMBER : RED;
        _c.copy(rim).lerp(warm, now.g).lerp(CORE, Math.min(1, Math.max(0, heat))).multiplyScalar(0.86 + 0.14 * lick);
      }
      it.setMatrixAt(i, _m.compose(_p, _q, _s)); it.setColorAt(i, _c);
    }
    it.instanceMatrix.needsUpdate = true; if (it.instanceColor) it.instanceColor.needsUpdate = true;
    it.visible = !ember;
    const breath = 1 + 0.07 * Math.sin(t * 6.1) + 0.05 * Math.sin(t * 9.7 + 1);
    halo.current.quaternion.copy(it.getWorldQuaternion(_q).invert().multiply(camera.quaternion)); // turned to the eye
    halo.current.scale.setScalar(13 * big * breath * Math.max(0.001, k)); halo.current.visible = !ember;
    halo.current.material.color.copy(LIGHT.green).lerp(LIGHT.gold, now.g).multiplyScalar(0.3);
    made.coal.emissive.setRGB(1, 0.2 + 0.32 * k, 0.05 + 0.1 * k); made.coal.emissiveIntensity = 0.28 + 0.16 * Math.sin(t * 1.7) + 2.6 * k;
    if (light.current) { light.current.intensity = (1.2 + 58 * k) * breath; light.current.color.copy(LIGHT.gold).lerp(LIGHT.green, k * (1 - now.g) * 0.75); }
  });
  return (
    <>
      {parts && <mesh geometry={parts.shape('basket')} material={parts.solid} castShadow receiveShadow dispose={null} />}
      {parts && <mesh geometry={parts.shape('coals')} material={made.coal} dispose={null} />}
      {/* Over the fog bank, which is drawn at 9 to 12: a fire shines through fog, and fog behind it must not lie on it. */}
      <instancedMesh ref={fire} args={[made.quad, made.flame, TONGUES + SPARKS]} frustumCulled={false} renderOrder={15} visible={false} dispose={null} />
      <mesh ref={halo} geometry={made.flat} material={made.haze} position={[0, 3.4, 0]} renderOrder={14} visible={false} dispose={null} />
      <PooledLight ref={light} position={[0, 3.7, 0]} color="#9dffa0" intensity={0} distance={24} decay={1.7} />
    </>
  );
}
