// Friends.jsx — the friends in this world, as this player sees them.
//
// The game is first person, so it had no body for a player. This one is built here in the hub folk's own language (soft
// bevelled blocks, painted light at the top and cool at the foot, the mob toon material and the ink outline:
// scripts/art/build-character.py, render/CharacterBody.jsx) and dressed as the title's hero: a long pointed cap, a tunic
// and a cape in the friend's colour, and the ember gauntlets the player sees on their own hands. Knees, elbows and a
// wrist, which the hub folk lack, let it run at the player's 14 m/s and swing a sword.
//
// FriendBody is the only part that knows what a friend is made of. A sculpted model replaces it by taking the same
// { look, colour, bones } and naming its bones as BONES does; the pose, the tag and the emotes stay.
//
// React renders on a join or a leave (`version`) and never for a frame: every moving value is read off the friend's
// record, which the session (net/) moves in place, inside one useFrame a friend.
import React, { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { MobToonMaterial } from '../../render/MobToonMaterial.jsx';
import { Outlines } from '../../render/Outlines.jsx';
import { OUTLINE } from '../../render/characterStyle.js';
import { HeldOutside } from '../../render/HeldOutside.tsx';
import { heldBlade } from '../../render/heldItems.js';
import { useShadersBuilt } from '../../render/useShadersBuilt.js';
import { beastAvatarParts, formLift, FEET_OFFSET, BEAST_GLOW } from '../../render/beastAvatarParts.js';
import { EYE_HEIGHT_M } from '../../combat/swingOrigin.js';
import { BASE_CAPSULE, BEAST_FORMS } from '../../game/beasts.js';
import { CONTROLLER_OFFSET } from '../../game/kinematicMove.js';
import { MAGIC, UI } from '../../theme/tokens.js';
import { useGameStore } from '../../store/useGameStore';
import { GameMethods } from '../../GameMethods';
import { cleanName, colourHex, nameText } from '../names.js';
import { FriendKite } from '../../travel/FriendKite.jsx';
import { ASLEEP_ICON, EMOTES, EMOTE_MS, envelope, gesture } from './emotes.js';

/** The eye over the soles, m: a friend's record carries the eye. */
export const EYE_OVER_FEET_M = EYE_HEIGHT_M + BASE_CAPSULE.halfHeight + BASE_CAPSULE.radius + CONTROLLER_OFFSET;

const { PI, abs, cos, exp, hypot, max, min, sin, atan2, floor } = Math;
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const ease = (t) => { const v = clamp01(t); return v * v * (3 - 2 * v); };
const lerp = (a, b, t) => a + (b - a) * t;
/** `v` where it is a finite number, else `d`: a record field a friend's browser never sent must not become NaN. */
const num = (v, d = 0) => (Number.isFinite(v) ? v : d);
const wrap = (a) => a - 2 * PI * floor((a + PI) / (2 * PI));

// ---------------------------------------------------------------------------------------------------------------------
// The body. Written in the hub folk's units, feet at 0 and facing +Z, then drawn at SCALE so its eyes stand at the
// player's own.
const SCALE = 0.86;

/** Each bone's joint in body units and its parent. A bone turns yaw (y) outside pitch (x) outside roll (z). Pitching a
 *  limb by -x swings it forward; its own +z carries the left limb outward and the right limb inward. */
const RIG = [
  ['hips', 0, 0.78, 0, -1],
  ['spine', 0, 0.86, 0, 0],
  ['head', 0, 1.52, 0, 1],
  ['armL', 0.47, 1.43, 0, 1],
  ['foreL', 0.5, 1.1, 0, 3],
  ['armR', -0.47, 1.43, 0, 1],
  ['foreR', -0.5, 1.1, 0, 5],
  ['handR', -0.5, 0.78, 0, 6],
  ['legL', 0.17, 0.78, 0, 0],
  ['shinL', 0.17, 0.44, 0, 8],
  ['legR', -0.17, 0.78, 0, 0],
  ['shinR', -0.17, 0.44, 0, 10],
  ['cape', 0, 1.46, -0.25, 1],
  ['hem', 0, 0.92, -0.3, 12],
  ['cap', 0, 2.42, -0.1, 2],
];
export const BONES = Object.freeze(Object.fromEntries(RIG.map(([name], i) => [name, i])));
const B = BONES;
const HIP_M = RIG[B.hips][2] * SCALE;
const THIGH_M = (RIG[B.legL][2] - RIG[B.shinL][2]) * SCALE;
const SHIN_M = RIG[B.shinL][2] * SCALE;

const _c = new THREE.Color();
const _hsl = { h: 0, s: 0, l: 0 };
const _v = new THREE.Vector3();
const _n = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _e = new THREE.Euler();

/** Merges painted, bone-weighted parts into one geometry. Vertex normals run smooth over every edge, so the ink hull
 *  uses them as they are and shares the geometry. */
class Painter {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.bone = []; this.index = []; }

  /** Adds `geo` turned by `rot` and put at `at`, painted `hex` from `foot` (a multiplier at its bottom) to `top`. */
  add(geo, bone, at, hex, { rot = null, top = 1.12, foot = 0.76, tone = 0.05 } = {}) {
    _m.makeRotationFromEuler(_e.set(rot?.[0] ?? 0, rot?.[1] ?? 0, rot?.[2] ?? 0)).setPosition(at[0], at[1], at[2]);
    const p = geo.attributes.position, n = geo.attributes.normal;
    const base = this.pos.length / 3;
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < p.count; i++) {
      _v.fromBufferAttribute(p, i).applyMatrix4(_m);
      _n.fromBufferAttribute(n, i).transformDirection(_m);
      lo = min(lo, _v.y); hi = max(hi, _v.y);
      this.pos.push(_v.x * SCALE, _v.y * SCALE, _v.z * SCALE);
      this.nor.push(_n.x, _n.y, _n.z);
      this.bone.push(bone);
    }
    _c.set(hex).getHSL(_hsl);
    // Warm light above, cool shade below, as the hub folk are painted: the hue leans a little each way.
    const toWarm = wrap((0.09 - _hsl.h) * 2 * PI) / (2 * PI), toCool = wrap((0.64 - _hsl.h) * 2 * PI) / (2 * PI);
    for (let i = 0; i < p.count; i++) {
      const t = (this.pos[(base + i) * 3 + 1] / SCALE - lo) / max(1e-6, hi - lo);
      const lean = t * 2 - 1;
      _c.setHSL((_hsl.h + (lean > 0 ? toWarm : toCool) * abs(lean) * tone + 1) % 1, _hsl.s, _hsl.l).multiplyScalar(lerp(foot, top, t));
      this.col.push(min(1, _c.r), min(1, _c.g), min(1, _c.b));
    }
    for (let i = 0; i < geo.index.count; i++) this.index.push(base + geo.index.getX(i));
    geo.dispose();
    return this;
  }

  /** A block `size`, its edges rounded by `round`, a share of its shortest side. */
  block(bone, at, size, hex, opts = {}) {
    return this.add(softBox(size, opts.round ?? 0.3, opts.segments), bone, at, hex, opts);
  }

  build() {
    const g = new THREE.BufferGeometry();
    const count = this.bone.length;
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    const skin = new Uint8Array(count * 4), weight = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) { skin[i * 4] = this.bone[i]; weight[i * 4] = 1; }
    g.setAttribute('skinIndex', new THREE.BufferAttribute(skin, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(weight, 4));
    g.setIndex(this.index);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 2.4);
    return g;
  }
}

function softBox([sx, sy, sz], round, segments = 1) {
  const n = segments * 2 + 1;
  const g = new THREE.BoxGeometry(1, 1, 1, n, n, n);
  const p = g.attributes.position, normal = g.attributes.normal;
  const r = max(1e-4, round * min(sx, sy, sz));
  const half = [sx / 2, sy / 2, sz / 2];
  // The grid's lines gather at the edges: `segments` of them across the rounding, then the flat between.
  const place = (u, h) => {
    const line = Math.round((u + 0.5) * n);
    const near = min(line, n - line);
    return (line * 2 < n ? -1 : 1) * (h - r * (near / segments));
  };
  for (let i = 0; i < p.count; i++) {
    _v.set(place(p.getX(i), half[0]), place(p.getY(i), half[1]), place(p.getZ(i), half[2]));
    const ix = THREE.MathUtils.clamp(_v.x, -(half[0] - r), half[0] - r);
    const iy = THREE.MathUtils.clamp(_v.y, -(half[1] - r), half[1] - r);
    const iz = THREE.MathUtils.clamp(_v.z, -(half[2] - r), half[2] - r);
    _n.set(_v.x - ix, _v.y - iy, _v.z - iz).normalize();
    p.setXYZ(i, ix + _n.x * r, iy + _n.y * r, iz + _n.z * r);
    normal.setXYZ(i, _n.x, _n.y, _n.z);
  }
  return g;
}

