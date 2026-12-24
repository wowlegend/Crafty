// held.ts: what is in the player's own hands and in friends', drawn: the great spell gathering, the blade alight, the great blade as it swings.
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { worldNow } from '../../game/worldClock.ts';
import { fightLook, grip } from '../../fight/fightView.ts';
import { getViewmodel } from '../../render/viewmodel.js';
import { heldBlade } from '../../render/heldItems.js';
import { useGameStore } from '../../store/useGameStore.jsx';
import { CAST, LIGHT, type Cast, type Tint } from '../elements.ts';
import { axeAway } from '../../arms/armsWorld.ts';
import { weaponMoves } from '../../game/weapons.ts';
import { players } from '../../net/players.ts';
import { bearer, theirs } from '../mirror.ts';
import type { PlayerId } from '../../net/messages.ts';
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

/** A blade alight: what clings to it, and what streams off it where the body that holds it is drawn. */
function makeLit(looks: Looks) {
  const { mesh, look } = makeSheath(looks), stream = makeStream(looks);
  return {
    stream,
    out() { mesh.visible = stream.on = false; stream.out(); },
    /** `out`: how far its bearer is seen from outside. The blade in a drawn fist points along the hand's +z and is a little longer; the first-person one is the hand's own +y. */
    burn(hand: THREE.Object3D, weapon: string | null | undefined, el: Cast, glow: number, fist: boolean, big: boolean, out: number, now: number) {
      const steel = heldBlade(weapon);
      if (!steel || glow <= 0.01) { this.out(); return; }
      if (mesh.parent !== hand) hand.add(mesh);
      mesh.visible = true;
      const from = steel.edge[0] * 0.8, to = steel.edge[1], k = fist ? 1.15 : 1;
      look.uTime.value = now / 1000 % 600;
      look.uTint.value.set(LIGHT[el].glow);
      look.uCore.value.set(LIGHT[el].core);
      look.uHow.value.set(glow, CAST.indexOf(el));
      mesh.rotation.x = fist ? Math.PI / 2 : 0;
      mesh.position.set(0, fist ? 0 : from, fist ? from * k : 0);
      // Wider seen from behind, where the blade is a tenth of the picture. Upright and still, a burning one has its fire along it, where the sheet that
      // streams off it is seen edge on.
      const long = (to - from) * (big ? 1.75 : 1.22);
      const wide = el === 'fire' && fist ? (0.18 + 0.14 * Math.abs(_p.set(0, 0, 1).transformDirection(hand.matrixWorld).y)) * (big ? 1.5 : 1)
        : (el === 'fire' ? 0.3 : 0.2) * (big ? 1.7 : 1) * (1 + 0.6 * out);
      mesh.scale.set(wide * k, long * k, wide * k);
      if (!fist) { stream.on = false; stream.out(); return; }
      stream.look.uTime.value = look.uTime.value;
      stream.look.uTint.value.copy(look.uTint.value);
      stream.look.uCore.value.copy(look.uCore.value);
      stream.look.uHow.value.copy(look.uHow.value);
      stream.on = true;
      stream.from = from * k;
      stream.to = (to + (big ? 0.5 : 0.05)) * k;
      stream.size = big ? 1.5 : 1;
      stream.rises = RISES[el] * (0.4 + 0.6 * out);
      stream.long = LONG_EYES + (LONG_AGO - LONG_EYES) * out;
    },
    dispose() { mesh.removeFromParent(); mesh.geometry.dispose(); look.dispose(); stream.dispose(); },
  };
}

