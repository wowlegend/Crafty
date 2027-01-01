// BeastAvatar.tsx: the beast its player has become, mounted at the player's body (player/Player.tsx), and the two beats of the
// change (game/beastMorph.ts): while the roar is held the hero turns to light and the element's own fire is drawn into them from all round; then it
// bursts out along the ground, and the beast stands in it, light itself until it settles. The body itself is render/BeastBody.tsx.
import { useEffect, useMemo, useRef } from 'react';
import { createPortal, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameStore } from '../store/useGameStore';
import { BeastBody, type BeastRead } from './BeastBody.tsx';
import { BEASTS, ELEMENT_COLOR, EYE_LOCAL_Y, FEET_OFFSET, FIRST_PERSON_M, formLift, isBeast } from './beastForms.ts';
import { followHoldsView } from './followView.js';
import { elementForSpell } from '../game/beasts.js';
import { beastAct } from '../game/beastAct.ts';
import { EVENTS, on } from '../game/eventBus.ts';
import { mayLight } from '../game/flashes.ts';
import { deeds } from '../game/playerDeeds.js';
import { realDelta, worldDelta } from '../game/worldClock.js';
import { PooledLight } from './lightPool.jsx';
import { ANTICIPATION_SEC } from '../game/beastTransform.js';
import { bornLight, changing, chargeLight, morphEntrance } from '../game/beastMorph.ts';
import { me } from '../net/players.ts';
import { makeFire, PuffFire } from './puffFire.tsx';
import { drawnIn, letGo, madeAgain, RISES_SEC, tintOf } from './changeFire.ts';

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

/** What the player is doing, for their beast: read off their body and their deeds each frame. */
function makeReader() {
  let litAt = -Infinity; // when its last wound whitened it
  const deed = { speed: 0, ahead: 1, vy: 0, grounded: true, bornAt: 0, strikeAt: 0, hurtAt: 0, powerAt: 0 };
  const out: BeastRead = { deed, side: 0, flash: 0, light: 0, colour: '#ffffff' };
  const m = { x: NaN, y: 0, z: 0, vx: 0, vz: 0, swings: deeds.swings, health: NaN }; // NaN: nothing is less than it, so the first look at either tells no blow and no leap
  return {
    out,
    born(now: number) { deed.bornAt = now; deed.strikeAt = 0; deed.hurtAt = 0; m.swings = deeds.swings; m.health = NaN; m.x = NaN; },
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
      if (health < m.health - 0.5) { deed.hurtAt = now; if (mayLight('great')) litAt = now; }
      m.health = health;
      out.flash = Math.max(0, 1 - (now - litAt) / 160) * 0.6;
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
  const here = useRef<THREE.Group>(null), group = useRef<THREE.Group>(null), grows = useRef<THREE.Group>(null);
  const clock = useRef({ born: -1, charged: -1, was: null as keyof typeof ELEMENT_COLOR | null }).current, fire = useMemo(() => makeFire(320), []);
  const rises = useRef({ sec: RISES_SEC, x: 0, z: 0, /** There is land under them, or there was all along. */ stood: true }).current;
  useEffect(() => {
    const up = (stood: boolean, x: number, z: number) => { Object.assign(rises, { sec: 0, stood, x, z }); };
    const offs = [on(EVENTS.risen, (_kind, x, z) => { up(false, x, z); }), on(EVENTS.lifted, (who) => { if (who === me().id) up(true, _feet.x, _feet.z); })]; // at a light, where the land may be still to come, or where they lie by a friend's hand
    return () => { for (const off of offs) off(); };
  }, [rises]);
  useEffect(() => () => { changing.light = 0; }, []);
  const reader = useMemo(makeReader, []);
  const { camera, scene } = useThree();

  useFrame((state, delta) => {
    const now = state.clock.elapsedTime, real = realDelta(delta);
    here.current?.getWorldPosition(_feet);
    if (chargeEl) {
      if (clock.charged < 0) clock.charged = now;
      const k = Math.min(1, (now - clock.charged) / ANTICIPATION_SEC);
      changing.colour = ELEMENT_COLOR[chargeEl as keyof typeof ELEMENT_COLOR].glow; changing.light = chargeLight(k);
      const dt = worldDelta(delta);
      if (dt > 0) drawnIn(fire, _feet, tintOf(chargeEl as keyof typeof ELEMENT_COLOR), dt, k);
    } else { clock.charged = -1; changing.light = Math.max(0, changing.light - real * 5); }
    // Whoever fell stands up out of the fire's own light.
    if (rises.sec < RISES_SEC) {
      const dt = worldDelta(delta), left = 1 - rises.sec / RISES_SEC;
      rises.stood ||= deeds.grounded;
      if (rises.stood) rises.sec += dt;
      changing.colour = '#FFB648'; changing.light = Math.min(1, left ** 1.4 * 1.5);
      if (dt > 0) madeAgain(fire, _feet, rises.x, rises.z, dt, left);
    }
    if (clock.was && !element) letGo(fire, _feet, tintOf(clock.was), 0.55); // themselves again
    clock.was = element;

    const g = group.current;
    if (!element || !g || !grows.current) { clock.born = -1; return; }
    const ms = performance.now();
    if (clock.born < 0) { clock.born = now; reader.born(ms); letGo(fire, _feet, tintOf(element), 1); }
    const yaw = camera.rotation.y;
    g.rotation.y = yaw + Math.PI; // the camera looks down -Z, the beast faces +Z
    g.getWorldPosition(_feet);
    reader.step(_feet, yaw, real, ms, element);
    const age = now - clock.born;
    grows.current.scale.setScalar(morphEntrance(age));
    reader.out.light = bornLight(age); reader.out.colour = ELEMENT_COLOR[element].glow;
  });

  return (
    <group>
      <group ref={here} position={[0, FEET_OFFSET, 0]} />
      {/* In the world and not on the player: what has left the hand does not turn with it. */}
      {createPortal(<PuffFire fire={fire} />, scene)}
      {element && (
        <group ref={group} name="beast" position={[0, FEET_OFFSET, 0]}>
          <group ref={grows} position={[0, formLift(element), 0]}>
            <BeastBody own element={element} legend={legend} read={() => reader.out} seen={(cam) => !!group.current && !fromWithin(group.current, cam, BEASTS[element].reach)} />
            <PooledLight color={ELEMENT_COLOR[element].glow} intensity={5} distance={7} decay={2} position={BEASTS[element].heart as unknown as THREE.Vector3Tuple} lightsHands={false} />
          </group>
        </group>
      )}
    </group>
  );
}