const hexShade = (hex, k) => `#${_c.set(hex).multiplyScalar(k).getHexString()}`;
const hexMix = (a, b, t) => `#${_c.set(a).lerp(new THREE.Color(b), t).getHexString()}`;

const LEATHER = '#7A4A2A', PLATE = '#E8963A', TRIM = '#E8D9A8', CREAM = '#EFE3C8', GOLD = '#F2C14E', EYE = '#1C1A22';
// Skin and hair by name, so two friends in like colours still have faces of their own.
const FACES = [
  { skin: '#E8B48E', hair: '#7A4A2A', blush: '#EE9484' },
  { skin: '#B87E56', hair: '#4A3026', blush: '#C4694E' },
  { skin: '#F0C6A0', hair: '#D9A441', blush: '#F09A86' },
  { skin: '#8A5A3E', hair: '#3A2A2A', blush: '#A0543F' },
  { skin: '#D9A07A', hair: '#A8482A', blush: '#E3846E' },
];

function paintBody(p, colour, { skin, hair }) {
  const light = hexMix(colour, '#FFF6E0', 0.45);
  const deep = hexShade(colour, 0.62);
  for (const [x, leg, shin] of [[0.17, B.legL, B.shinL], [-0.17, B.legR, B.shinR]]) {
    p.block(leg, [x, 0.6, 0], [0.28, 0.42, 0.31], '#5A4A44');
    p.block(shin, [x, 0.31, 0], [0.26, 0.36, 0.29], LEATHER);
    p.block(shin, [x, 0.44, 0], [0.33, 0.12, 0.36], TRIM, { round: 0.4 });
    p.block(shin, [x, 0.12, 0.05], [0.31, 0.24, 0.44], LEATHER, { round: 0.36, top: 1.25 });
  }
  // The tunic: its skirt hangs from the hips, so the legs step under it.
  p.block(B.hips, [0, 0.74, 0], [0.74, 0.3, 0.52], colour, { foot: 0.7 });
  p.block(B.hips, [0, 0.6, 0], [0.78, 0.07, 0.56], light, { round: 0.4, foot: 0.9 });
  p.block(B.spine, [0, 1.16, 0], [0.74, 0.7, 0.48], colour, { round: 0.26 });
  p.block(B.spine, [0, 0.89, 0.01], [0.78, 0.12, 0.54], LEATHER, { top: 1.3 });
  p.block(B.spine, [0.02, 1.18, 0.235], [0.13, 0.78, 0.05], LEATHER, { rot: [0, 0, 0.62], top: 1.3 });
  for (const [x, arm, fore, hand] of [[0.5, B.armL, B.foreL, B.foreL], [-0.5, B.armR, B.foreR, B.handR]]) {
    p.block(arm, [x, 1.27, 0], [0.29, 0.44, 0.32], CREAM, { foot: 0.72 });
    p.block(fore, [x, 0.97, 0], [0.25, 0.3, 0.28], LEATHER);
    p.block(fore, [x, 1.0, 0], [0.32, 0.2, 0.34], PLATE, { round: 0.34, top: 1.2 });
    p.block(fore, [x, 1.115, 0], [0.34, 0.07, 0.36], TRIM, { round: 0.4 });
    p.block(hand, [x, 0.76, 0], [0.25, 0.22, 0.28], LEATHER, { round: 0.4, top: 1.3 });
  }
  // The mantle, a cream scarf wound over it, and the cape in two hinged lengths.
  p.block(B.spine, [0, 1.46, -0.02], [0.9, 0.17, 0.58], deep, { round: 0.42, top: 1.3 });
  p.block(B.spine, [0, 1.555, 0.01], [0.56, 0.15, 0.54], CREAM, { round: 0.46 });
  p.block(B.cape, [0, 1.16, -0.31], [0.78, 0.66, 0.08], deep, { round: 0.4, top: 1.35, foot: 0.95 });
  p.block(B.hem, [0, 0.67, -0.325], [0.88, 0.6, 0.07], deep, { round: 0.4, top: 1.0, foot: 0.72 });
  p.block(B.hem, [0, 0.4, -0.33], [0.94, 0.07, 0.11], light, { round: 0.4 });
  // The head: a big storybook head, hair under the cap.
  p.block(B.head, [0, 1.88, 0], [0.64, 0.6, 0.6], skin, { round: 0.3, top: 1.06, foot: 0.88, segments: 2 });
  p.block(B.head, [0, 1.88, -0.22], [0.69, 0.5, 0.26], hair, { round: 0.48, top: 1.25 });
  for (const x of [0.31, -0.31]) {
    p.block(B.head, [x, 2.05, 0.02], [0.12, 0.2, 0.46], hair, { round: 0.5, top: 1.25 });
    p.block(B.head, [x, 1.9, -0.13], [0.11, 0.36, 0.2], hair, { round: 0.5, top: 1.25 });
    p.block(B.head, [x * 1.04, 1.85, 0.03], [0.1, 0.17, 0.13], skin, { round: 0.5, top: 1.1 });
  }
  p.block(B.head, [0.09, 2.1, 0.27], [0.4, 0.14, 0.14], hair, { round: 0.5, rot: [0.1, 0, 0.14], top: 1.3 });
  p.block(B.head, [-0.19, 2.1, 0.26], [0.22, 0.13, 0.13], hair, { round: 0.5, rot: [0.1, 0, -0.3], top: 1.3 });
  // The cap: a rolled band, the crown, and a long point that trails behind (the bone `cap`).
  p.block(B.head, [0, 2.21, -0.02], [0.8, 0.18, 0.76], light, { round: 0.46, foot: 0.85 });
  p.block(B.head, [0, 2.38, -0.04], [0.66, 0.34, 0.62], colour, { round: 0.42, segments: 2 });
  p.block(B.cap, [0, 2.56, -0.14], [0.5, 0.36, 0.48], colour, { round: 0.46, rot: [-0.3, 0, 0], foot: 0.86 });
  p.block(B.cap, [0, 2.67, -0.37], [0.35, 0.3, 0.42], colour, { round: 0.46, rot: [0.05, 0, 0], foot: 0.82 });
  p.block(B.cap, [0, 2.6, -0.6], [0.24, 0.23, 0.34], colour, { round: 0.46, rot: [-0.55, 0, 0] });
  p.block(B.cap, [0, 2.43, -0.74], [0.16, 0.24, 0.17], colour, { round: 0.46, rot: [0.3, 0, 0] });
  p.block(B.cap, [0, 2.27, -0.77], [0.19, 0.19, 0.19], GOLD, { round: 0.5, top: 1.2, foot: 0.85 });
}

function paintFace(p, { skin, hair, blush }) {
  const flat = { top: 1, foot: 1, tone: 0, round: 0.4 };
  for (const x of [0.15, -0.15]) {
    p.block(B.head, [x, 1.855, 0.298], [0.115, 0.17, 0.03], EYE, flat);
    p.block(B.head, [x + 0.022, 1.9, 0.314], [0.045, 0.052, 0.012], '#F4F1EA', flat);
    p.block(B.head, [x * 1.04, 1.995, 0.3], [0.13, 0.032, 0.03], hexShade(hair, 0.85), { ...flat, rot: [0, 0, -x * 1.2] });
    p.block(B.head, [x * 1.52, 1.75, 0.3], [0.11, 0.055, 0.016], blush, flat);
    p.block(B.head, [x * 0.42, 1.703, 0.3], [0.06, 0.028, 0.02], hexShade(skin, 0.3), { ...flat, rot: [0, 0, x * 4] }); // a corner of the smile
  }
  p.block(B.head, [0, 1.79, 0.315], [0.08, 0.075, 0.06], skin, { round: 0.45, top: 1.12, foot: 0.95 });
  p.block(B.head, [0, 1.69, 0.3], [0.09, 0.028, 0.02], hexShade(skin, 0.3), flat);
  p.block(B.cape, [0, 1.2, -0.355], [0.24, 0.24, 0.03], GOLD, { round: 0.3, rot: [0, 0, PI / 4], top: 1.25, foot: 0.9 }); // the crest
  p.block(B.cape, [0, 1.2, -0.375], [0.11, 0.11, 0.02], '#FFF6E0', { round: 0.3, rot: [0, 0, PI / 4], tone: 0 });
  p.block(B.spine, [0, 0.89, 0.285], [0.15, 0.13, 0.05], GOLD, { round: 0.3, top: 1.25 });
  p.block(B.spine, [0.24, 1.4, 0.265], [0.12, 0.12, 0.06], GOLD, { round: 0.5, top: 1.25 });
}

