// held.ts: what is in the player's own hands and in friends', drawn: the great spell gathering, the blade alight, the great blade as it swings.
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { worldNow } from '../../game/worldClock.ts';
import { fightLook, grip } from '../../fight/fightView.ts';
import { getViewmodel } from '../../render/viewmodel.js';
import { heldBlade } from '../../render/heldItems.js';
import { useGameStore } from '../../store/useGameStore.jsx';
import { CAST, LIGHT, type Cast, type Tint } from '../elements.ts';
import { bearer, theirs } from '../mirror.ts';
import type { Point } from '../../types/place.ts';
import { bladeGlow } from '../caster.ts';
import { woken } from '../build.ts';
import { GREAT_MS, great } from '../runes/steel.ts';
import { eye } from '../eye.ts';
import { breath, breaths } from '../titan.ts';
import { held, playerBody } from '../spells.ts';
import type { Fx } from './draw.ts';
import { MOTE, RING, type Looks } from './looks.ts';

type RGB = [number, number, number];
const rgb = (hex: string): RGB => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
const TINT = Object.fromEntries((Object.keys(LIGHT) as Tint[]).map((k) => [k, { core: rgb(LIGHT[k].core), glow: rgb(LIGHT[k].glow) }])) as Record<Tint, { core: RGB; glow: RGB }>;
const _r = new THREE.Vector3(), _p = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);

