// TravelRig.jsx: what flying looks like. A lazy chunk: it loads once the player owns a way to travel.
//   TravelView  in the hands' own scene (render/ViewmodelLayer.jsx): the kite over the player's head and its two cords.
//               The wing keeps the flight's own heading, so a look round finds it where a real one would hang.
//   TravelAir   in the world: motes the traveller flies through, drawn out by their speed, and the embers over a relit shrine.
//   HookLine    in the world: the hook's line and claw, and the mark on what it would bite.
// Everything reads travelPose transiently; nothing here re-renders in flight.
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameStore } from '../store/useGameStore';
import { registerVoices } from '../SoundManager.jsx';
import { worldDelta, worldNow } from '../game/worldClock.js';
import { installValueFloor, handAnchors, VIEWMODEL } from '../render/viewmodel.js';
import { getToonGradient } from '../render/characterStyle.js';
import { landmarkAt } from '../world/shrines.js';
import { landmarkTop, LIT_EMBER } from '../world/landmarkShapes.js';
import { travelPose } from './travel.js';
import { UPDRAFT } from './updrafts.js';
import { buildWing, CORD_AT } from './wingShape.js';
import { TRAVEL_VOICES } from './voices.js';
import { makeWindBed } from './windBed.js';
import { HookLine } from './HookLine.jsx';

registerVoices(TRAVEL_VOICES);

const smooth = (t) => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };
/** Past 1 and back: the cloth snapping taut. */
const spring = (t) => (t >= 1 ? 1 : 1 + 2.4 * Math.pow(t - 1, 3) + 1.4 * Math.pow(t - 1, 2));

export function wingGeometry() {
  const w = buildWing();
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(w.positions, 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('color', new THREE.BufferAttribute(w.colors, 3));
  g.setIndex(new THREE.BufferAttribute(w.index, 1));
  g.computeVertexNormals();
  g.userData.rest = w.positions.slice();
  g.userData.sway = w.sway;
  return g;
}

/** Ripple the cloth, `gust` its strength. */
export function rippleWing(g, time, gust) {
  const p = g.getAttribute('position').array, r = g.userData.rest, s = g.userData.sway;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === 0) continue;
    const x = r[i * 3], z = r[i * 3 + 2];
    p[i * 3 + 1] = r[i * 3 + 1] + s[i] * gust * (Math.sin(time * 17 + x * 3.1 - z * 5) * 0.045 + Math.sin(time * 29 - x * 5.3) * 0.02);
  }
  g.getAttribute('position').needsUpdate = true;
}

const _cam = new THREE.Quaternion(), _fly = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ');
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _y = new THREE.Vector3(0, 1, 0);

export function TravelView() {
  const wing = useRef(null), root = useRef(null), cords = useRef([]);
  const geometry = useMemo(wingGeometry, []);
  const mats = useMemo(() => {
    const cloth = new THREE.MeshToonMaterial({ vertexColors: true, side: THREE.DoubleSide, gradientMap: getToonGradient() });
    return { cloth: installValueFloor(cloth, 0.62), cord: installValueFloor(new THREE.MeshToonMaterial({ color: '#4A3020', gradientMap: getToonGradient() })) };
  }, []);
  const anchors = useMemo(() => ({ right: new THREE.Vector3(), left: new THREE.Vector3() }), []);
  const out = useRef(0); // 0 folded, 1 spread
  useEffect(() => () => { geometry.dispose(); mats.cloth.dispose(); mats.cord.dispose(); }, [geometry, mats]);

  useFrame((state, delta) => {
    if (!root.current) return;
    const dt = worldDelta(delta);
    const flying = travelPose.mode === 'glide';
    out.current = flying ? Math.min(1, out.current + dt / 0.32) : Math.max(0, out.current - dt / 0.18);
    root.current.visible = out.current > 0;
    if (out.current <= 0) return;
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
const wrap = (d, box) => d - box * Math.round(d / box);
const hash = (i, k) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };

const additive = () => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false, fog: false, blending: THREE.AdditiveBlending });

export function TravelAir() {
  const motes = useRef(null), embers = useRef(null), wind = useRef(null);
  const materials = useMemo(() => ({ mote: additive(), ember: additive() }), []);
  const at = useMemo(() => Float32Array.from({ length: MOTES * 3 }, (_, i) => hash(i, 1) * MOTE_BOX), []);
  const ember = useMemo(() => new THREE.Color(LIT_EMBER).multiplyScalar(1.6), []);
  const site = useRef({ key: '', list: [] });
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
        mesh.instanceColor.needsUpdate = true;
      }
    }

    // The embers that show where the air rises: the nearest relit shrine's, wound upward.
    const heat = embers.current;
    if (heat) {
      const lit = useGameStore.getState().litShrines || [];
      const key = lit.join('|');
      if (key !== site.current.key) {
        site.current = { key, list: lit.map((k) => { const c = k.indexOf('_', 1); return landmarkAt(Number(k.slice(0, c)), Number(k.slice(c + 1))); }).filter(Boolean) };
      }
      let near = null, best = EMBER_SEE_M;
      for (const s of site.current.list) { const d = Math.hypot(s.worldX - cam.x, s.worldZ - cam.z); if (d < best) { best = d; near = s; } }
      heat.visible = !!near;
      if (near) {
        const time = worldNow() / 1000, h = landmarkTop(near.surfaceY) + UPDRAFT.over - near.surfaceY;
        const fade = smooth((EMBER_SEE_M - best) / 30);
        _q.identity();
        for (let i = 0; i < EMBERS; i++) {
          const k = (hash(i, 2) + (time * (6 + 5 * hash(i, 3))) / h) % 1;
          const r = 5.5 + (UPDRAFT.radius - 6.5) * hash(i, 4), a = hash(i, 5) * 6.283 + k * 5;
          _p.set(near.worldX + Math.cos(a) * r, near.surfaceY + 1 + k * h, near.worldZ + Math.sin(a) * r);
          _s.set(1, 1.5 + 5 * hash(i, 6), 1);
          heat.setMatrixAt(i, _m.compose(_p, _q, _s));
          heat.setColorAt(i, _c.copy(ember).multiplyScalar(fade * smooth(k / 0.08) * smooth((1 - k) / 0.3)));
        }
        heat.instanceMatrix.needsUpdate = true;
        heat.instanceColor.needsUpdate = true;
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