/** Where each fist holds what it holds, from its bone. The models are made for the player's own first-person hands, and a
 *  storybook body carries them a little larger. */
const RIGHT_FIST = [0, -0.02 * SCALE, 0.02], LEFT_FIST = [0, -0.34 * SCALE, 0.02];
const HELD_SIZE = 1.2;
/** The colour a swing leaves behind: the blade's own, or the wand's. */
const swingLight = (weapon) => (typeof weapon === 'string' && heldBlade(weapon)?.trail) || '#D8C0FF';

const paint = (fn, ...args) => { const p = new Painter(); fn(p, ...args); return p.build(); };

// Geometry is kept for the page's life: a friend who drops and rejoins draws it again at no cost. Eight colours by five
// faces bound it.
const bodies = new Map();
function bodyGeometry(colour, look) {
  const key = `${colour}|${look}`;
  if (!bodies.has(key)) bodies.set(key, { body: paint(paintBody, colour, FACES[look]), face: paint(paintFace, FACES[look]) });
  return bodies.get(key);
}
let _offBlock = null;
const offBlock = () => (_offBlock ??= paint((p) => p.block(B.foreL, [0.5, 0.74, 0.22], [0.3, 0.3, 0.3], '#8E6BD8', { round: 0.16, top: 1.3, foot: 0.8 })));

const beasts = new Map();
/** An element's beast form as one geometry, from the boxes the player's own form is drawn with. */
function beastGeometry(element) {
  if (!beasts.has(element)) {
    const parts = beastAvatarParts(element);
    let entry = null;
    if (parts) {
      const p = new Painter();
      for (const b of parts.boxes) {
        p.add(softBox(b.size, 0.16), 0, b.pos, '#ffffff', { rot: b.rot, top: 1.25, foot: 0.85, tone: 0 });
      }
      const geometry = p.build().scale(1 / SCALE, 1 / SCALE, 1 / SCALE);
      geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.2, 0), 3);
      entry = { geometry, parts, lift: formLift(element) + FEET_OFFSET + EYE_OVER_FEET_M - EYE_HEIGHT_M };
    }
    beasts.set(element, entry);
  }
  return beasts.get(element);
}

/** The joints as three bones, under one root, in the rest pose the geometry was painted in. */
export function makeBones() {
  const root = new THREE.Group();
  const list = RIG.map(([name, x, y, z, parent]) => {
    const bone = new THREE.Bone();
    bone.name = name;
    bone.rotation.order = 'YXZ';
    const from = RIG[parent];
    bone.position.set(x - (from?.[1] ?? 0), y - (from?.[2] ?? 0), z - (from?.[3] ?? 0)).multiplyScalar(SCALE);
    return bone;
  });
  RIG.forEach(([, , , , parent], i) => (parent < 0 ? root : list[parent]).add(list[i]));
  root.updateMatrixWorld(true);
  return { root, list, skeleton: new THREE.Skeleton(list) };
}

const _identity = new THREE.Matrix4();

function Skinned({ geometry, bones, ink = 0, shadow = false, children, ...props }) {
  return (
    <skinnedMesh geometry={geometry} skeleton={bones.skeleton} castShadow={shadow} receiveShadow
      onUpdate={(m) => m.bind(bones.skeleton, _identity)} {...props}>
      {children}
      {ink > 0 && <Outlines thickness={ink} color={OUTLINE.color} angle={0} toneMapped={false} />}
    </skinnedMesh>
  );
}

/**
 * What a friend is made of, posed by `bones`: the body in `colour` with the face `look`, the weapon that `weapon()` names
 * in its fists, and the block in the off hand.
 */
export const FriendBody = memo(function FriendBody({ colour, look, bones, weapon }) {
  const { body, face } = bodyGeometry(colour, look);
  return (
    <>
      <primitive object={bones.root} />
      <Skinned geometry={body} bones={bones} ink={OUTLINE.mob.thickness} shadow name="friend-body">
        <MobToonMaterial color="#ffffff" vertexColors />
      </Skinned>
      <Skinned geometry={face} bones={bones} name="friend-face">
        <MobToonMaterial color="#ffffff" vertexColors />
      </Skinned>
      <HeldOutside weapon={weapon} size={HELD_SIZE} right={{ bone: bones.list[B.handR], position: RIGHT_FIST }} left={{ bone: bones.list[B.foreL], position: LEFT_FIST }} />
      <Skinned geometry={offBlock()} bones={bones} ink={OUTLINE.prop.thickness} visible={false} name="friend-held">
        <MobToonMaterial color="#ffffff" vertexColors emissive={MAGIC.arcane} emissiveIntensity={0.35} />
      </Skinned>
    </>
  );
});

// ---------------------------------------------------------------------------------------------------------------------
// The motion.

const SWING_S = [0.44, 0.44, 0.6]; // the string's steps, on past the 0.3 s cooldown so the next swing takes it over
const HEAVY_S = 0.75;
const CAST_S = 0.5;
const HURT_S = 0.35;
const ROLL_S = 0.4; // the dodge's own length (Components.jsx)
const FALL_S = 0.6;
const SINK_FROM_S = 1.8;
const SINK_S = 0.9;

/** How far one full stride (two steps) carries the body at `speed` m/s: longer and quicker together, as a child runs. */
export const strideLength = (speed) => 1.1 + 0.26 * speed;

/** A friend's motion between frames. */
export function makeMotion() {
  return {
    seen: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, speed: 0,
    phase: 0, back: 1, course: 0, // where in the stride, which way it runs, and the hips' turn toward the way they go
    move: 0, air: 0, glide: 0, away: 0, land: 0, helm: 0, inAir: false,
    rolling: false, rollAt: -1e9, rollYaw: 0, downAt: 0, down: 0, sunk: 0,
    arc: 0, arcSpin: 0, arcStep: 0, cast: 0, flash: 0, breath: 0,
    pose: new Float32Array(RIG.length * 3), hipX: 0, hipY: 0, hipZ: 0,
  };
}

let P = null; // the pose being laid down; the functions below run one friend at a time
function put(b, x, y, z) { const i = b * 3; P[i] = x; P[i + 1] = y; P[i + 2] = z; }
function mix(b, x, y, z, w) {
  if (w <= 0) return;
  const i = b * 3;
  P[i] += (x - P[i]) * w; P[i + 1] += (y - P[i + 1]) * w; P[i + 2] += (z - P[i + 2]) * w;
}
function add(b, x, y, z) { const i = b * 3; P[i] += x; P[i + 1] += y; P[i + 2] += z; }

/** How far under the hip the sole hangs with the thigh at `a` and the knee bent `k`. */
const reach = (a, k) => THIGH_M * cos(a) + SHIN_M * cos(a + k);

/** Seconds since the stamp `at` (performance.now ms), or Infinity where there is none. */
const since = (at, now) => (at > 0 ? (now - at) / 1000 : Infinity);

/**
 * One frame of a friend's motion: reads the record `f`, writes `m.pose` (each bone's x, y, z turn) and the values the
 * drawing reads. `dt` is the frame, s, and `now` performance.now(). Speed comes from how far the record moved, so the
 * feet keep pace with the ground whatever the network did. Allocates nothing.
 */