/** The element about the blade in the hand: three planes through it, a metre long and one wide until it is sized. */
function makeSheath(looks: Looks) {
  const pos: number[] = [], uv: number[] = [], index: number[] = [];
  for (const [ax, az] of [[1, 0], [0.5, 0.87], [-0.5, 0.87]]) {
    const o = pos.length / 3;
    pos.push(-ax / 2, 0, -az / 2, ax / 2, 0, az / 2, -ax / 2, 1, -az / 2, ax / 2, 1, az / 2);
    uv.push(0, 0, 1, 0, 0, 1, 1, 1);
    index.push(o, o + 1, o + 2, o + 2, o + 1, o + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  const look = looks.blade(), mesh = new THREE.Mesh(g, look);
  mesh.name = 'powers-sheath';
  mesh.frustumCulled = false;
  mesh.visible = false;
  return { mesh, look };
}

/** Draws them; called each frame between the fx's own step and its send. */
export function useHeldPowers(looks: Looks) {
  const kit = useMemo(() => ({ ...makeSheath(looks), on: null as THREE.Object3D | null, tongues: [] as THREE.Vector3[] }), [looks]);
  useEffect(() => () => { kit.mesh.removeFromParent(); kit.mesh.geometry.dispose(); kit.look.dispose(); }, [kit]);

  return (fx: Fx, dt: number) => {
    const now = worldNow();
    // ---- the blade in the hand
    // In the hero's own fist where the body is drawn, else in the first-person hand.
    const g = bladeGlow(), arm = grip.R ?? getViewmodel().hands.getObjectByName('hand-right-anchor')?.children.find((c: THREE.Object3D) => c.userData.rest) as THREE.Object3D | undefined;
    if (arm && kit.on !== arm) { kit.on = arm; arm.add(kit.mesh); }
    const steel = heldBlade(useGameStore.getState().equipment?.weapon);
    kit.mesh.visible = !!arm && !!steel && !!g.el && g.glow > 0.01;
    if (kit.mesh.visible && g.el && steel) {
      const big = woken('blade'), from = steel.edge[0] * 0.8, to = steel.edge[1];
      kit.look.uTime.value = now / 1000 % 600;
      kit.look.uTint.value.set(LIGHT[g.el].glow);
      kit.look.uCore.value.set(LIGHT[g.el].core);
      kit.look.uHow.value.set(g.glow, CAST.indexOf(g.el));
      // The fist's blade points along its +z and is a little longer; the first-person one is the hand's own +y.
      const k = grip.R ? 1.15 : 1;
      kit.mesh.rotation.x = grip.R ? Math.PI / 2 : 0;
      kit.mesh.position.set(0, grip.R ? 0 : from, grip.R ? from * k : 0);
      // Wider seen from behind, where the blade is a tenth of the picture.
      const long = (to - from) * (big ? 1.75 : 1.22), burns = g.el === 'fire' && !!grip.R;
      const wide = burns ? 0.2 * (big ? 1.5 : 1) : (g.el === 'fire' ? 0.3 : 0.2) * (big ? 1.7 : 1) * (1 + 0.6 * fightLook.out);
      kit.mesh.scale.set(wide * k, long * k, wide * k);
      if (burns) licks(fx, kit.tongues, grip.R!, from * k, (to + (big ? 0.5 : 0.05)) * k, g.glow, big ? 1.5 : 1, dt); else kit.tongues.length = 0;
    }

    for (const b of breaths) fx.pour(b.from, b.dir, dt, 3);
    breaths.length = 0;
    if (breath.on) fx.pour(breath.from, breath.dir, dt, 3, breath.lands);

    // ---- the great spell in the hand, and the great blade as it swings
    if (held.el) gathers(fx, held.el, held.own, now - held.from, eye.hand, eye.dir, playerBody()?.translation() ?? null, held.to, now, dt);
    if (great.el && !swings(fx, great, playerBody()?.translation() ?? null, now, dt)) great.el = null;
    // ---- and friends'
    for (const [id, w] of theirs) {
      if (!w.held && !w.great) continue;
      const at = bearer(id);
      if (at && w.held) gathers(fx, w.held.el, w.held.own, now - w.held.from, at.hand, at.dir, at.body, null, now, dt);
      if (w.great && !swings(fx, w.great, at?.body ?? null, now, dt)) w.great = null;
    }
  };
}

const TONGUES = 7;
/** Fire on a blade seen from outside goes up from it and not along it, and in a swing runs together and trails. `was`: where each tongue's foot was. */
function licks(fx: Fx, was: THREE.Vector3[], hand: THREE.Object3D, from: number, to: number, glow: number, size: number, dt: number) {
  const lens = useGameStore.getState().gameCamera?.position;
  if (!lens) return;
  hand.updateWorldMatrix(true, false);
  for (let i = 0; i < TONGUES; i++) {
    const t = (i + 0.5 + 0.3 * Math.sin(i * 7.7)) / TONGUES, s = (Math.sin(i * 12.99) * 0.5 + 0.5) * 0.5 + 0.75;
    _p.set(0, 0, from + (to - from) * t).applyMatrix4(hand.matrixWorld);
    const w = was[i] ??= _p.clone(), x = lens.x - _p.x, z = lens.z - _p.z, far = Math.hypot(x, z) || 1;
    // How fast its foot goes across the picture: its top is left behind that far.
    const lean = dt > 0 ? Math.max(-0.24, Math.min(0.24, (-((_p.x - w.x) * z - (_p.z - w.z) * x) / far / dt) * 0.03)) : 0, fast = dt > 0 ? Math.min(1, w.distanceTo(_p) / dt / 14) : 0;
    w.copy(_p);
    fx.flame(_p.x, _p.y - 0.07 * size, _p.z, (0.21 * s + 0.2 * fast) * size, (0.4 - 0.12 * t) * s * (1 - 0.4 * fast) * size, glow * (1 - 0.25 * fast), i * 0.37 + 0.1, 'fire', lean);
  }
}

/** The great spell of `el`, `age` ms in the hand at `hand` of the body at `b`; `to` where its bolt would strike. When it is not its `own`, a rune comes in
 *  its place, and only its light gathers. */
function gathers(fx: Fx, el: Cast, own: boolean, age: number, hand: THREE.Vector3, dir: THREE.Vector3, b: Point | null, to: Point | null, now: number, dt: number) {
  const u = Math.min(1, age / 350), c = TINT[el];
  _r.crossVectors(dir, UP).normalize();
  _p.copy(hand).addScaledVector(dir, 0.15);
  if (el === 'fire' && own) { fx.pour(_p, dir, dt); return; }
  if (Math.random() < dt * 60) {
    const a = Math.random() * 6.283, R = 0.3 + 0.35 * Math.random();
    const x = _p.x + (_r.x * Math.cos(a)) * R, y = _p.y + Math.sin(a) * R, z = _p.z + (_r.z * Math.cos(a)) * R;
    fx.mote(el === 'frost' ? MOTE.flake : MOTE.spark, x, y, z, (_p.x - x) * 4, (_p.y - y) * 4, (_p.z - z) * 4, Math.random() < 0.5 ? c.core : c.glow, 0.02 + 0.02 * Math.random(), 0.24, 0, 0, 0.12);
  }
  fx.mote(MOTE.glow, _p.x, _p.y, _p.z, 0, 0, 0, c.glow, 0.16 * u + 0.05, 0.05);
  if (el === 'storm') {
    for (let i = 0; i < 2; i++) { const a = Math.random() * 6.283; fx.lightning(_p.x, _p.y, _p.z, _p.x + _r.x * Math.cos(a) * 0.35, _p.y + Math.sin(a) * 0.35, _p.z + _r.z * Math.cos(a) * 0.35, 0.02, 0.9, Math.random(), c.glow, 0, 0.3); }
    if (to) {
      // Where the bolt will strike.
      fx.ring(to, 1.5, 0.25 + ((now / 900) % 1) * 0.55, c.glow, RING.pull, 0.3);
      fx.ring(to, 1.1, 0.42, c.glow, RING.crackle, Math.floor(now / 90) * 0.137 % 1);
    }
  } else if (el === 'frost' && own && b) {
    const flat = Math.hypot(dir.x, dir.z) || 1;
    for (let i = 0; i < 4; i++) fx.ring({ x: b.x + dir.x / flat * (2.6 + i * 2.6), y: b.y - 0.88, z: b.z + dir.z / flat * (2.6 + i * 2.6) }, 1.05, 0.3 + ((now / 1100 + i * 0.2) % 1) * 0.5, c.glow, RING.frost, i * 0.21);
  }
}

/** The great blade round the body at `b`; false once it is over. */
function swings(fx: Fx, g: { el: Tint | null; at: number; side: 1 | -1; dir: THREE.Vector3; reach: number; over: number }, b: Point | null, now: number, dt: number) {
  const u = (now - g.at) / GREAT_MS;
  if (u >= 1.5 || !g.el) return false;
  const c = TINT[g.el];
  if (b) fx.sweep({ x: b.x, y: b.y - 0.1 + g.over, z: b.z }, g.dir, g.side, Math.min(1, u * 1.15), u > 1 ? 1 - (u - 1) * 2 : 1, g.reach, g.el, c.glow, c.core, dt);
  return true;
}
