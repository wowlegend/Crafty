// MobHazardSystem.tsx: steps the monsters' hazards (the rules are game/mobHazards.ts), hands their hits to the store and
// draws them: the marks draped on the ground (one mesh), their fire, smoke and dust (one instanced quad), the stones a
// slam throws, and the light a fire lays on the land. Everything is pooled, nothing re-renders, and an idle world draws none of it.
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useRapier } from '@react-three/rapier';
import * as THREE from 'three';
import { useGameStore } from '../store/useGameStore.jsx';
import { GameMethods } from '../GameMethods.ts';
import type { VoiceName } from '../audio/voiceNames.ts';
import { mobsQuery } from '../ecs/world.ts';
import { worldDelta, worldNow } from '../game/worldClock.ts';
import { mayLightHere } from '../net/gentle.ts';
import { stance } from '../game/stanceState.js';
import { BODY_OVER_FEET_M, EYE_HEIGHT_M } from '../combat/swingOrigin.ts';
import { hazards, stepHazards, clearHazards, hazardKey, lobAt, LOB_CAP, MARK_CAP, FIRE_CAP } from '../game/mobHazards.ts';
import type { Blocked, Hazard, HazardSink, HazardWorld } from '../game/mobHazards.ts';
import type { FloorAt } from '../game/mobFloor.ts';
import { thud } from '../fight/thuds.ts';
import { makeSegmentProbe } from '../world/segmentProbe.js';
import { groundUnderfoot } from '../world/underfoot.ts';
import { DECAL_LIFT, SHEET_VERTS, sheetIndex, layDisc, layLane } from '../render/groundDrape.ts';
import { makeHazardMarkMaterial, MARK_SLOTS, MARK_LOOK } from '../render/hazardMarkMaterial.ts';
import { lightOnPuffs, makeHazardPuffMaterial, PUFF, puffSheet, thick, writePuffAt } from '../render/hazardPuffMaterial.ts';
import { flungStoneLook } from '../render/flungStone.ts';
import { stone } from '../powers/fx/solids.ts';
import { rockLook, rockShape, trailLook, trailShape } from '../render/molten.ts';
import { makeWarmUp } from '../render/warmUp.ts';
import { debrisLaunch, debrisPose } from '../render/impactGrammar.js';
import { makeLightRequest, registerPooledLight } from '../render/lightPool.jsx';
import type { Point, Triple } from '../types/place.ts';

/** Past this from the player a strike is neither heard nor felt. */
const FAR_M = 70;
const FLASH_MS = 360;
const FADE_MS = 220;
const FIRE_FADE_MS = 800;

// The puffs' pool: each fire's tongues have their own places, and the rest go round in a ring.
const TONGUES = 18;
const RING_AT = FIRE_CAP * TONGUES;
const PUFFS = RING_AT + 340;
const CHIPS = 56;

const FREE = 0, LIVE = 1, FLASH = 2, FADE = 3;

/** Dust, and the stones in it, by what the ground is made of (world/climate.js). */
interface Matter { dust: Triple; stones: readonly string[] }
const GROUND: Readonly<Record<string, Matter>> = Object.freeze({
  grass: { dust: [0.42, 0.34, 0.22], stones: ['#6e6450', '#8b8474', '#5a4a33'] },
  dirt: { dust: [0.42, 0.31, 0.2], stones: ['#6b5239', '#857257', '#544331'] },
  sand: { dust: [0.78, 0.65, 0.42], stones: ['#cdb27c', '#b09566', '#dcc797'] },
  snow: { dust: [0.86, 0.9, 0.96], stones: ['#e8eef6', '#c3cfdd', '#8f98a3'] },
});
const STONE: Matter = { dust: [0.46, 0.45, 0.43], stones: ['#8a8781', '#6d6a66', '#a5a29b'] };

// A cheap stream for where a puff goes: nothing here has to match on two screens.
let seed = 1;
const rnd = () => { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return seed / 0x7fffffff; };

const _p = { x: 0, y: 0, z: 0 };
const _pose = { x: 0, y: 0, z: 0, rx: 0, ry: 0, scale: 0 };
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _at = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();
const NOTHING = new THREE.Matrix4().makeScale(0, 0, 0);
const _way = new THREE.Vector3(), _ahead = new THREE.Vector3(0, 0, 1);