/** Draws them; called each frame between the fx's own step and its send. */
export function useHeldPowers(looks: Looks) {
  const own = useMemo(() => makeLit(looks), [looks]), friends = useMemo(() => new Map<PlayerId, ReturnType<typeof makeLit>>(), [looks]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const posed = grip.posed = (hand, dt, who) => { const s = (who === undefined ? own : friends.get(who))?.stream; if (s?.on) s.burn(hand, dt); };
    return () => { if (grip.posed === posed) grip.posed = null; own.dispose(); for (const f of friends.values()) f.dispose(); friends.clear(); };
  }, [own, friends]);

  return (fx: Fx, dt: number) => {
    const now = worldNow();
    if (own.stream.mesh.parent !== fx.group) fx.group.add(own.stream.mesh);
    // ---- the blade in the hand
    // In the hero's own fist where the body is drawn, else in the first-person hand.
    const g = bladeGlow(), arm = grip.R ?? getViewmodel().hands.getObjectByName('hand-right-anchor')?.children.find((c: THREE.Object3D) => c.userData.rest) as THREE.Object3D | undefined;
    const weapon = useGameStore.getState().equipment?.weapon;
    if (arm && g.el) own.burn(arm, axeAway(weaponMoves(weapon).name) ? null : weapon, g.el, g.glow, !!grip.R, woken('blade'), fightLook.out, now); else own.out();
    // ---- and in friends': one each, for as long as they are in the world.
    for (const [id, { hand, weapon }] of grip.theirs) {
      let f = friends.get(id);
      if (!f) { friends.set(id, f = makeLit(looks)); fx.group.add(f.stream.mesh); }
      const lit = theirs.get(id)?.lit;
      if (lit) f.burn(hand, weapon, lit.el, lit.glow * Math.min(1, (now - lit.since) / 160), true, false, 1, now); else f.out();
    }
    for (const [id, f] of friends) if (!grip.theirs.has(id)) { f.out(); if (!players().some((p) => p.id === id)) { f.dispose(); friends.delete(id); } }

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

/** What burns, or freezes, or crackles off a blade seen from outside: a sheet fast to the steel and torn at its far edge, `ROWS` along the blade by `COLS` away. */
const ROWS = 9, COLS = 18;
/** How long ago the blade was where the sheet's far edge is, s: seen from behind, and through the hero's own eyes, which it must not fill. */
const LONG_AGO = 0.11, LONG_EYES = 0.045;
/** How high it has risen by then, m: cold sinks. */
const RISES: Readonly<Record<Cast, number>> = { fire: 0.36, frost: -0.2, storm: 0.08, void: 0.14 };
/** Where the blade's two ends were, and how long ago. */
type Past = { foot: THREE.Vector3; tip: THREE.Vector3; ago: number };

/** The curve from `b` to `c`, `w` of the way, that came by `a` and goes on to `d`. */
function through(out: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, w: number) {
  const of = (p: number, q: number, r: number, s: number) => q + 0.5 * w * (r - p + w * (2 * p - 5 * q + 4 * r - s + w * (3 * (q - r) + s - p)));
  return out.set(of(a.x, b.x, c.x, d.x), of(a.y, b.y, c.y, d.y), of(a.z, b.z, c.z, d.z));
}

/** It goes up from a blade held still and streams behind one that swings, along the way the blade came. Tongues set along it stood like the teeth of a saw. */
export function makeStream(looks: Looks) {
  const pos = new THREE.BufferAttribute(new Float32Array(ROWS * COLS * 3), 3), way = new THREE.BufferAttribute(new Float32Array(ROWS * COLS * 4), 4), at: number[] = [], index: number[] = [];
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    at.push(c / (COLS - 1), r / (ROWS - 1));
    if (r && c) { const o = r * COLS + c; index.push(o, o - 1, o - COLS, o - 1, o - COLS - 1, o - COLS); }
  }
  const g = new THREE.BufferGeometry().setAttribute('position', pos).setAttribute('aWay', way).setAttribute('uv', new THREE.Float32BufferAttribute(at, 2)).setIndex(index);
  const look = looks.stream(), mesh = new THREE.Mesh(g, look), past: Past[] = [], a = new THREE.Vector3(), foot = new THREE.Vector3(), tip = new THREE.Vector3();
  const sheet = Array.from({ length: COLS }, () => ({ mid: new THREE.Vector3(), along: new THREE.Vector3(), tip: new THREE.Vector3(), pace: 0 })), side = new THREE.Vector3();
  mesh.name = 'powers-stream';
  mesh.frustumCulled = false;
  mesh.renderOrder = 13;
  g.setDrawRange(0, 3); // a triangle of nothing is always drawn, so its shader is ready before the first blade is lit
  return {
    mesh, look,
    /** Whether the blade is alight. It is held along the hand's +z, `from` to `to`; what comes off it is `size` as great as a common one's and `rises` so far. */
    on: false, from: 0, to: 1, size: 1, rises: 0, long: LONG_AGO,
    out() {
      if (!past.length) return;
      past.length = 0;
      (pos.array as Float32Array).fill(0); // the three that are still drawn are the corner by the guard
      pos.needsUpdate = true;
      g.setDrawRange(0, 3);
    },
    burn(hand: THREE.Object3D, dt: number) {
      const { from, to, size, rises, long } = this;
      hand.updateWorldMatrix(true, false);
      if (dt > 0 || !past.length) {
        for (const p of past) p.ago += dt;
        // Two that are older than the far edge are kept, to measure from.
        const last = past.findIndex((p) => p.ago > long), spare = last >= 0 && past.length > last + 2 ? past.pop()! : { foot: new THREE.Vector3(), tip: new THREE.Vector3(), ago: 0 };
        spare.foot.set(0, 0, from).applyMatrix4(hand.matrixWorld);
        spare.tip.set(0, 0, to).applyMatrix4(hand.matrixWorld);
        spare.ago = 0;
        // One that is suddenly elsewhere was carried there: nothing streams between.
        if (past.length && past[0].foot.distanceToSquared(spare.foot) > 16) past.length = 0;
        past.unshift(spare);
      }
      const steel = past[0].foot.distanceTo(past[0].tip);
      for (let c = 0, k = 0; c < COLS; c++) {
        const u = c / (COLS - 1), ago = u * long;
        while (k < past.length - 2 && past[k + 1].ago < ago) k++;
        const n = past[k], o = past[Math.min(k + 1, past.length - 1)], w = o.ago > n.ago ? Math.min(1, (ago - n.ago) / (o.ago - n.ago)) : 0;
        // Between two frames the blade went round, not straight across: a curve through where it was, as long all the way as it is.
        const m = past[Math.max(0, k - 1)], q = past[Math.min(k + 2, past.length - 1)];
        through(foot, m.foot, n.foot, o.foot, q.foot, w);
        through(tip, m.tip, n.tip, o.tip, q.tip, w).sub(foot).setLength(steel).add(foot);
        for (let r = 0; r < ROWS; r++) {
          const t = r / (ROWS - 1);
          a.lerpVectors(foot, tip, t);
          pos.setXYZ(r * COLS + c, a.x, a.y + (rises * u * (1.15 - 0.45 * t) - 0.03) * size, a.z);
        }
        const s = sheet[c];
        s.tip.copy(tip);
        s.along.subVectors(tip, foot);
        s.mid.lerpVectors(foot, tip, 0.5).y += rises * u * 0.92 * size;
      }
      // Where a swung blade turned back the sheet is folded, and where it bends away from the eye it is seen edge on: cut off as if by scissors. It is
      // thrown by the blade's speed, so it is thin where the blade was slow, and each corner says which way it faces for the look to thin it by.
      let most = 0; // and so it stays for a blade that has not moved: on its first frame, or held still
      for (let c = 0; c < COLS; c++) {
        const b = sheet[Math.max(0, c - 1)], d = sheet[Math.min(COLS - 1, c + 1)];
        most = Math.max(most, sheet[c].pace = b.tip.distanceTo(d.tip) / (long * (c && c < COLS - 1 ? 2 : 1) / (COLS - 1)));
      }
      const swung = THREE.MathUtils.smoothstep(most, 3, 9);
      for (let c = 0; c < COLS; c++) {
        const s = sheet[c], slant = side.subVectors(sheet[Math.min(COLS - 1, c + 1)].mid, sheet[Math.max(0, c - 1)].mid).cross(s.along).length();
        if (slant > 1e-6) side.divideScalar(slant); else side.set(0, 1, 0);
        const thick = slant > 1e-6 ? 1 - swung * (1 - THREE.MathUtils.smoothstep(s.pace / (most || 1), 0.12, 0.75)) : 0;
        for (let r = 0; r < ROWS; r++) way.setXYZW(r * COLS + c, side.x, side.y, side.z, thick);
      }
      pos.needsUpdate = way.needsUpdate = true;
      g.setDrawRange(0, Infinity);
    },
    dispose() { mesh.removeFromParent(); g.dispose(); look.dispose(); },
  };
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
