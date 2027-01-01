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
import type { Triple } from '../types/place.ts';

const _hue = new THREE.Color();
const tintOf = (el: keyof typeof ELEMENT_COLOR): Triple | undefined => { const { r, g, b } = _hue.set(ELEMENT_COLOR[el].glow); return el === 'fire' ? undefined : [r, g, b]; };
type Fire = ReturnType<typeof makeFire>;
/** One frame of the fire drawn in: from a ring about the feet at (x, y, z), up and round and into the chest. */
function drawnIn(fire: Fire, { x, y, z }: THREE.Vector3, tint: Triple | undefined, dt: number, k: number) {
  for (let n = Math.random() + dt * (110 + 120 * k); n >= 1; n--) {
    const a = Math.random() * 6.283, r = 1.5 + Math.random() * 0.9, c = Math.cos(a), s = Math.sin(a), h = Math.random() * 2.1, v = 5 + Math.random() * 2;
    fire.spark(x + c * r, y + h, z + s * r, (-c * 0.75 - s * 0.9) * v, (1.1 - h) * 3, (-s * 0.75 + c * 0.9) * v, 0.7 + 0.3 * k, 0.34, 'flame', 1.5, tint);
    if (Math.random() < 0.6) fire.spark(x + c * r, y + h, z + s * r, -c * v, 2, -s * v, 0.07, 0.35, 'ember', 3, tint);
  }
}
/** And let go: a ring of it along the ground, a crown of it over them, sparks and the dust of where they stood. `k`, how much of it. */
function letGo(fire: Fire, { x, y, z }: THREE.Vector3, tint: Triple | undefined, k: number) {
  for (let i = 0; i < 26 * k; i++) {
    const a = (i + Math.random() * 0.7) / (26 * k) * 6.283, c = Math.cos(a), s = Math.sin(a), v = (7.5 + Math.random() * 3) * k;
    fire.spark(x + c * 0.7, y + 0.35, z + s * 0.7, c * v, 0.5, s * v, 1.5, 0.55, 'flame', 2.5, tint);
    if (i % 2) fire.spark(x + c * 1.2, y + 0.25, z + s * 1.2, c * v * 0.7, 0.8, s * v * 0.7, 2.2, 1.1, 'dust', 0.3);
  }
  fire.burst(x, y + 0.9, z, 16 * k, 6.5, 1.5, 0.5, 'flame', 2, tint);
  fire.burst(x, y + 1, z, 30 * k, 9, 0.11, 1, 'ember', -8, tint);
}

/** One frame of the fallen made again by the light they rise at, which stands at (lx, lz): its fire runs to them low over the ground and goes up round them. `left`, how much is still to come. */
function madeAgain(fire: Fire, { x, y, z }: THREE.Vector3, lx: number, lz: number, dt: number, left: number) {
  const dx = x - lx, dz = z - lz, far = Math.hypot(dx, dz), c = dx / (far || 1), s = dz / (far || 1), from = Math.min(far, 9), T = 0.5;
  for (let n = Math.random() + dt * 170 * left; n >= 1; n--) {
    const u = Math.random(), side = (Math.random() - 0.5) * 0.7, back = from * u, v = (back / T) * 1.25;
    fire.spark(x - c * back - s * side, y + 0.25 + Math.random() * 0.9, z - s * back + c * side, c * v, (Math.random() - 0.3) * 1.2, s * v, 0.08, T, 'ember', 1, FIRELIGHT);
    if (Math.random() < 0.16) fire.spark(x - c * back, y + 0.16, z - s * back, c * v * 0.9, 0.3, s * v * 0.9, 0.3, 0.3, 'flame', 1.5);
  }
  for (let n = Math.random() + dt * 190 * left; n >= 1; n--) {
    const a = Math.random() * 6.283, ca = Math.cos(a), sa = Math.sin(a), r = 0.55 + Math.random() * 0.25;
    fire.spark(x + ca * r, y + Math.random() * 0.5, z + sa * r, -sa * 1.6, 2.2 + Math.random() * 1.6, ca * 1.6, 0.06 + Math.random() * 0.05, 0.8, 'ember', 0.5, FIRELIGHT);
  }
}
const FIRELIGHT: Triple = [1, 0.62, 0.22], RISES_SEC = 1.6;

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
  const rises = useRef({ sec: RISES_SEC, x: 0, z: 0 }).current;
  useEffect(() => {
    const up = (x = _feet.x, z = _feet.z) => { rises.sec = 0; rises.x = x; rises.z = z; };
    const offs = [on(EVENTS.risen, (_kind, x, z) => { up(x, z); }), on(EVENTS.lifted, (who) => { if (who === me().id) up(); })]; // at a light, or where they lie by a friend's hand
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
      if (deeds.grounded !== false) rises.sec += dt;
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