/** The mob of an id, walked and not searched with a closure: this runs each frame a slam is up. */
function mobById(id: number) {
  const list = mobsQuery.entities;
  for (let i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
  return null;
}

type Sheets = THREE.BufferAttribute & { array: Float32Array };
type Debris = ReturnType<typeof debrisLaunch>[number];
/** One sheet of the marks' mesh and what lies on it; `t` is the ms since it was taken or let go. */
/** `glare`: how much of its strike's white light there was room for (game/flashes.ts). */
interface Slot { glare: number; state: number; h: Hazard | null; t: number; fill: number; length: number; seed: number }
interface Chip { d: Debris | null; born: number; life: number; x: number; y: number; z: number; floor: number }
type Chips = THREE.InstancedMesh<THREE.BufferGeometry, THREE.Material>;

/** Everything the system draws with, and the numbers it writes. One of it lives as long as the system is mounted. */
type Stage = ReturnType<typeof makeStage>;
function makeStage() {
  const marks = new THREE.BufferGeometry();
  const place = new THREE.BufferAttribute(new Float32Array(MARK_SLOTS * SHEET_VERTS * 3), 3) as Sheets;
  const cell = new THREE.BufferAttribute(new Float32Array(MARK_SLOTS * SHEET_VERTS * 4), 4) as Sheets;
  for (let v = 0; v < MARK_SLOTS * SHEET_VERTS; v++) cell.array[v * 4 + 3] = Math.floor(v / SHEET_VERTS);
  marks.setAttribute('position', place);
  marks.setAttribute('aCell', cell);
  marks.setIndex(new THREE.BufferAttribute(sheetIndex(MARK_SLOTS), 1));

  const { sheet: puffs, attr } = puffSheet(PUFFS);
  return {
    marks, place, cell, puffs, attr, attrs: Object.values(attr),
    markMat: makeHazardMarkMaterial(), puffMat: makeHazardPuffMaterial(),
    chip: stone(2).scale(1.3, 1.3, 1.3), chipMat: flungStoneLook(),
    slots: Array.from({ length: MARK_SLOTS }, (): Slot => ({ glare: 1, state: FREE, h: null, t: 0, fill: 0, length: 0, seed: 0 })),
    lights: Array.from({ length: MARK_SLOTS }, () => ({ ...makeLightRequest(), anchor: new THREE.Object3D() })),
    chips: Array.from({ length: CHIPS }, (): Chip => ({ d: null, born: 0, life: 0, x: 0, y: 0, z: 0, floor: 0 })),
    chipMesh: null as Chips | null,
    clock: 0, puffsUntil: 0, chipsUntil: 0, nextPuff: 0, nextChip: 0, dirty: false,
  };
}

/** Puff `i` (render/hazardPuffMaterial.ts writePuffAt), born now if nothing else is said. */
function writePuff(
  g: Stage, i: number, what: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, pull: number,
  from: number, to: number, r: number, gr: number, b: number, life: number, born = g.clock,
) {
  writePuffAt(g.attr, i, what, rnd(), x, y, z, vx, vy, vz, pull, from, to, r, gr, b, life, born);
  g.puffsUntil = Math.max(g.puffsUntil, born + life);
  g.dirty = true;
}

/** The next place in the ring, the oldest puff's. */
function next(g: Stage) {
  const i = RING_AT + g.nextPuff;
  g.nextPuff = (g.nextPuff + 1) % (PUFFS - RING_AT);
  return i;
}
/** Puff `i` is gone `left` seconds from now, if not before. */
function cut(g: Stage, i: number, left: number) {
  const o = i * 4 + 3, life = g.attr.aTone.array;
  life[o] = Math.min(life[o], Math.max(0.01, g.clock - g.attr.aFrom.array[o] + left));
  g.dirty = true;
}

/** Give `h` a sheet on the ground, and what stands on it. Its `y` is settled by the rules' first step. */
function take(g: Stage, h: Hazard, floorAt: FloorAt | null) {
  const lo = h.kind === 'fire' ? MARK_CAP : 0, hi = h.kind === 'fire' ? MARK_SLOTS : MARK_CAP;
  let slot = -1;
  for (let i = lo; i < hi; i++) {
    if (g.slots[i].state === FREE) { slot = i; break; }
    if (g.slots[i].state !== LIVE && (slot < 0 || g.slots[i].t > g.slots[slot].t)) slot = i; // one on its way out makes room
  }
  if (slot < 0) return;
  h.slot = slot;
  const s = g.slots[slot];
  Object.assign<Slot, Slot>(s, { glare: 1, state: LIVE, h, t: 0, fill: 0, length: 0, seed: rnd() });
  if (h.kind === 'line') s.length = layLane(g.place.array, g.cell.array, slot, h, floorAt);
  else layDisc(g.place.array, g.cell.array, slot, h, floorAt);
  g.place.addUpdateRange(slot * SHEET_VERTS * 3, SHEET_VERTS * 3);
  g.cell.addUpdateRange(slot * SHEET_VERTS * 4, SHEET_VERTS * 4);
  g.place.needsUpdate = g.cell.needsUpdate = true;
  const born = g.clock - h.age / 1000;
  if (h.kind === 'lob') {
    play('ignite', [h.fx, h.fy, h.fz], 0.8, 14);
  } else if (h.kind === 'fire') {
    const n = Math.min(TONGUES, Math.round(5 + h.r * 5));
    for (let i = 0; i < n; i++) {
      const a = i * 2.4 + s.seed * 6, d = h.r * 0.8 * Math.sqrt((i + 0.3) / n);
      const x = h.x + Math.cos(a) * d, z = h.z + Math.sin(a) * d;
      writePuff(g, (slot - MARK_CAP) * TONGUES + i, PUFF.tongue, x, floorOr(floorAt, x, z, h.y) + DECAL_LIFT - 0.08, z, 0, 0, 0, 0,
        (0.8 + rnd() * 0.75) * (1.2 - 0.55 * (d / h.r)), 0, 1, 1, 1, h.ttlMs / 1000, born);
    }
  }
}

/** The ground at (x, z) beside ground at `y`, or `y` where it is another floor. */
const floorOr = (floorAt: FloorAt | null, x: number, z: number, y: number) => {
  const f = floorAt ? floorAt(x, z, y + 0.3) : null;
  return typeof f === 'number' && Math.abs(f - y) < 2.5 ? f : y;
};

function play(name: VoiceName, at: Triple, rate: number, reach: number) {
  const p = world.feet;
  if (Math.hypot(at[0] - p.x, at[2] - p.z) < FAR_M) useGameStore.getState().playSpatialSound?.(name, at, rate, reach);
}

/** The camera's kick from a blow at `h`, whole inside its ring and gone 18 m past it. */
function kick(h: Hazard, weight: number) {
  const p = world.feet;
  const d = Math.hypot(h.x - p.x, h.z - p.z), near = 1 - Math.max(0, d - h.r) / 18;
  if (near > 0) useGameStore.getState().triggerCameraShake?.(weight * near * near, d > 0.1 ? (p.x - h.x) / d : 0, d > 0.1 ? (p.z - h.z) / d : 0);
}

/** The share of the dust and smoke a slow machine draws: they are the wide, see-through part. */
const air = () => (useGameStore.getState().qualityTier === 'low' ? 0.5 : 1);

/** The blow into the ground: a ring of dust running out over it, stones thrown up, and the thump. */
function strikeLooks(g: Stage, h: Hazard, floorAt: FloorAt | null) {
  const ground = GROUND[groundUnderfoot(h.x, h.y, h.z)] ?? STONE;
  const [r, gr, b] = ground.dust;
  const n = Math.round(Math.min(56, 20 + h.r * 7) * air());
  for (let i = 0; i < n; i++) {
    const a = ((i + rnd() * 0.8) / n) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), d = h.r * (0.4 + rnd() * 0.3);
    const x = h.x + c * d, z = h.z + s * d, tone = 0.8 + rnd() * 0.35, v = h.r * (1.9 + rnd() * 1.1);
    writePuff(g, next(g), thick(0.75 + rnd() * 0.24), x, floorOr(floorAt, x, z, h.y) + 0.3, z, c * v, 0.7 + rnd() * 1.9, s * v, -0.3,
      0.8 + h.r * 0.1, 1.9 + h.r * 0.35, r * tone, gr * tone, b * tone, 0.7 + rnd() * 0.6);
  }
  for (let i = 0; i < 12 * air(); i++) {
    const a = rnd() * 6.283, v = rnd() * h.r * 0.7;
    writePuff(g, next(g), thick(0.85), h.x + Math.cos(a) * 0.4, h.y + 0.3, h.z + Math.sin(a) * 0.4, Math.cos(a) * v, 3 + rnd() * 4.5, Math.sin(a) * v, -2.5,
      0.9, 2 + h.r * 0.35, r * 0.85, gr * 0.85, b * 0.85, 0.9 + rnd() * 0.6);
  }
  throwChips(g, h, Math.min(26, Math.round(8 + h.r * 3)), ground.stones, floorAt);
  thud({ at: { x: h.x, y: h.y, z: h.z }, weight: 0, rolls: h.r * 0.8 });
  play('slam', [h.x, h.y + 0.5, h.z], Math.max(0.6, 0.95 - h.r * 0.06), 16 + h.r * 3);
  kick(h, Math.min(1.7, 0.75 + h.r * 0.16));
}

