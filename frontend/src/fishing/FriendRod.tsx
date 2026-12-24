// FriendRod.tsx: a friend who fishes, as their own page tells of it (rodTold.ts): the rod in their hand, and off its tip the same line, float, catch and
// sea serpent that a player's own has (scene.tsx).
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { VoiceName } from '../audio/voiceNames.ts';
import { registerVoices } from '../audio/SoundManager.jsx';
import { worldDelta, worldNow } from '../game/worldClock.ts';
import { soon, type Ways } from '../net/ways.ts';
import { getToonGradient } from '../render/characterStyle.js';
import { useGameStore } from '../store/useGameStore.jsx';
import type { Phase } from './line.ts';
import { makeTheirRod, runRod } from './rodTold.ts';
import { CANE, LineOut, reelTurns, ROD, rodHeld, type Angler } from './scene.tsx';
import Serpent from './SerpentView.tsx';
import { FISHING_VOICES } from './voices.ts';

registerVoices(FISHING_VOICES);

const LONG_M = 2.3, BUTT = 0.14;
const SEEN_M = 130;
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _n = new THREE.Vector3(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _d = new THREE.Vector3();
const _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _c = new THREE.Color(), _y = new THREE.Vector3(0, 1, 0);
const HEARD: Partial<Record<Phase, VoiceName>> = { wait: 'splash', bite: 'biteDown', land: 'fishCatch' };

/** `f`: the friend, at the height of their eye. `faces`: the way they do, as a camera's yaw. `hand` finds the hand that holds the rod. */
export default function FriendRod({ f, faces, hand }: { f: { x: number; y: number; z: number; ways: Ways }; faces: () => number; hand: (out: THREE.Vector3) => THREE.Vector3 }) {
  const root = useRef<THREE.Group>(null), cane = useRef<THREE.InstancedMesh>(null), reel = useRef<THREE.Group>(null);
  const r = useMemo(makeTheirRod, []);
  const st = useRef({ pitch: 0.62, bend: 0.05, turn: 0, tip: new THREE.Vector3(), phase: null as Phase | null, up: false }).current;
  const [monster, setMonster] = useState(false);
  const mats = useMemo(() => ({ cane: new THREE.MeshToonMaterial({ gradientMap: getToonGradient() }), reel: new THREE.MeshToonMaterial({ color: '#D9A441', gradientMap: getToonGradient() }) }), []);
  useEffect(() => () => { mats.cane.dispose(); mats.reel.dispose(); }, [mats]);
  const by = useMemo((): Angler => ({
    pose: r, card: () => r.card,
    tip: (_, out) => { out.copy(st.tip); },
    // Held up before their chest, side on to whoever they show it to.
    holds: (_, at, turn) => { const yaw = faces(); at.set(f.x - Math.sin(yaw) * 0.7, f.y - 0.5, f.z - Math.cos(yaw) * 0.7); turn.setFromAxisAngle(_y, yaw); },
  }), [f, faces, r, st]);

  useFrame(({ camera }, delta) => {
    const dt = worldDelta(delta), w = Math.hypot(f.x - camera.position.x, f.z - camera.position.z) < SEEN_M ? f.ways.rod ?? null : null;
    runRod(r, w, f, dt);
    if (!root.current || !cane.current || !reel.current) return;
    root.current.visible = !!w;
    const c = r.cast, big = !!c?.prey.monster && (c.phase === 'fight' || c.phase === 'land');
    if (big !== monster) setMonster(big);
    // What is heard of it: the cast, the float, the bite, the catch, and the serpent as it rises and comes down.
    const say = (voice: VoiceName, reach = 30) => useGameStore.getState().playSpatialSound?.(voice, [r.fx || f.x, r.fy || f.y, r.fz || f.z], 1, reach), rears = !!c && c.rear > 0;
    if (c?.phase !== st.phase && !(st.phase === 'bite' && c?.phase === 'wait')) { const voice = c && (c.phase === 'land' && big ? 'wyrmRear' : HEARD[c.phase]); if (voice) say(voice, big ? 60 : 30); else if (c?.phase === 'out') useGameStore.getState().playSpatialSound?.('splashCast', [f.x, f.y, f.z], 1, 12); }
    if (rears !== st.up && c?.phase === 'fight') say(rears ? 'wyrmRear' : 'wyrmSlam', 60);
    st.phase = c?.phase ?? null; st.up = rears;
    if (!w) return;

    const held = rodHeld(c, worldNow() / 1000), e = c?.phase === 'out' ? soon(dt, 34) : soon(dt, 9), yaw = faces(), dx = -Math.sin(yaw), dz = -Math.cos(yaw);
    st.pitch += (held.pitch - st.pitch) * e;
    st.bend += (held.bend - st.bend) * e;
    st.turn += dt * reelTurns(c);
    const side = c?.phase === 'fight' ? Math.sin(c.sway) * 0.3 : 0, rise = Math.sin(st.pitch), ahead = Math.cos(st.pitch);
    hand(_a);
    const at = (u: number, out: THREE.Vector3) => {
      const on = (ahead * u + Math.max(0, st.bend) * u * u * 0.25) * LONG_M, across = side * u;
      return out.set(_a.x + dx * on - dz * across, _a.y + (rise * u - st.bend * u * u * 0.75) * LONG_M, _a.z + dz * on + dx * across);
    };
    at(-BUTT, _p);
    for (let i = 0; i < ROD; i++) {
      at(-BUTT + ((1 + BUTT) * (i + 1)) / ROD, _n);
      const seg = _n.distanceTo(_p) || 1e-3, thick = 0.036 * (1 - i / ROD) + 0.012;
      _q.setFromUnitVectors(_y, _d.copy(_n).sub(_p).divideScalar(seg));
      _b.copy(_p).add(_n).multiplyScalar(0.5);
      cane.current.setMatrixAt(i, _m.compose(_b, _q, _s.set(thick, seg * 1.06, thick)));
      cane.current.setColorAt(i, _c.set(CANE(i)));
      if (i === 1) { reel.current.position.copy(_b).addScaledVector(_y, -0.055); reel.current.quaternion.copy(_q); reel.current.rotateX(st.turn); }
      _p.copy(_n);
    }
    cane.current.instanceMatrix.needsUpdate = true;
    if (cane.current.instanceColor) cane.current.instanceColor.needsUpdate = true;
    st.tip.copy(_n);
  });

  return (
    <group name="friend-rod">
      <group ref={root} visible={false}>
        <instancedMesh ref={cane} args={[undefined, mats.cane, ROD]} frustumCulled={false} castShadow><cylinderGeometry args={[0.5, 0.5, 1, 8]} /></instancedMesh>
        <group ref={reel}>
          <mesh material={mats.reel} rotation={[0, 0, Math.PI / 2]} frustumCulled={false}><cylinderGeometry args={[0.05, 0.05, 0.06, 12]} /></mesh>
          <mesh material={mats.reel} position={[0.05, 0.04, 0]} frustumCulled={false}><boxGeometry args={[0.045, 0.016, 0.016]} /></mesh>
        </group>
      </group>
      <LineOut by={by} />
      {monster && <Serpent pose={r} eye={f} />}
    </group>
  );
}
