// BeastAvatar.tsx: the beast its player has become, mounted at the player's body (player/Player.tsx), and the three beats of the
// change (game/beastMorph.js): a glow that grows while the roar is held, a flash that covers the swap, the beast growing out of
// it. The body itself is render/BeastBody.tsx. Draws nothing while the player is themselves.
import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameStore } from '../store/useGameStore';
import { BeastBody, type BeastRead } from './BeastBody.tsx';
import { BEASTS, ELEMENT_COLOR, EYE_LOCAL_Y, FEET_OFFSET, FIRST_PERSON_M, formLift, isBeast } from './beastForms.ts';
import { followHoldsView } from './followView.js';
import { elementForSpell } from '../game/beasts.js';
import { beastAct } from '../game/beastAct.ts';
import { deeds } from '../game/playerDeeds.js';
import { realDelta } from '../game/worldClock.js';
import { PooledLight } from './lightPool.jsx';
import { ANTICIPATION_SEC } from '../game/beastTransform.js';
import { MORPH_SEC, BURST_SEC, morphEntrance, burstFlash, chargeGlow } from '../game/beastMorph.js';
import { isCaptureMode } from '../devtest/captureMode';

const CHARGE_OPACITY = 0.85;
const _feet = new THREE.Vector3();
const _cam = new THREE.Vector3();

/** Whether `camera` looks out of the player's own eyes, or stands inside the beast: the boom behind it is short in a tunnel. */
function fromWithin(group: THREE.Object3D, camera: THREE.Camera, reach: number) {
  if (followHoldsView()) return true;
  _feet.setFromMatrixPosition(group.matrixWorld);
  _cam.setFromMatrixPosition(camera.matrixWorld);
  const x = _cam.x - _feet.x, z = _cam.z - _feet.z;
  return Math.hypot(x, _cam.y - _feet.y - EYE_LOCAL_Y, z) <= FIRST_PERSON_M || Math.hypot(x, _cam.y - _feet.y - 1, z) < reach;
}

const additive = { toneMapped: false, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false } as const;

/** What the player is doing, for their beast: read off their body and their deeds each frame. */
function makeReader() {
  const deed = { speed: 0, ahead: 1, vy: 0, grounded: true, bornAt: 0, strikeAt: 0, hurtAt: 0, powerAt: 0 };
  const out: BeastRead = { deed, side: 0, flash: 0 };
  const m = { x: NaN, y: 0, z: 0, vx: 0, vz: 0, swings: deeds.swings, health: Infinity };
  return {
    out,
    born(now: number) { deed.bornAt = now; deed.strikeAt = 0; deed.hurtAt = 0; m.swings = deeds.swings; m.health = Infinity; m.x = NaN; },
    step(at: THREE.Vector3, yaw: number, dt: number, now: number, element: string) {
      if (dt > 0) {
        const jump = !(Math.hypot(at.x - m.x, at.z - m.z) < 6);
        const k = 1 - Math.exp(-14 * dt);
        m.vx += ((jump ? 0 : (at.x - m.x) / dt) - m.vx) * k;
        m.vz += ((jump ? 0 : (at.z - m.z) / dt) - m.vz) * k;
        deed.vy += ((jump ? 0 : (at.y - m.y) / dt) - deed.vy) * k;
        m.x = at.x; m.y = at.y; m.z = at.z;
      }
      const s = Math.sin(yaw), c = Math.cos(yaw), v = Math.hypot(m.vx, m.vz);
      deed.speed = v;
      deed.ahead = v > 0.1 ? (-m.vx * s - m.vz * c) / v : 1;
      out.side = v > 0.1 ? (-m.vx * c + m.vz * s) / v : 0;
      deed.grounded = deeds.grounded !== false;
      if (deeds.swings !== m.swings) { m.swings = deeds.swings; deed.strikeAt = now; }
      const health = useGameStore.getState().playerHealth as number;
      if (health < m.health - 0.5) deed.hurtAt = now;
      m.health = health;
      out.flash = Math.max(0, 1 - (now - deed.hurtAt) / 160) * (deed.hurtAt > 0 ? 0.6 : 0);
      deed.powerAt = beastAct.form === element ? beastAct.from : 0;
    },
  };
}