function throwChips(g: Stage, h: Hazard, count: number, colors: readonly string[], floorAt: FloorAt | null) {
  const launch = debrisLaunch(rnd, { count, colors, size: [0.09, 0.26], speed: [4, 7 + h.r * 0.7], ms: 1500 });
  for (const d of launch) {
    const i = g.nextChip;
    g.nextChip = (i + 1) % CHIPS;
    const a = Math.atan2(d.vz, d.vx), out = h.r * (0.2 + rnd() * 0.6);
    const x = h.x + Math.cos(a) * out, z = h.z + Math.sin(a) * out, floor = floorOr(floorAt, x, z, h.y);
    Object.assign(g.chips[i], { d, born: g.clock, life: d.ms / 1000, x, y: floor + 0.1, z, floor });
    g.chipMesh?.setColorAt(i, _c.set(colors[d.color]));
    g.chipsUntil = Math.max(g.chipsUntil, g.clock + d.ms / 1000);
  }
  if (g.chipMesh?.instanceColor) g.chipMesh.instanceColor.needsUpdate = true;
}

/** The burst of a lob at (x, y, z): flame thrown out, embers, a gulp of smoke. */
function burstLooks(g: Stage, h: Hazard, x: number, y: number, z: number) {
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * 6.283 + rnd() * 0.4, v = h.r * (1.2 + rnd() * 1.5);
    writePuff(g, next(g), PUFF.jet, x, y + 0.35, z, Math.cos(a) * v, 0.8 + rnd() * 3.2, Math.sin(a) * v, 1.2, 0.6, 1.3 + h.r * 0.25, 1, 0, 0, 0.5 + rnd() * 0.35);
  }
  for (let i = 0; i < 5 * air(); i++) writePuff(g, next(g), thick(0.5), x, y + 0.6, z, (rnd() - 0.5) * 2.5, 1.5 + rnd() * 2, (rnd() - 0.5) * 2.5, 0.8, 0.8, 2.4, 0.1, 0.09, 0.085, 1.2 + rnd() * 0.7);
  embers(g, x, y + 0.4, z, 18, 5.5);
  play('magicExplosion', [x, y + 0.5, z], 0.85, 20);
  kick(h, 0.9);
}