export function stepMotion(m, f, dt, now) {
  P = m.pose;
  const x = num(f.x), y = num(f.y), z = num(f.z), yaw = num(f.yaw), pitch = num(f.pitch);
  if (dt > 0) {
    const jump = !m.seen || hypot(x - m.x, y - m.y, z - m.z) > 6; // a respawn or a first sight is not a run
    const k = m.seen && !jump ? 1 - exp(-dt * 14) : 1;
    m.vx += ((jump ? 0 : (x - m.x) / dt) - m.vx) * k;
    m.vy += ((jump ? 0 : (y - m.y) / dt) - m.vy) * k;
    m.vz += ((jump ? 0 : (z - m.z) / dt) - m.vz) * k;
    m.x = x; m.y = y; m.z = z; m.seen = true;
  }
  const speed = m.speed = hypot(m.vx, m.vz);
  const alive = f.alive !== false;
  const soften = (rate) => 1 - exp(-dt * rate);
  m.breath += dt;
  const t = m.breath;

  // Which way the ground goes under the body: ahead is +Z in its own space, its left +X.
  const s = sin(yaw), c = cos(yaw);
  const ahead = -m.vx * s - m.vz * c, left = -m.vx * c + m.vz * s;
  const moving = speed > 0.25 && alive;
  if (moving) {
    let course = atan2(left, ahead);
    m.back = abs(course) > 1.75 ? -1 : 1;
    if (m.back < 0) course = wrap(course + PI);
    m.course += (course - m.course) * soften(12);
  } else m.course -= m.course * soften(8);
  m.move += ((moving ? 1 : 0) - m.move) * soften(11);
  const stride = strideLength(speed);
  m.phase = (m.phase + m.back * (speed / stride) * dt * 2 * PI) % (2 * PI);
  const grounded = f.grounded !== false;
  m.air += ((grounded ? 0 : 1) - m.air) * soften(grounded ? 16 : 10);
  m.glide += ((f.gliding === true && alive ? 1 : 0) - m.glide) * soften(9);
  if (m.inAir && grounded) m.land = 1;
  m.inAir = !grounded;
  m.land = max(0, m.land - dt * 5);
  m.away += ((f.away === true && alive && !moving ? 1 : 0) - m.away) * soften(6);

  // --- Standing: a breath, a slow look about, the sword held low and ready.
  const breath = sin(t * 2.2);
  put(B.hips, 0, 0.04 * sin(t * 0.7), 0);
  put(B.spine, 0.02 + 0.018 * breath, 0, 0);
  put(B.head, -0.02 * breath, 0.1 * sin(t * 0.53) * (1 - m.move), 0.03 * sin(t * 0.8));
  put(B.armL, 0.03 * breath, 0, 0.14 + 0.02 * breath);
  put(B.foreL, -0.3, 0, 0);
  put(B.armR, -0.1 + 0.03 * breath, 0, -0.2 - 0.02 * breath);
  put(B.foreR, -0.55, 0, 0);
  put(B.handR, 0.25, 0, 0);
  put(B.legL, -0.03, 0.12, 0.05);
  put(B.shinL, 0.05, 0, 0);
  put(B.legR, 0.05, -0.12, -0.05);
  put(B.shinR, 0.05, 0, 0);
  put(B.cape, 0.1 + 0.02 * sin(t * 1.7), 0, 0.012 * sin(t * 1.1));
  put(B.hem, 0.05 + 0.03 * sin(t * 1.7 - 0.8), 0, 0);
  put(B.cap, 0.04 * sin(t * 1.4), 0.06 * sin(t * 0.9), 0);
  m.hipX = 0; m.hipY = HIP_M - 0.008 * (1 - breath); m.hipZ = 0;

  // --- Walking and running. The thigh's swing is the one whose sole, passing under the hip, moves back exactly as fast
  // as the ground: swing = stride / (2 pi leg). The knee folds as the leg comes through.
  if (m.move > 0.001) {
    const w = m.move;
    const run = ease((speed - 2.5) / 6);
    const swing = min(1.05, stride / (2 * PI * (THIGH_M + SHIN_M)));
    const a = sin(m.phase), da = cos(m.phase); // da > 0: the left leg is coming through
    const thighL = -swing * a, thighR = swing * a;
    const fold = lerp(1.0, 1.75, run), give = lerp(0.04, 0.12, run);
    const kneeL = give + fold * max(0, da), kneeR = give + fold * max(0, -da);
    const lift = 0.35 * run; // a runner's knees come up in front more than they trail behind
    mix(B.legL, thighL - lift * max(0, da), 0, 0, w);
    mix(B.shinL, kneeL, 0, 0, w);
    mix(B.legR, thighR - lift * max(0, -da), 0, 0, w);
    mix(B.shinR, kneeR, 0, 0, w);
    const planted = max(reach(thighL, kneeL), reach(thighR, kneeR));
    const flight = THIGH_M + SHIN_M - 0.03 + 0.1 * a * a;
    m.hipY = lerp(m.hipY, lerp(planted, flight, run), w);
    const arm = lerp(0.45, 1.05, run);
    const lean = lerp(0.04, 0.34, run) * m.back;
    mix(B.hips, 0, m.course + 0.1 * a, 0.04 * da * run, w);
    mix(B.spine, lean, -m.course * 0.85 - 0.26 * a, 0, w);
    mix(B.head, -lean * 0.75, 0.16 * a - m.course * 0.15, 0, w);
    mix(B.armL, arm * a + 0.1 * run, 0, 0.16 + 0.1 * run, w);
    mix(B.foreL, lerp(-0.35, -1.5, run), 0, 0, w);
    // The sword arm swings less, and the wrist keeps the blade ahead and off the ground.
    mix(B.armR, lerp(-arm * a, 0.3 - 0.55 * a, run), 0, -0.22 - 0.2 * run, w);
    mix(B.foreR, lerp(-0.5, -1.25, run), 0, 0, w);
    mix(B.handR, lerp(0.25, 0.5, run), 0, 0, w);
    const wind = ease(speed / 12);
    const flap = sin(t * lerp(6, 15, wind));
    mix(B.cape, (0.2 + 0.6 * wind) * max(0, m.back) + 0.06 * flap, 0, 0.05 * a, w);
    mix(B.hem, 0.12 + 0.28 * wind + 0.12 * wind * sin(t * 15 - 1.1), 0, 0, w);
    mix(B.cap, 0.5 * wind + 0.1 * flap * wind, -0.15 * a, 0, w);
  }

  // --- In the air: a tucked leap going up, arms and cape out coming down.
  if (m.air > 0.01) {
    const w = m.air, fall = ease(0.5 - m.vy / 12);
    mix(B.legL, lerp(-1.15, -0.55, fall), 0, 0.05, w);
    mix(B.shinL, lerp(1.5, 0.75, fall), 0, 0, w);
    mix(B.legR, lerp(0.35, 0.15, fall), 0, -0.08, w);
    mix(B.shinR, lerp(0.7, 0.95, fall), 0, 0, w);
    mix(B.armL, -0.3, 0, lerp(0.7, 1.75, fall), w);
    mix(B.foreL, -0.5, 0, 0, w);
    mix(B.armR, -0.2, 0, -lerp(0.6, 1.5, fall), w);
    mix(B.foreR, -0.4, 0, 0, w);
    mix(B.spine, lerp(0.05, 0.2, fall), -m.course * 0.6, 0, w);
    mix(B.cape, lerp(0.35, 1.7, fall) + 0.1 * sin(t * 13), 0, 0, w);
    mix(B.hem, lerp(0.1, 0.55, fall) + 0.12 * sin(t * 13 - 1), 0, 0, w);
    mix(B.cap, lerp(-0.2, 0.9, fall), 0, 0, w);
    m.hipY = lerp(m.hipY, HIP_M, w);
  } else if (m.land > 0) {
    const w = m.land * (1 - m.move * 0.7);
    add(B.legL, -0.55 * w, 0, 0); add(B.shinL, 1.05 * w, 0, 0);
    add(B.legR, -0.55 * w, 0, 0); add(B.shinR, 1.05 * w, 0, 0);
    add(B.spine, 0.3 * w, 0, 0);
    m.hipY -= 0.13 * w;
  }

  // --- Under a kite: both hands up on its cords, the body slung forward, the legs trailing.
  if (m.glide > 0.01) {
    const w = m.glide, sway = sin(t * 1.9), fast = min(1, speed / 26);
    mix(B.hips, 0.35 + 0.35 * fast, 0, 0.05 * sway, w);
    mix(B.spine, 0.1, 0, 0, w);
    mix(B.head, -0.35 - 0.3 * fast, 0, 0, w);
    mix(B.armL, -2.95 - 0.3 * fast, 0, 0.3, w); mix(B.foreL, -0.12, 0, 0, w);
    mix(B.armR, -2.95 - 0.3 * fast, 0, -0.3, w); mix(B.foreR, -0.12, 0, 0, w); mix(B.handR, 0.9, 0, 0, w);
    mix(B.legL, 0.3 + 0.08 * sway, 0.05, 0.06, w); mix(B.shinL, 0.35, 0, 0, w);
    mix(B.legR, 0.12 - 0.08 * sway, -0.05, -0.06, w); mix(B.shinR, 0.6, 0, 0, w);
    mix(B.cape, 0.9 + 0.1 * sin(t * 11), 0, 0, w); mix(B.hem, 0.5 + 0.2 * sin(t * 13 - 1), 0, 0, w); mix(B.cap, 0.6, 0, 0, w);
  }

  // --- At the ship's wheel: feet apart, a hand each side of the rim, climbing and dropping as it goes over.
  m.helm += ((f.steers === true && alive ? 1 : 0) - m.helm) * soften(9);
  if (m.helm > 0.01) {
    const w = m.helm, over = num(f.rudder), sway = 0.03 * sin(t * 1.3);
    mix(B.hips, 0.04, 0, -over * 0.1, w);
    mix(B.spine, 0.16, -over * 0.2, -over * 0.12 + sway, w);
    mix(B.armL, -1.35 - over * 0.38, 0.12, 0.1, w); mix(B.foreL, -0.35 - abs(over) * 0.25, 0, 0, w);
    mix(B.armR, -1.35 + over * 0.38, -0.12, -0.1, w); mix(B.foreR, -0.35 - abs(over) * 0.25, 0, 0, w); mix(B.handR, 0, 0, 0, w);
    mix(B.legL, -0.14, 0, 0.16, w); mix(B.shinL, 0.2, 0, 0, w); mix(B.legR, 0.1, 0, -0.16, w); mix(B.shinR, 0.12, 0, 0, w);
    mix(B.cape, 0.5 + 0.1 * sin(t * 9), 0, 0, w); mix(B.hem, 0.35 + 0.12 * sin(t * 9 - 1), 0, 0, w); mix(B.cap, -0.25, 0, 0.08 * sin(t * 6), w);
  }

  // The head follows the look, the chest a little behind it.
  add(B.head, -pitch * 0.62, 0, 0);
  add(B.spine, -pitch * 0.18, 0, 0);

  // --- Away: sat on the ground, chin on the chest.
  if (m.away > 0.01) {
    const w = ease(m.away), nod = 0.05 * sin(t * 1.3);
    mix(B.hips, -0.12, 0, 0, w);
    mix(B.spine, 0.26 + nod, 0, 0.05, w);
    mix(B.head, 0.3 + nod, 0.12, 0.14, w);
    mix(B.legL, -1.62, 0.3, 0.1, w); mix(B.shinL, 0.75, 0, 0, w);
    mix(B.legR, -1.5, -0.34, -0.1, w); mix(B.shinR, 0.45, 0, 0, w);
    mix(B.armL, -0.75, 0, 0.12, w); mix(B.foreL, -0.35, 0, 0, w);
    mix(B.armR, -0.5, 0, -0.4, w); mix(B.foreR, -0.2, 0, 0, w); mix(B.handR, 0.5, 0.5, 0, w);
    mix(B.cape, 0.45, 0, 0, w); mix(B.hem, 1.0, 0, 0, w);
    m.hipY = lerp(m.hipY, 0.17, w);
  }

  let hop = 0;
  const emote = f.emote;
  if (alive && emote && !m.rolling) {
    const at = since(emote.at, now);
    if (at >= 0 && at * 1000 < EMOTE_MS) hop = gesture(emote.kind, at, B, mix);
  }

  // --- The off hand throws the spell: drawn back, thrust at what they look at, held.
  m.cast = 0;
  const castT = since(f.castAt, now);
  if (alive && castT >= 0 && castT < CAST_S) {
    const w = envelope(castT, 0.06, 0.2, CAST_S);
    const push = ease(castT / 0.13);
    mix(B.armL, -1.5 - pitch * 0.8, lerp(0.5, 0.3, push), 0, w); // yawed back by what the chest turns, so the hand points ahead
    mix(B.foreL, lerp(-1.6, -0.08, push), 0, 0, w);
    mix(B.spine, 0.12, lerp(0.35, -0.38, push), 0, w);
    mix(B.armR, 0.45, 0, -0.5, w);
    m.cast = w;
  }

  // --- The sword. Each swing starts from where the last one ends, so the string reads as one line.
  m.arc = 0;
  const swingT = since(f.swingAt, now);
  const step = f.swingStep === 2 ? 2 : f.swingStep === 3 ? 3 : 1;
  const heavy = f.heavy === true;
  const swingS = heavy ? HEAVY_S : SWING_S[step - 1];
  if (alive && swingT >= 0 && swingT < swingS) {
    const w = envelope(swingT, 0.045, 0.16, swingS);
    m.arcStep = heavy ? 4 : step;
    if (heavy) {
      // Up over the head on the toes, then down into the ground with the whole back.
      const cut = ease((swingT - 0.17) / 0.12);
      mix(B.armR, lerp(-3.0, -0.75, cut), lerp(0, 0.35, cut), 0, w);
      mix(B.foreR, lerp(-0.9, -0.05, cut), 0, 0, w);
      mix(B.handR, lerp(0.3, 0.8, cut), 0, 0, w);
      mix(B.armL, lerp(-2.7, -0.7, cut), lerp(0, -0.5, cut), 0, w);
      mix(B.foreL, lerp(-0.9, -0.4, cut), 0, 0, w);
      mix(B.spine, lerp(-0.35, 0.75, cut), 0, 0, w);
      mix(B.head, lerp(-0.1, -0.35, cut), 0, 0, w);
      mix(B.legL, lerp(-0.7, -0.95, cut), 0, 0, w); mix(B.shinL, lerp(1.0, 0.95, cut), 0, 0, w);
      mix(B.legR, lerp(0.2, 0.6, cut), 0, 0, w); mix(B.shinR, lerp(0.5, 0.5, cut), 0, 0, w);
      hop += (0.3 * sin(PI * clamp01(swingT / 0.29)) - 0.16 * cut) * w;
      m.arc = envelope(swingT - 0.17, 0.03, 0.22, 0.34);
      m.arcSpin = cut;
    } else if (step === 3) {
      // The finisher: a full turn with the blade held out.
      const turn = ease(swingT / 0.36);
      const inOut = envelope(swingT, 0.07, 0.2, swingS);
      add(B.hips, 0, 2 * PI * turn, 0);
      mix(B.armR, -1.5, lerp(-1.5, -0.7, turn), 0, inOut);
      mix(B.foreR, -0.05, 0, 0, inOut);
      mix(B.handR, 1.45, 0, PI / 2, inOut);
      mix(B.armL, -0.6, 0, 1.25, inOut);
      mix(B.foreL, -0.3, 0, 0, inOut);
      mix(B.spine, 0.22, lerp(-0.45, 0.5, turn), 0, inOut);
      mix(B.legL, -0.5, 0, 0.18, inOut); mix(B.shinL, 0.75, 0, 0, inOut);
      mix(B.legR, 0.15, 0, -0.2, inOut); mix(B.shinR, 0.45, 0, 0, inOut);
      mix(B.cape, 1.25, 0, 0, inOut); mix(B.hem, 0.4, 0, 0, inOut);
      hop += 0.1 * sin(PI * clamp01(swingT / 0.36)) * inOut;
      m.arc = envelope(swingT, 0.06, 0.2, 0.5);
      m.arcSpin = turn;
    } else {
      // Right to left and down, then back up the other way.
      const cut = ease((swingT - 0.03) / 0.17);
      const a = step === 1 ? cut : 1 - cut;
      mix(B.armR, step === 1 ? lerp(-2.05, -1.05, a) : lerp(-1.95, -1.1, a), lerp(-1.45, 0.95, a), 0, w);
      mix(B.foreR, lerp(-0.5, -0.12, sin(PI * cut)), 0, 0, w);
      mix(B.handR, 1.3, 0, PI / 2, w);
      mix(B.spine, 0.2, lerp(-0.7, 0.75, a), lerp(0.08, -0.08, a), w);
      mix(B.head, 0, -lerp(-0.5, 0.55, a), 0, w * 0.8);
      mix(B.armL, 0.35, 0, 0.55, w);
      mix(B.foreL, -0.9, 0, 0, w);
      const lunge = w * (1 - m.move) * (1 - m.air);
      mix(B.legL, -0.6, 0.1, 0.06, lunge); mix(B.shinL, 0.62, 0, 0, lunge);
      mix(B.legR, 0.42, -0.2, -0.08, lunge); mix(B.shinR, 0.22, 0, 0, lunge);
      m.hipY -= 0.07 * lunge;
      m.hipZ += 0.12 * lunge;
      m.arc = envelope(swingT - 0.04, 0.05, 0.16, 0.3);
      m.arcSpin = a;
    }
  }

  // --- The dodge: a forward roll the way they are going.
  if (f.dodging === true && !m.rolling) { m.rollAt = now; m.rollYaw = speed > 1 ? atan2(left, ahead) : 0; }
  m.rolling = f.dodging === true || since(m.rollAt, now) < ROLL_S;
  const rollT = since(m.rollAt, now);
  if (alive && rollT < ROLL_S) {
    const w = envelope(rollT, 0.05, 0.16, ROLL_S);
    const around = lerp(clamp01(rollT / 0.34), ease(rollT / 0.34), 0.5); // on the feet as the body opens
    P[B.hips * 3] = 2 * PI * around;
    P[B.hips * 3 + 1] = m.rollYaw * w;
    P[B.hips * 3 + 2] = 0;
    mix(B.spine, 1.15, 0, 0, w); mix(B.head, 0.75, 0, 0, w);
    mix(B.legL, -2.1, 0, 0.1, w); mix(B.shinL, 2.2, 0, 0, w);
    mix(B.legR, -1.9, 0, -0.1, w); mix(B.shinR, 2.0, 0, 0, w);
    mix(B.armL, -1.3, 0, 0.1, w); mix(B.foreL, -1.7, 0, 0, w);
    mix(B.armR, -0.9, 0, -0.5, w); mix(B.foreR, -1.2, 0, 0, w); mix(B.handR, 1.0, 0, 0, w);
    mix(B.cape, 0.15, 0, 0, w); mix(B.hem, 0.6, 0, 0, w); mix(B.cap, 0.2, 0, 0, w);
    m.hipY = lerp(m.hipY, 0.56, w);
  }

  // --- Struck: the body jolts back and whitens on its lit side, as a mob does.
  m.flash = 0;
  const hurtT = since(f.hurtAt, now);
  if (alive && hurtT >= 0 && hurtT < HURT_S) {
    const w = envelope(hurtT, 0.04, 0.26, HURT_S);
    add(B.spine, -0.5 * w, 0.25 * w, 0.1 * w);
    add(B.head, 0.4 * w, -0.2 * w, 0.2 * w);
    add(B.armL, -0.5 * w, 0, 0.7 * w);
    add(B.armR, -0.3 * w, 0, -0.5 * w);
    m.hipZ -= 0.12 * w;
    m.flash = 0.75 * (1 - ease(hurtT / 0.16));
  }

  // --- Down: over on the back, then into the ground, where the soft marker stays until they rise.
  if (!alive) {
    if (!m.downAt) m.downAt = now;
    const down = since(m.downAt, now);
    m.down = clamp01(down / FALL_S);
    m.sunk = ease((down - SINK_FROM_S) / SINK_S);
  } else {
    m.downAt = 0;
    m.down = max(0, m.down - dt * 4);
    m.sunk = max(0, m.sunk - dt * 4);
  }
  if (m.down > 0) {
    const w = m.down * m.down, settle = 0.06 * sin(PI * clamp01((m.down - 0.75) * 4));
    mix(B.hips, -PI / 2 + settle, 0, 0, w);
    mix(B.spine, 0.06, 0, 0, w); mix(B.head, 0.1, 0.45, 0, w);
    mix(B.armL, 0, 0, 1.1, w); mix(B.foreL, -0.2, 0, 0, w);
    mix(B.armR, 0, 0, -1.25, w); mix(B.foreR, -0.1, 0, 0, w); mix(B.handR, 0, 0.4, 0, w);
    mix(B.legL, -0.05, 0, 0.16, w); mix(B.shinL, 0.05, 0, 0, w);
    mix(B.legR, -0.55, 0, -0.12, w); mix(B.shinR, 1.0, 0, 0, w);
    mix(B.cape, 0.02, 0, 0, w); mix(B.hem, 0.02, 0, 0, w); mix(B.cap, -0.2, 0, 0, w);
    m.hipY = lerp(m.hipY, 0.27, w);
    m.hipY -= 0.75 * m.sunk;
  }
  m.hipY += hop;
  return m;
}

