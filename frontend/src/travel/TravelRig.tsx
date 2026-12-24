// TravelRig.tsx: what flying looks like. A lazy chunk: it loads once the player owns a way to travel.
//   TravelView  in the hands' own scene (render/ViewmodelLayer.jsx): the kite over the player's head and its two cords.
//               The wing keeps the flight's own heading, so a look round finds it where a real one would hang.
//   TravelAir   in the world: motes the traveller flies through, drawn out by their speed, and what shows where the air rises:
//               embers over a relit shrine, wisps in the wind before the watchtower.
//   HookLine    in the world: the hook's line and claw, and the mark on what it would bite.
// Everything reads travelPose transiently; nothing here re-renders in flight.
import { fightLook } from '../fight/fightView.ts';
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { ShrineKey } from '../store/gameState.ts';
import type { Point } from '../types/place.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { registerVoices } from '../audio/SoundManager.jsx';
import { worldDelta, worldNow } from '../game/worldClock.ts';
import { installValueFloor, handAnchors, VIEWMODEL } from '../render/viewmodel.js';
import { getToonGradient } from '../render/characterStyle.js';
import { WATCHTOWER } from '../world/hubLayout.ts';
import { landmarkAt } from '../world/shrines.js';
import { LIT_EMBER } from '../world/landmarkDesigns.js';
import { travelPose } from './travel.js';
import { UPDRAFT, HILL_WIND, liftTop } from './updrafts.js';
import { CORD_AT } from './wingShape.js';
import { wingGeometry, rippleWing } from './wingGeometry.js';
import { TRAVEL_VOICES } from './voices.ts';
import { makeWindBed } from './windBed.ts';
import { HookLine } from './HookLine.tsx';

registerVoices(TRAVEL_VOICES);

const smooth = (t: number) => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };
/** Past 1 and back: the cloth snapping taut. */
const spring = (t: number) => (t >= 1 ? 1 : 1 + 2.4 * Math.pow(t - 1, 3) + 1.4 * Math.pow(t - 1, 2));

const _cam = new THREE.Quaternion(), _fly = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ');
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _y = new THREE.Vector3(0, 1, 0);

export function TravelView() {
  const wing = useRef<THREE.Mesh>(null), root = useRef<THREE.Group>(null), cords = useRef<(THREE.Mesh | null)[]>([]);
  const geometry = useMemo(wingGeometry, []);
  const mats = useMemo(() => {
    const cloth = new THREE.MeshToonMaterial({ vertexColors: true, side: THREE.DoubleSide, gradientMap: getToonGradient() });
    return { cloth: installValueFloor(cloth, 0.62), cord: installValueFloor(new THREE.MeshToonMaterial({ color: '#4A3020', gradientMap: getToonGradient() })) };
  }, []);
  const anchors = useMemo(() => ({ right: new THREE.Vector3(), left: new THREE.Vector3() }), []);
  const out = useRef(0); // 0 folded, 1 spread
  useEffect(() => () => { geometry.dispose(); mats.cloth.dispose(); mats.cord.dispose(); }, [geometry, mats]);

  useFrame((state, delta) => {
    if (!root.current || !wing.current) return;
    const dt = worldDelta(delta);
    const flying = travelPose.mode === 'glide';
    out.current = flying ? Math.min(1, out.current + dt / 0.32) : Math.max(0, out.current - dt / 0.18);
    root.current.visible = out.current > 0 && fightLook.out < 0.35; // from behind it is over the hero's own body (fight/FightHero.tsx)
    if (!root.current.visible) return;
    const time = worldNow() / 1000;
    state.camera.getWorldQuaternion(_cam);
    _e.set(travelPose.path * 0.45 + 0.06, travelPose.heading, travelPose.bank * 0.5);
    _fly.setFromEuler(_e);
    wing.current.quaternion.copy(_cam).invert().multiply(_fly);
    const s = flying ? spring(out.current) : smooth(out.current);
    wing.current.scale.set(Math.max(0.02, s), Math.max(0.02, s), Math.max(0.05, 0.35 + 0.65 * s));
    const bob = Math.sin(time * 2.1) * 0.012;
    wing.current.position.set(0, bob, 0);
    rippleWing(geometry, time, 0.5 + travelPose.speed / 26);
    handAnchors(state.size.width / Math.max(1, state.size.height), VIEWMODEL.fov, anchors);
    for (let i = 0; i < 2; i++) {
      const cord = cords.current[i];
      if (!cord) continue;
      const hand = i ? anchors.left : anchors.right;
      _a.set((i ? -1 : 1) * CORD_AT.x * s, CORD_AT.y * s, CORD_AT.z).applyQuaternion(wing.current.quaternion).add(wing.current.position);
      _b.copy(_a).sub(hand);
      const len = _b.length();
      cord.position.copy(hand).addScaledVector(_b, 0.5);
      cord.quaternion.setFromUnitVectors(_y, _b.divideScalar(len || 1));
      cord.scale.set(1, len, 1);
    }
  });

  return (
    <group ref={root} visible={false}>
      <mesh ref={wing} geometry={geometry} material={mats.cloth} frustumCulled={false} />
      {[0, 1].map((i) => (
        <mesh key={i} ref={(m) => { cords.current[i] = m; }} material={mats.cord} frustumCulled={false}>
          <boxGeometry args={[0.009, 1, 0.009]} />
        </mesh>
      ))}
    </group>
  );
}

const MOTES = 44, MOTE_BOX = 34;
const EMBERS = 56, EMBER_SEE_M = 110;
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _v = new THREE.Vector3(), _z = new THREE.Vector3(0, 0, 1);
const _c = new THREE.Color();
const wrap = (d: number, box: number) => d - box * Math.round(d / box);
const hash = (i: number, k: number) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };

/** A column of rising air to draw: its middle and foot, height, inner and outer radius, metres its top leans west, and its colour. */
interface Column extends Point { h: number; r0: number; r1: number; lean: number; tint: THREE.Color }
const HILL: Column = { x: HILL_WIND.x, y: WATCHTOWER.y + 1, z: HILL_WIND.z, h: 32, r0: 1, r1: HILL_WIND.radius - 2, lean: 14, tint: new THREE.Color('#CFE8FF').multiplyScalar(0.5) };
const EMBER_TINT = new THREE.Color(LIT_EMBER).multiplyScalar(1.6);
function shrineColumn(key: ShrineKey): Column | null {
  const c = key.indexOf('_', 1);
  const s = landmarkAt(Number(key.slice(0, c)), Number(key.slice(c + 1)));
  return s && { x: s.worldX, y: s.surfaceY + 1, z: s.worldZ, h: liftTop(s.surfaceY) + UPDRAFT.over - s.surfaceY, r0: 5.5, r1: UPDRAFT.radius - 1, lean: 0, tint: EMBER_TINT };
}

const additive = () => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false, fog: false, blending: THREE.AdditiveBlending });

export function TravelAir() {
  const motes = useRef<THREE.InstancedMesh>(null), embers = useRef<THREE.InstancedMesh>(null), wind = useRef<ReturnType<typeof makeWindBed>>(null);
  const materials = useMemo(() => ({ mote: additive(), ember: additive() }), []);
  const at = useMemo(() => Float32Array.from({ length: MOTES * 3 }, (_, i) => hash(i, 1) * MOTE_BOX), []);
  const site = useRef<{ key: string | null; list: Column[] }>({ key: null, list: [] });
  useEffect(() => () => { materials.mote.dispose(); materials.ember.dispose(); wind.current?.stop(); }, [materials]);

  useFrame((state, delta) => {
    const cam = state.camera.position;
    const dt = worldDelta(delta);
    const flying = !!travelPose.mode && travelPose.mode !== 'hang';
    wind.current ||= makeWindBed();
    wind.current.set(flying && dt > 0 ? travelPose.speed : 0);

    const mesh = motes.current;
    if (mesh) {
      const show = flying ? smooth((travelPose.speed - 11) / 18) : 0;
      mesh.visible = show > 0.01;
      if (mesh.visible) {
        const flat = Math.cos(travelPose.path);
        _v.set(-Math.sin(travelPose.heading) * flat, Math.sin(travelPose.path), -Math.cos(travelPose.heading) * flat);
        _q.setFromUnitVectors(_z, _v);
        _s.set(1, 1, 0.4 + travelPose.speed * 0.075);
        for (let i = 0; i < MOTES; i++) {
          const dx = wrap(at[i * 3] - cam.x, MOTE_BOX), dy = wrap(at[i * 3 + 1] - cam.y, MOTE_BOX), dz = wrap(at[i * 3 + 2] - cam.z, MOTE_BOX);
          _p.set(cam.x + dx, cam.y + dy, cam.z + dz);
          const d = Math.hypot(dx, dy, dz);
          mesh.setMatrixAt(i, _m.compose(_p, _q, _s));
          mesh.setColorAt(i, _c.setScalar(0.34 * show * smooth((d - 3) / 4) * smooth((MOTE_BOX / 2 - d) / 5)));
        }
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
    }

    // What shows where the air rises, wound upward in the nearest column.
    const heat = embers.current;
    if (heat) {
      const lit = useGameStore.getState().litShrines || [];
      const key = lit.join('|');
      if (key !== site.current.key) site.current = { key, list: [HILL, ...lit.map(shrineColumn).filter((c) => c !== null)] };
      let near: Column | null = null, best = EMBER_SEE_M;
      for (const c of site.current.list) { const d = Math.hypot(c.x - cam.x, c.z - cam.z); if (d < best) { best = d; near = c; } }
      heat.visible = !!near;
      if (near) {
        const time = worldNow() / 1000;
        const fade = smooth((EMBER_SEE_M - best) / 30);
        _q.identity();
        for (let i = 0; i < EMBERS; i++) {
          const k = (hash(i, 2) + (time * (6 + 5 * hash(i, 3))) / near.h) % 1;
          const r = near.r0 + (near.r1 - near.r0) * hash(i, 4), a = hash(i, 5) * 6.283 + k * 5;
          _p.set(near.x + Math.cos(a) * r - near.lean * k, near.y + k * near.h, near.z + Math.sin(a) * r);
          _s.set(1, 1.5 + 5 * hash(i, 6), 1);
          heat.setMatrixAt(i, _m.compose(_p, _q, _s));
          heat.setColorAt(i, _c.copy(near.tint).multiplyScalar(fade * smooth(k / 0.08) * smooth((1 - k) / 0.3)));
        }
        heat.instanceMatrix.needsUpdate = true;
        if (heat.instanceColor) heat.instanceColor.needsUpdate = true;
      }
    }
  });

  return (
    <group name="travel-air">
      <HookLine />
      <instancedMesh ref={motes} args={[undefined, materials.mote, MOTES]} visible={false} frustumCulled={false}>
        <boxGeometry args={[0.022, 0.022, 1]} />
      </instancedMesh>
      <instancedMesh ref={embers} args={[undefined, materials.ember, EMBERS]} visible={false} frustumCulled={false}>
        <boxGeometry args={[0.09, 0.3, 0.09]} />
      </instancedMesh>
    </group>
  );
}