function embers(g: Stage, x: number, y: number, z: number, n: number, v: number) {
  for (let i = 0; i < n; i++) {
    const a = rnd() * 6.283, flat = rnd() * v;
    writePuff(g, next(g), PUFF.ember, x, y, z, Math.cos(a) * flat, 1.5 + rnd() * v, Math.sin(a) * flat, -6, 0.07 + rnd() * 0.07, 0.03, 1, 0.42, 0.1, 0.6 + rnd() * 0.7);
  }
}

/** What a hazard gives off while it lives: a lob its trail, a fire its smoke and sparks, each at its own pace in world time. */
function breathe(g: Stage, h: Hazard) {
  if (h.kind === 'lob') {
    for (; h.trail <= Math.min(h.age, h.warnMs); h.trail += 45) {
      const born = g.clock - (h.age - h.trail) / 1000;
      lobAt(h, h.trail / h.warnMs, _p);
      if (rnd() < air()) writePuff(g, next(g), thick(0.3), _p.x, _p.y, _p.z, (rnd() - 0.5) * 0.5, 0.3 + rnd() * 0.5, (rnd() - 0.5) * 0.5, 0.6, 0.35, 1.1, 0.1, 0.085, 0.08, 0.7 + rnd() * 0.4, born);
      writePuff(g, next(g), PUFF.ember, _p.x, _p.y, _p.z, (rnd() - 0.5) * 2, rnd(), (rnd() - 0.5) * 2, -4, 0.09, 0.03, 1, 0.42, 0.1, 0.6, born);
    }
  } else if (h.kind === 'fire') {
    for (; h.trail <= Math.min(h.age, h.ttlMs - 500); h.trail += 150) {
      const a = rnd() * 6.283, d = Math.sqrt(rnd()) * h.r * 0.7, x = h.x + Math.cos(a) * d, z = h.z + Math.sin(a) * d;
      if (rnd() < air()) writePuff(g, next(g), thick(0.36), x, h.y + 0.9, z, (rnd() - 0.5) * 0.6, 1.8 + rnd() * 1.2, (rnd() - 0.5) * 0.6, 1, 0.5, 1.9, 0.12, 0.105, 0.1, 1.5 + rnd() * 0.7);
      writePuff(g, next(g), PUFF.ember, x, h.y + 0.3, z, (rnd() - 0.5) * 1.2, 1.8 + rnd() * 1.8, (rnd() - 0.5) * 1.2, -0.6, 0.075, 0.03, 1, 0.42, 0.1, 0.9 + rnd() * 0.6);
    }
  }
}