// ---------------------------------------------------------------------------------------------------------------------
// What stands over the head, and the light effects. All of it is unlit quads on a few shared canvases.

const FAR_FROM_M = 34, FAR_AT_M = 42; // the tag hands over to the marker between these
const MARKER_REACH_M = 60; // the marker is drawn no further off than this, at the size of its true distance
const DRAW_BODY_M = 170;
// The ink line is a width on the screen, so it thins with the figure past the first and goes past the second: at 20 m a
// full one would cover a third of the colour a friend is known by.
const INK_FULL_M = 8, INK_M = 45;

function canvasTexture(width, height, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const redraw = (...args) => {
    const ctx = canvas.getContext('2d');
    if (!ctx) return; // no 2D canvas (a test's DOM): the quad stays blank
    ctx.clearRect(0, 0, width, height);
    draw(ctx, ...args);
    map.needsUpdate = true;
  };
  return { map, redraw };
}

const INK = UI.color.ink;
const TAG_W = 512, TAG_H = 144;
const TAG_M = 1.75; // the tag's width at the head, m
const BAR = { x: 106, y: 98, w: 300, h: 26 }; // canvas px, inside the ink

function drawTag(ctx, name, level, colour) {
  let size = 62;
  const font = (px) => `${px}px ${UI.type.family.display.replace(', system-ui', ", 'Smiley Sans', system-ui")}`;
  const room = TAG_W - 40;
  ctx.font = font(size);
  const wide = ctx.measureText(name).width;
  if (wide > room) { size = floor(size * room / wide); ctx.font = font(size); }
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.lineJoin = 'round';
  ctx.lineWidth = 15; ctx.strokeStyle = INK; ctx.strokeText(name, TAG_W / 2, 66);
  ctx.fillStyle = '#FFF9EC'; ctx.fillText(name, TAG_W / 2, 66);
  ctx.fillStyle = INK;
  ctx.beginPath(); ctx.roundRect(BAR.x - 9, BAR.y - 9, BAR.w + 18, BAR.h + 18, 18); ctx.fill();
  ctx.fillStyle = UI.color.slot; ctx.fillRect(BAR.x, BAR.y, BAR.w, BAR.h);
  // The level, on a gem of the friend's colour at the bar's head.
  const cx = BAR.x - 12, cy = BAR.y + BAR.h / 2;
  const gem = (r, fill) => {
    ctx.fillStyle = fill; ctx.beginPath();
    ctx.moveTo(cx, cy - r); ctx.lineTo(cx + r, cy); ctx.lineTo(cx, cy + r); ctx.lineTo(cx - r, cy); ctx.closePath(); ctx.fill();
  };
  gem(38, INK); gem(29, colour);
  if (level > 0) {
    ctx.font = font(level > 99 ? 20 : 27);
    ctx.lineWidth = 7; ctx.strokeText(String(level), cx, cy + 9);
    ctx.fillStyle = '#FFF9EC'; ctx.fillText(String(level), cx, cy + 9);
  }
}