export function BeastAvatar() {
  const active = useGameStore((s) => s.beastFormActive);
  const charging = useGameStore((s) => s.beastCharging);
  const form = useGameStore((s) => s.activeBeastForm);
  const spell = useGameStore((s) => s.activeSpell);
  const element = active && isBeast(form) ? form : null;
  // A bound legendary of this element lends it the colour it burns with (render/legendCrests.js, with the creature chunk).
  const legend = useGameStore((s) => (element ? (s.legendCrest?.(element, [...(s.fieldGuide?.bound ?? [])]) as string | null | undefined) ?? null : null));
  const chargeEl = charging && !active ? elementForSpell(spell) : null;
  const group = useRef<THREE.Group>(null), grows = useRef<THREE.Group>(null), burst = useRef<THREE.Mesh>(null), charge = useRef<THREE.Mesh>(null);
  const clock = useRef({ born: -1, charged: -1 }).current;
  const reader = useMemo(makeReader, []);
  const { camera } = useThree();

  // Where it renders, for a capture that frames it: under paused physics the body and what is drawn of it part ways.
  useEffect(() => {
    if (!element) return undefined;
    useGameStore.setState({ beastGroupRef: group });
    return () => useGameStore.setState({ beastGroupRef: null });
  }, [element]);

  useFrame((state, delta) => {
    const still = isCaptureMode();
    const now = state.clock.elapsedTime;
    if (charge.current && chargeEl) {
      if (clock.charged < 0) clock.charged = now;
      const glow = chargeGlow(still ? 1 : Math.min(1, (now - clock.charged) / ANTICIPATION_SEC));
      charge.current.scale.setScalar(glow.scale);
      (charge.current.material as THREE.Material).opacity = CHARGE_OPACITY * (0.35 + 0.65 * glow.intensity);
    } else clock.charged = -1;

    const g = group.current;
    if (!element || !g || !grows.current) { clock.born = -1; return; }
    const ms = performance.now();
    if (clock.born < 0) { clock.born = now; reader.born(ms); }
    const yaw = camera.rotation.y;
    g.rotation.y = yaw + Math.PI; // the camera looks down -Z, the beast faces +Z
    g.getWorldPosition(_feet);
    reader.step(_feet, yaw, realDelta(delta), ms, element);
    const age = still ? MORPH_SEC + 1 : now - clock.born;
    grows.current.scale.setScalar(morphEntrance(age).scale);
    const b = burst.current;
    if (b) {
      const f = burstFlash(still ? BURST_SEC + 1 : age);
      b.visible = f.active && !followHoldsView();
      if (f.active) { b.scale.setScalar(f.scale); (b.material as THREE.Material).opacity = f.opacity; }
    }
  });

  return (
    <group>
      {chargeEl && (
        <mesh ref={charge} position={[0, FEET_OFFSET + 1, 0]} renderOrder={3}>
          <sphereGeometry args={[0.22, 14, 14]} />
          <meshBasicMaterial color={ELEMENT_COLOR[chargeEl as keyof typeof ELEMENT_COLOR].glow} opacity={CHARGE_OPACITY} {...additive} />
          <mesh>
            <sphereGeometry args={[0.1, 10, 10]} />
            <meshBasicMaterial color="#FFFFFF" {...additive} />
          </mesh>
        </mesh>
      )}
      {element && (
        <group ref={group} position={[0, FEET_OFFSET, 0]}>
          <group ref={grows} position={[0, formLift(element), 0]}>
            <BeastBody element={element} legend={legend} read={() => reader.out} seen={(cam) => !!group.current && !fromWithin(group.current, cam, BEASTS[element].reach)} />
            <mesh ref={burst} position={BEASTS[element].heart as unknown as THREE.Vector3Tuple} renderOrder={4} visible={false}>
              <sphereGeometry args={[0.8, 16, 16]} />
              <meshBasicMaterial color={ELEMENT_COLOR[element].core} {...additive} />
            </mesh>
            <PooledLight color={ELEMENT_COLOR[element].glow} intensity={5} distance={7} decay={2} position={BEASTS[element].heart as unknown as THREE.Vector3Tuple} lightsHands={false} />
          </group>
        </group>
      )}
    </group>
  );
}