function letGo(g: Stage, h: Hazard, state: number) {
  const s = g.slots[h.slot];
  if (!s || s.h !== h) return;
  s.state = state;
  if (state === FLASH) s.glare = mayLightHere('glint', h, h.r) ? 1 : 0.25;
  s.t = 0;
  s.h = null;
  h.slot = -1;
}

/** What the rules read: filled in place each frame. */
const world: HazardWorld = { feet: { x: 0, y: 0, z: 0 }, now: 0, mob: mobById, floorAt: null, blocked: null };

function readWorld(camera: { position: Point }) {
  if (stance.bodySeen) {
    world.feet.x = stance.bodyX; world.feet.y = stance.bodyY - BODY_OVER_FEET_M; world.feet.z = stance.bodyZ;
  } else {
    world.feet.x = camera.position.x; world.feet.y = camera.position.y - EYE_HEIGHT_M - BODY_OVER_FEET_M; world.feet.z = camera.position.z;
  }
  world.now = worldNow();
  world.floorAt = useGameStore.getState().getMobFloor;
}

/** What the rules tell: the hits go to the store, the rest to the looks. */
function makeSink(g: Stage): HazardSink {
  const seenTo = (h: Hazard) => { if (h.slot < 0) take(g, h, world.floorAt); }; // struck in the very step it was born in
  return {
    hurt(h) {
      const by = h.owner === null ? null : mobById(h.owner);
      const at: Triple = h.kind === 'slam' && by ? [by.position.x, by.position.y, by.position.z] : h.kind === 'lob' ? [h.fx, h.fy, h.fz] : [h.x, h.y, h.z];
      useGameStore.getState().damagePlayer?.(h.damage, h.kind, at, hazardKey(h));
    },
    struck(h) { seenTo(h); letGo(g, h, FLASH); strikeLooks(g, h, world.floorAt); },
    landed(h, short) {
      seenTo(h);
      if (short) lobAt(h, Math.min(1, h.age / h.warnMs), _p); else { _p.x = h.x; _p.y = h.y; _p.z = h.z; }
      letGo(g, h, short ? FADE : FLASH);
      burstLooks(g, h, _p.x, _p.y, _p.z);
    },
    ended(h, calledOff) { letGo(g, h, calledOff || h.kind === 'line' ? FADE : FREE); },
  };
}

/** One step of `ms` world time: the rules, then what each hazard and each mark on its way out does by itself. */
function step(g: Stage, ms: number, sink: HazardSink) {
  g.clock += ms / 1000;
  stepHazards(ms, world, sink);
  for (const h of hazards) {
    if (!h.laid) continue; // born since the step: it has no ground yet
    if (h.slot < 0) take(g, h, world.floorAt);
    if (h.slot >= 0) breathe(g, h);
  }
  for (let i = 0; i < MARK_SLOTS; i++) {
    const s = g.slots[i];
    if (s.state === FREE) continue;
    s.t += ms;
    if (s.state !== LIVE) { if (s.t >= (s.state === FLASH ? FLASH_MS : FADE_MS)) s.state = FREE; continue; }
    if (s.h && hazards.includes(s.h)) continue;
    // Taken out of the world without a word (clearHazards): so is everything of its own.
    if (i >= MARK_CAP) for (let k = 0; k < TONGUES; k++) cut(g, (i - MARK_CAP) * TONGUES + k, 0.3);
    s.state = FADE; s.t = 0; s.h = null;
  }
}