function drawIcon(ctx, parts, bubble) {
  if (bubble) {
    const plate = (inset, fill) => {
      ctx.fillStyle = fill; ctx.beginPath();
      ctx.roundRect(8 + inset, 8 + inset, 144 - inset * 2, 128 - inset * 2, 36 - inset); ctx.fill();
      ctx.beginPath(); ctx.moveTo(58 + inset, 128 - inset); ctx.lineTo(80, 156 - inset * 1.6); ctx.lineTo(102 - inset, 128 - inset); ctx.fill();
    };
    plate(0, INK); plate(8, '#FFF6E2');
    ctx.translate(35, 27); ctx.scale(1.4, 1.4);
  } else ctx.scale(2.5, 2.5);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const pass = (grow, ink) => {
    for (const { d, c, w } of parts) {
      const path = new Path2D(d);
      ctx.strokeStyle = ink || c; ctx.fillStyle = ink || c;
      if (w || grow) { ctx.lineWidth = (w || 0) + grow; ctx.stroke(path); }
      if (!w) ctx.fill(path);
    }
  };
  if (!bubble) pass(5, INK);
  pass(0, null);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

let shared = null;
/** The pictures, geometry and light every friend shares, made with the first friend and kept. */
function sharedParts() {
  if (shared) return shared;
  const picture = (parts, bubble) => { const c = canvasTexture(160, 160, drawIcon); c.redraw(parts, bubble); return c.map; };
  const icons = Object.fromEntries(Object.entries(EMOTES).map(([kind, e]) => [kind, picture(e.icon, true)]));
  const glow = canvasTexture(64, 64, (ctx) => {
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.22, 'rgba(255,255,255,0.75)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.22)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
  });
  glow.redraw();
  const marker = canvasTexture(96, 128, (ctx) => {
    // A white gem over a chevron, tinted by the material; the ink stays ink.
    const gem = (r, fill) => { ctx.fillStyle = fill; ctx.beginPath(); ctx.moveTo(48, 46 - r); ctx.lineTo(48 + r * 0.86, 46); ctx.lineTo(48, 46 + r); ctx.lineTo(48 - r * 0.86, 46); ctx.closePath(); ctx.fill(); };
    gem(45, INK); gem(31, '#FFFFFF');
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const [w, c] of [[24, INK], [10, '#FFFFFF']]) {
      ctx.strokeStyle = c; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(26, 96); ctx.lineTo(48, 114); ctx.lineTo(70, 96); ctx.stroke();
    }
  });
  marker.redraw();
  const quad = new THREE.PlaneGeometry(1, 1);
  const fill = new THREE.PlaneGeometry(1, 1).translate(0.5, 0, 0); // grows from its left edge
  // The blade's path: a crescent lying flat, bright at its leading end (angle 0) and at its rim.
  const arc = new THREE.RingGeometry(0.75, 1.72, 28, 3, 0, 2.5);
  const p = arc.attributes.position, tint = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const r = hypot(p.getX(i), p.getY(i)), a = atan2(p.getY(i), p.getX(i));
    tint.fill(clamp01(1 - a / 2.5) ** 1.4 * clamp01((r - 0.75) / 0.97) ** 1.2, i * 3, i * 3 + 3);
  }
  arc.setAttribute('color', new THREE.BufferAttribute(tint, 3));
  arc.rotateX(PI / 2);
  shared = { icons, asleep: picture(ASLEEP_ICON, false), glow: glow.map, marker: marker.map, quad, fill, arc };
  return shared;
}