/** Write this frame's marks and lights; whether any mark is up. */
function writeMarks(g: Stage) {
  const { uMark, uMore, uTime } = g.markMat.uniforms;
  uTime.value = g.clock;
  let any = false;
  for (let i = 0; i < MARK_SLOTS; i++) {
    const s = g.slots[i], mark = uMark.value[i], more = uMore.value[i], light = g.lights[i], h = s.h;
    light.intensity = 0;
    if (s.state === FREE) { mark.w = 0; continue; }
    any = true;
    let alpha = 1, flash = 0;
    if (s.state === FLASH) { const left = 1 - s.t / FLASH_MS; flash = left * s.glare; s.fill = 1; more.w = 0.5 * left * left; }
    else if (s.state === FADE) alpha = 1 - s.t / FADE_MS;
    else if (h) {
      s.fill = h.kind === 'fire' ? 1 : Math.min(1, h.age / h.warnMs);
      if (h.kind === 'fire') alpha = Math.max(0, Math.min(1, h.age / 200, (h.ttlMs - h.age) / FIRE_FADE_MS));
      mark.x = h.kind === 'fire' ? MARK_LOOK.fire : h.kind === 'line' ? MARK_LOOK.lane : MARK_LOOK.ring;
      mark.y = h.r;
      more.w = h.kind === 'fire' ? 0.12 : 0.22 + 0.4 * s.fill;
      if (h.kind === 'fire') {
        const t = g.clock * 9 + s.seed * 60;
        light.intensity = alpha * (5 + h.r * 1.6) * (0.84 + 0.1 * Math.sin(t) + 0.07 * Math.sin(t * 2.3));
        light.distance = 7 + h.r * 2.5;
        light.anchor.position.set(h.x, h.y + 1.1, h.z);
      } else if (h.kind === 'lob') {
        lobAt(h, Math.min(1, h.age / h.warnMs), _p);
        light.intensity = 5;
        light.distance = 9;
        light.anchor.position.set(_p.x, _p.y, _p.z);
      }
    }
    mark.z = s.fill;
    mark.w = alpha;
    more.x = s.length; more.y = flash; more.z = s.seed;
  }
  return any;
}

/** What is flung is a burning rock with its flame behind it, along the rules' own arc. */
const LOB_SIZE = 0.72;
function writeLobs(rocks: THREE.InstancedMesh, flames: THREE.InstancedMesh, warming: boolean) {
  let n = 0;
  for (const h of hazards) {
    if (h.kind !== 'lob' || !h.laid || n >= LOB_CAP) continue;
    const k = Math.min(1, h.age / h.warnMs);
    lobAt(h, k, _p); _at.set(_p.x, _p.y, _p.z);
    lobAt(h, k + 0.01, _p); _way.set(_p.x, _p.y, _p.z).sub(_at).normalize();
    // It leaves the hand small and is whole a moment later.
    _m.compose(_at, _q.setFromUnitVectors(_ahead, _way), _s.setScalar(LOB_SIZE * Math.min(1, 0.35 + h.age / 180)));
    rocks.setMatrixAt(n, _m); flames.setMatrixAt(n, _m);
    n += 1;
  }
  const up = n > 0 || warming;
  if (!n && warming) { rocks.setMatrixAt(0, NOTHING); flames.setMatrixAt(0, NOTHING); n = 1; }
  for (const m of [rocks, flames]) { m.visible = up; m.count = n; if (up) m.instanceMatrix.needsUpdate = true; }
}

function writeChips(g: Stage) {
  const mesh = g.chipMesh;
  if (!mesh) return;
  mesh.visible = g.clock < g.chipsUntil;
  if (!mesh.visible) return;
  for (let i = 0; i < CHIPS; i++) {
    const c = g.chips[i], age = g.clock - c.born;
    if (!c.d || age >= c.life) { mesh.setMatrixAt(i, NOTHING); continue; }
    debrisPose(c.d, c.x, c.y, c.z, c.floor, age, c.life, _pose);
    mesh.setMatrixAt(i, _m.compose(_at.set(_pose.x, _pose.y, _pose.z), _q.setFromEuler(_e.set(_pose.rx, _pose.ry, 0)), _s.set(1, 0.7, 0.85).multiplyScalar(_pose.scale)));
  }
  mesh.instanceMatrix.needsUpdate = true;
}

/**
 * `blocked(a, b)` says whether solid ground lies between two points: a wall or a roof stops a lob. Without it (a scene with
 * no physics world) a lob flies through everything.
 */
export function MobHazardSystem({ blocked = null }: { blocked?: Blocked | null }) {
  const { camera } = useThree();
  const g = useMemo(makeStage, []);
  const sink = useMemo(() => makeSink(g), [g]);
  const markRef = useRef<THREE.Mesh>(null), puffRef = useRef<THREE.InstancedMesh>(null), chipRef = useRef<Chips>(null), rockRef = useRef<THREE.InstancedMesh>(null), flameRef = useRef<THREE.InstancedMesh>(null);
  const warm = useMemo(() => makeWarmUp(), []);

  useLayoutEffect(() => {
    const chips = chipRef.current;
    g.chipMesh = chips;
    if (!chips) return undefined;
    for (let i = 0; i < CHIPS; i++) { chips.setMatrixAt(i, NOTHING); chips.setColorAt(i, _c.set('#ffffff')); }
    for (const l of g.lights) l.color.set('#ff7a2c');
    const offs = g.lights.map(registerPooledLight);
    return () => { for (const off of offs) off(); };
  }, [g]);
  useEffect(() => {
    // The lookbook plays a staged hazard on to a moment while it holds the world (render/lookbookSeam.js).
    GameMethods.runHazards = (ms) => { readWorld(camera); for (let t = 0; t < ms; t += 16) step(g, Math.min(16, ms - t), sink); };
    return () => { delete GameMethods.runHazards; };
  }, [g, sink, camera]);
  useEffect(() => () => {
    clearHazards();
    for (const part of [g.marks, g.puffs, g.markMat, g.puffMat, g.chip, g.chipMat]) part.dispose();
  }, [g]);

  useFrame((_, frameDelta) => {
    const ms = worldDelta(frameDelta) * 1000; // nothing fills, flies or burns through a hitstop
    const marks = markRef.current, puffs = puffRef.current;
    if (!marks || !puffs) return;
    const warming = warm(); // a first rock that is not drawn is a blow out of nowhere
    if (warming && hazards.length === 0 && rockRef.current && flameRef.current) writeLobs(rockRef.current, flameRef.current, true);
    if (hazards.length === 0 && !marks.visible && g.clock >= g.puffsUntil && g.clock >= g.chipsUntil) { puffs.visible = false; return; }
    readWorld(camera);
    world.blocked = blocked;
    if (ms > 0) step(g, ms, sink);
    marks.visible = writeMarks(g);
    puffs.visible = g.clock < g.puffsUntil;
    if (puffs.visible) {
      g.puffMat.uniforms.uTime.value = g.clock;
      lightOnPuffs(g.puffMat.uniforms.uLight.value);
    }
    if (g.dirty) { for (const a of g.attrs) a.needsUpdate = true; g.dirty = false; }
    writeChips(g);
    if (rockRef.current && flameRef.current) writeLobs(rockRef.current, flameRef.current, warming);
  });

  return (
    <group>
      <mesh ref={markRef} args={[g.marks, g.markMat]} frustumCulled={false} renderOrder={2} visible={false} />
      <instancedMesh ref={chipRef} args={[g.chip, g.chipMat, CHIPS]} frustumCulled={false} visible={false} />
      <instancedMesh ref={rockRef} args={[rockShape(), rockLook(), LOB_CAP]} frustumCulled={false} visible={false} />
      <instancedMesh ref={flameRef} args={[trailShape(), trailLook(), LOB_CAP]} frustumCulled={false} renderOrder={3} visible={false} />
      <instancedMesh ref={puffRef} args={[g.puffs, g.puffMat, PUFFS]} frustumCulled={false} renderOrder={3} visible={false} />
    </group>
  );
}

/** In the physics world: terrain and placed cells stop a lob, so a roof is shelter from it. */
export function MobHazardSystemInWorld() {
  const { rapier, world: physics } = useRapier();
  const blocked = useMemo(() => makeSegmentProbe(rapier, physics), [rapier, physics]);
  return <MobHazardSystem blocked={blocked} />;
}