const SPELL = { fireball: MAGIC.fire, iceball: MAGIC.ice, lightning: MAGIC.lightning, arcane: MAGIC.arcane, fire: MAGIC.fire, ice: MAGIC.ice };
const spellHex = (spell) => (Object.hasOwn(SPELL, spell) ? SPELL[spell] : MAGIC.default);

const _cam = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _to = new THREE.Vector3();
const _p = new THREE.Vector3();
const _tilt = new THREE.Quaternion(), _level = new THREE.Quaternion(), _none = new THREE.Quaternion(), _up = new THREE.Vector3(0, 1, 0);
/** How much of the deck's slope whoever stands on it takes on: the rest they lean against. */
const LEANS = 0.55;
const _danger = new THREE.Color(UI.color.danger);

/** A quad over the world: drawn last, through whatever stands before it, so a friend is found behind a hill. */
const Over = React.forwardRef(function Over({ geometry, map = null, color = '#ffffff', order = 0, visible = true, ...props }, ref) {
  return (
    <mesh ref={ref} geometry={geometry} renderOrder={900 + order} visible={visible} {...props}>
      <meshBasicMaterial map={map} color={color} transparent depthTest={false} depthWrite={false} fog={false} />
    </mesh>
  );
});

function Friend({ f }) {
  const colour = colourHex(f.colour);
  const name = cleanName(f.name);
  const look = (name[0] * 7 + name[1]) % FACES.length;
  const parts = sharedParts();
  const bones = useMemo(makeBones, []);
  const m = useMemo(makeMotion, []);
  const root = useRef(null), body = useRef(null), beast = useRef(null), arc = useRef(null), glow = useRef(null);
  const tag = useRef(null), plate = useRef(null), bar = useRef(null), bubble = useRef(null), marker = useRef(null);
  const label = useMemo(() => canvasTexture(TAG_W, TAG_H, drawTag), []);
  const shown = useRef({ a: -1, b: -1, level: -1, locale: '', colour: '', emote: '', element: '', spell: '' });
  const own = useMemo(() => new THREE.Color(colour), [colour]);
  const drawn = useRef({ lit: [], ink: [], inkPx: [], held: null });
  const weapon = useCallback(() => f.weapon, [f]);
  const built = useShadersBuilt(body, bones, null, BONES);
  // The friend as they stand on the ship: the same record but for the place, which is their place on her decks.
  const sailor = useMemo(() => Object.assign(Object.create(f), { x: 0, y: 0, z: 0, yaw: 0, steers: false, rudder: 0 }), [f]);

  // What the frame turns on and off or tints, found once: the outlines have mounted by a parent's layout effect.
  useLayoutEffect(() => {
    const d = { lit: [], ink: [], inkPx: [], held: null };
    body.current.traverse((o) => {
      if (!o.isMesh) return;
      if (o.name === 'friend-held') d.held = o;
      if (o.material.userData.rim) d.lit.push(o.material);
      else if (o.material.uniforms?.thickness) { d.ink.push(o); d.inkPx.push(o.material.uniforms.thickness.value); }
    });
    drawn.current = d;
  }, [colour, look]);
  useEffect(() => () => { bones.skeleton.dispose(); label.map.dispose(); }, [bones, label]);
  // The display face loads with the page, but a first friend can beat it: draw the name again once it is in.
  useEffect(() => {
    let live = true;
    document.fonts?.load?.("62px 'Lilita One'").then(() => { if (live) shown.current.a = -1; }, () => {});
    return () => { live = false; };
  }, []);

  useFrame(({ camera }, delta) => {
    const now = performance.now();
    const s = shown.current, d = drawn.current;
    // Aboard, everything about their body is the ship's: their stride is measured on her planks, and she is asked where they
    // are now, after she has moved, so they stand as still on her as she does under them.
    const ship = f.deck ? GameMethods.ship : null;
    let x = num(f.x), y = num(f.y), z = num(f.z), facing = num(f.yaw);
    if (ship) {
      const hull = ship.hull();
      sailor.x = f.deck.x; sailor.y = f.deck.y; sailor.z = f.deck.z;
      sailor.steers = useGameStore.getState().helm === f.id;
      sailor.yaw = sailor.steers ? 0 : f.deck.yaw;
      sailor.rudder = hull.rudder;
      ship.onShip(f.deck, _p);
      x = _p.x; y = _p.y + EYE_OVER_FEET_M; z = _p.z;
      facing = sailor.yaw + hull.yaw;
    }
    stepMotion(m, ship ? sailor : f, delta, now);
    const feet = y - EYE_OVER_FEET_M;
    camera.getWorldPosition(_cam);
    camera.getWorldQuaternion(_q);
    const dist = hypot(x - _cam.x, y - _cam.y, z - _cam.z);
    const alive = f.alive !== false;

    root.current.position.set(x, feet, z);
    root.current.rotation.set(0, facing + PI, 0); // the camera looks down -Z, the body faces +Z
    if (ship) {
      _level.setFromAxisAngle(_up, ship.hull().yaw);
      _tilt.copy(ship.turn).multiply(_level.invert()).slerp(_none, 1 - LEANS);
      root.current.quaternion.premultiply(_tilt);
    }
    root.current.visible = dist < DRAW_BODY_M;

    const form = alive && Object.hasOwn(BEAST_FORMS, f.beast) ? beastGeometry(f.beast) : null;
    body.current.visible = built && !form && m.sunk < 0.999;
    beast.current.visible = !!form;
    if (form) {
      if (s.element !== f.beast) {
        s.element = f.beast;
        beast.current.geometry = form.geometry;
        beast.current.material.color.set(form.parts.bodyColor);
        const rim = beast.current.material.userData.rim;
        rim.uRimColor.value.set(form.parts.glowColor);
        rim.uRimStrength.value = 1.15 * BEAST_GLOW * form.parts.rimBoost;
      }
      const lunge = envelope(since(f.swingAt, now), 0.08, 0.22, 0.36);
      const bound = abs(sin(m.phase)) * m.move;
      beast.current.position.set(0, form.lift + 0.16 * bound, 0.45 * lunge);
      beast.current.rotation.set(0.08 * sin(m.phase * 2) * m.move + 0.28 * lunge - num(f.pitch) * 0.2, 0, 0.05 * sin(m.phase) * m.move);
      beast.current.material.userData.rim.uFlash.value = m.flash;
    } else {
      const { pose } = m, { list } = bones;
      for (let i = 0; i < list.length; i++) list[i].rotation.set(pose[i * 3], pose[i * 3 + 1], pose[i * 3 + 2]);
      list[0].position.set(m.hipX, m.hipY, m.hipZ);
      if (d.held) d.held.visible = f.held === true;
      const light = 1 - 0.5 * m.away;
      for (let i = 0; i < d.lit.length; i++) {
        d.lit[i].color.setScalar(light);
        d.lit[i].userData.rim.uFlash.value = m.flash;
      }
      const thin = min(1, INK_FULL_M / dist);
      for (let i = 0; i < d.ink.length; i++) {
        d.ink[i].visible = dist < INK_M;
        d.ink[i].material.uniforms.thickness.value = d.inkPx[i] * thin;
      }
    }

    // The blade's light, on the plane the blade cuts.
    const a = arc.current;
    a.visible = m.arc > 0.01 && !form;
    if (a.visible) {
      a.material.color.set(swingLight(f.weapon));
      a.material.opacity = 0.85 * m.arc;
      const k = m.arcSpin;
      // The crescent trails its leading end, which angle 0 (+X, the body's left) carries round with the hand.
      if (m.arcStep === 4) { // stood on edge: from over the head, forward and down
        a.position.set(-0.12, 1.1, 0.1);
        a.scale.set(1, 1, -1);
        a.rotation.set(lerp(-0.4, 2.0, k), 0, PI / 2);
      } else {
        const back = m.arcStep === 2;
        a.position.set(0, m.arcStep === 3 ? 1.02 : 1.22, 0.05);
        a.scale.set(1, 1, back ? -1 : 1);
        a.rotation.set(m.arcStep === 3 ? 0.06 : 0.16, 0, m.arcStep === 3 ? 0 : -0.24);
        a.rotation.y = m.arcStep === 3 ? -PI + 2 * PI * k : lerp(-PI, 0.35, k);
      }
    }

    // One soft light: a downed friend's place, a beast's heart, or the spell in the hand.
    const g = glow.current;
    const ghost = m.sunk;
    g.visible = root.current.visible && (ghost > 0.01 || !!form || m.cast > 0.01);
    if (g.visible) {
      const pulse = 1 + 0.12 * sin(now * 0.003);
      if (ghost > 0.01) {
        g.position.set(x, feet + 0.45 + 0.06 * sin(now * 0.0016), z);
        g.material.color.copy(own); g.material.opacity = 0.75 * ghost; g.scale.setScalar(1.5 * pulse);
        s.spell = '';
      } else if (form) {
        const [cx, cy, cz] = form.parts.core.pos;
        _p.set(cx, cy, cz + 0.2).applyMatrix4(beast.current.matrix).applyAxisAngle(THREE.Object3D.DEFAULT_UP, root.current.rotation.y);
        g.position.set(x + _p.x, feet + _p.y, z + _p.z);
        if (s.spell !== f.beast) { s.spell = f.beast; g.material.color.set(form.parts.glowColor).multiplyScalar(1.6); }
        g.material.opacity = 0.9; g.scale.setScalar(form.parts.core.radius * 5 * pulse * (1 + 1.2 * m.cast));
      } else {
        root.current.updateMatrixWorld();
        g.position.set(0, -0.72 * SCALE, 0.05).applyMatrix4(bones.list[B.foreL].matrixWorld);
        if (s.spell !== f.spell) { s.spell = f.spell; g.material.color.set(spellHex(f.spell)).multiplyScalar(1.4); }
        g.material.opacity = m.cast; g.scale.setScalar(0.3 + 0.55 * m.cast);
      }
      g.quaternion.copy(_q);
    }

    // Over the head. A quad's size follows its distance, so near or far the name reads the same.
    const tall = form ? max(1.5, form.parts.height) + 0.4 : 2.35;
    const top = feet + lerp(lerp(tall, 1.8, m.away), 1.3, m.down);
    const near = 1 - ease((dist - FAR_FROM_M) / (FAR_AT_M - FAR_FROM_M));
    const size = max(1, dist / 7.5);
    tag.current.visible = near > 0.01;
    if (tag.current.visible) {
      const locale = useGameStore.getState().locale || 'en';
      const level = num(f.level) | 0;
      const n = f.name;
      const na = Array.isArray(n) ? n[0] : 0, nb = Array.isArray(n) ? n[1] : 0;
      if (s.a !== na || s.b !== nb || s.level !== level || s.locale !== locale || s.colour !== colour) {
        s.a = na; s.b = nb; s.level = level; s.locale = locale; s.colour = colour;
        label.redraw(nameText(n, locale), level, colour);
      }
      tag.current.position.set(x, top + 0.28 * size, z);
      tag.current.quaternion.copy(_q);
      tag.current.scale.setScalar(size);
      const seen = near * (1 - 0.35 * m.away);
      plate.current.material.opacity = seen;
      const health = alive ? clamp01(num(f.health, 1)) : 0;
      bar.current.visible = health > 0;
      bar.current.scale.x = max(0.001, health) * BAR.w / TAG_W * TAG_M;
      bar.current.material.color.copy(health < 0.25 ? _danger : own);
      bar.current.material.opacity = seen;

      const e = f.emote;
      const at = e && Object.hasOwn(EMOTES, e.kind) ? since(e.at, now) * 1000 : Infinity;
      const says = at >= 0 && at < EMOTE_MS && alive;
      const asleep = !says && m.away > 0.5;
      bubble.current.visible = says || asleep;
      if (bubble.current.visible) {
        const picture = says ? e.kind : 'asleep';
        if (s.emote !== picture) { s.emote = picture; bubble.current.material.map = says ? parts.icons[e.kind] : parts.asleep; }
        const k = clamp01(at / 200);
        const pop = says ? (1 + 1.1 * (1 - k) * k * 2) * ease(k * 1.6) : 0.62;
        bubble.current.scale.setScalar(max(0.01, 0.86 * pop));
        bubble.current.position.set(asleep ? 0.42 : 0, (asleep ? 0.42 : 0.68) + (asleep ? 0.05 * sin(now * 0.0016) : 0.02 * sin(now * 0.005)), 0.02);
        bubble.current.material.opacity = near * (says ? clamp01((EMOTE_MS - at) / 250) : 0.9);
      }
    }

    // Past the tag's reach, a mark of constant size in their colour.
    const mk = marker.current;
    mk.visible = near < 0.99 || ghost > 0.01;
    if (mk.visible && near > 0.5) { // the place a downed friend rises from
      mk.position.set(x, feet + 0.62 + 0.05 * sin(now * 0.0016), z);
      mk.quaternion.copy(_q);
      const tall = max(0.6, dist * 0.04);
      mk.scale.set(tall * 0.75, tall, 1);
      mk.material.opacity = 0.9 * ghost;
    } else if (mk.visible) {
      _to.set(x - _cam.x, top + 0.3 - _cam.y, z - _cam.z);
      const reachM = min(dist, MARKER_REACH_M);
      mk.position.copy(_cam).addScaledVector(_to.normalize(), reachM);
      mk.quaternion.copy(_q);
      const px = 2 * reachM / camera.projectionMatrix.elements[5]; // the view's height, m, at the marker
      mk.scale.set(px * 0.036 * 0.75, px * 0.036, 1);
      mk.material.opacity = (1 - near) * (alive ? 0.95 : 0.55);
    }
  });

  return (
    <group name="friend" userData={{ friend: f.id }}>
      <group ref={root}>
        <group ref={body} visible={built}>
          <FriendBody colour={colour} look={look} bones={bones} weapon={weapon} />
        </group>
        <FriendKite m={m} over={EYE_OVER_FEET_M} />
        <mesh ref={beast} visible={false} castShadow geometry={beastGeometry('fire').geometry}>
          <MobToonMaterial color="#ffffff" vertexColors />
        </mesh>
        <mesh ref={arc} geometry={parts.arc} visible={false} renderOrder={5}>
          <meshBasicMaterial vertexColors transparent depthWrite={false} side={THREE.DoubleSide} forceSinglePass blending={THREE.AdditiveBlending} toneMapped={false} fog={false} />
        </mesh>
      </group>
      <mesh ref={glow} geometry={parts.quad} visible={false} renderOrder={6}>
        <meshBasicMaterial map={parts.glow} transparent depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} fog={false} />
      </mesh>
      <group ref={tag} visible={false} name="friend-tag">
        <Over ref={plate} geometry={parts.quad} map={label.map} scale={[TAG_M, TAG_M * TAG_H / TAG_W, 1]} />
        <Over ref={bar} geometry={parts.fill} order={1}
          position={[(BAR.x / TAG_W - 0.5) * TAG_M, (0.5 - (BAR.y + BAR.h / 2) / TAG_H) * TAG_M * TAG_H / TAG_W, 0.005]}
          scale={[1, BAR.h / TAG_W * TAG_M, 1]} />
        <Over ref={bubble} geometry={parts.quad} map={parts.asleep} order={2} visible={false} />
      </group>
      <Over ref={marker} geometry={parts.quad} map={parts.marker} color={colour} order={3} visible={false} name="friend-marker" />
    </group>
  );
}

/**
 * Every friend in the world. `friends` returns the session's live records; `version` is a number that changes when one
 * joins or leaves, or changes name or colour, and is the only thing that renders React again.
 */
function Friends({ friends }) {
  const list = friends?.() ?? [];
  return <group name="friends">{list.map((f) => (f ? <Friend key={f.id} f={f} /> : null))}</group>;
}

export default memo(Friends, (a, b) => a.version === b.version);
