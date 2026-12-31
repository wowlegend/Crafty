// fightView.ts: where the eye is. The player looks from the hero's head, always: every ray, shot and dig leaves from there, along the look.
// What is on the screen is laid on the camera at the end of the controller's frame and taken off again at the start of the next, so nothing
// that aims, turns or measures ever meets it: a blow's kick, and from behind, the step back over the right shoulder. The sight is then
// moved to where the hero's own line of aim lands on this picture, so both views aim alike.
import { addAfterEffect, addEffect } from '@react-three/fiber';
import { Vector3, type Object3D, type PerspectiveCamera } from 'three';
import { EYE_HEIGHT_M } from '../combat/swingOrigin.ts';
import { mobsQuery } from '../ecs/world.ts';
import type { PlayerId } from '../net/messages.ts';
import { standsOff } from '../render/playerEye.ts';
import { cutaway, lookPast, MIDDLE, sightline } from '../render/seeThrough.ts';
import { moveSight } from '../input/reticle.ts';
import { secondHands } from '../input/secondHands.ts';
import { playerFight } from './playerFight.ts';
import { wrap } from './fighter.ts';
import type { Off } from './shake.ts';
import { form, reshaped } from '../powers/form.ts';
import { viewNow } from './viewPick.ts';
import { isDancing } from '../game/dances.ts';

export const fightLook = {
  /** How far the eye stands off now, 0 in the head to 1 behind. What is drawn for one view asks this and not what was picked: a wall can bring the eye in. */
  out: 0,
  /** Which way the body stands as it is drawn from outside, as a camera's turn. */
  turned: 0,
  /** How far round the hero it has come from where the player looks, so that hero and foe stand side by side: what "ahead" means turns with it. */
  round: 0,
  /** The roar's own camera has the picture: it draws back from the hero's eye and comes home to it. */
  staged: false,
  /** Until when (performance.now) the hands are at work, digging or building, or aim something held: the eye comes in over the shoulder. */
  workUntil: 0,
  /** A line is in the water: the float and what pulls at it stay in the picture. */
  angling: false,
};
const hands: Record<'R' | 'L' | 'blade', Vector3> = { R: new Vector3(), L: new Vector3(), blade: new Vector3() };
let drawn = false;
export const handsAt = (on: boolean) => { drawn = on; };
/** Where the hero's hand (or the tip of what it holds) is drawn now, in either view: light and thrown things start there. False while the hero is not. */
export function castPoint(which: keyof typeof hands, out: Vector3): boolean { if (drawn) out.copy(hands[which]); return drawn; }
/** The hero's body says where they are, each frame it is drawn (FightHero.tsx), and which bone holds the blade: along its +z, `HELD_SIZE` as long as in the first-person hand. */
export const handsNow = hands;
export const grip = {
  R: null as Object3D | null,
  /** Its weapon is away: thrown, or put by for a rod. */
  bare: false,
  /** The same of each friend who is drawn near here, the weapon in it, and their free hand, that casts. */
  theirs: new Map<PlayerId, { hand: Object3D; weapon: string | null | undefined; palm: Object3D }>(),
  /** Called once a hand is where this frame draws it, a friend's (`who`) or the hero's own: for what is fast to the blade and yet lies in the world. */
  posed: null as ((hand: Object3D, dt: number, who?: PlayerId) => void) | null,
};

const laid: Off = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, fov: 0 };
let on_: PerspectiveCamera | null = null; // the camera that wears it now
let seen: PerspectiveCamera | null = null;
function wear(camera: PerspectiveCamera, sign: 1 | -1) {
  camera.position.x += sign * laid.x; camera.position.y += sign * laid.y; camera.position.z += sign * laid.z;
  camera.rotation.y += sign * laid.yaw; camera.rotation.x += sign * laid.pitch; camera.rotation.z += sign * laid.roll;
  camera.fov += sign * laid.fov;
}
/** Another lens in place of the one just laid on, for the same frame: it comes off as that does. */
export function layLens(camera: PerspectiveCamera, to: { x: number; y: number; z: number; yaw: number; pitch: number; fov: number }) {
  if (!on_) { laid.x = laid.y = laid.z = laid.yaw = laid.pitch = laid.roll = laid.fov = 0; on_ = camera; standsOff(true); }
  const { position: p, rotation: r } = camera;
  laid.x += to.x - p.x; laid.y += to.y - p.y; laid.z += to.z - p.z;
  laid.yaw += to.yaw - r.y; laid.pitch += to.pitch - r.x; laid.roll -= r.z; laid.fov += to.fov - camera.fov;
  p.set(to.x, to.y, to.z); r.set(to.pitch, to.yaw, 0); camera.fov = to.fov;
  camera.updateProjectionMatrix();
}
/** Takes the last frame's off the camera. */
export function unseeFight() { if (on_) { wear(on_, -1); on_ = null; standsOff(false); } }
/**
 * A key, a click or a finger comes between two frames and finds the camera in the hero's head; the systems that run before the Player's loop
 * find it where the last picture was taken. Returns the way to stop.
 */
export function stepOutBetweenFrames(): () => void {
  const off = [addAfterEffect(() => { if (on_) { seen = on_; unseeFight(); } }), addEffect(() => { if (seen) { on_ = seen; seen = null; wear(on_, 1); standsOff(true); } })];
  return () => { for (const f of off) f(); unseeFight(); seen = null; };
}

/** Turns the way the hero's eye looks into the way ahead on the screen: the walk, the dodge and the ledge go by what the player sees. */
export const aheadOnScreen = (way: Vector3) => way.applyAxisAngle(UP, fightLook.round * fightLook.out);
const UP = new Vector3(0, 1, 0), DOWN = new Vector3(0, -1, 0);
/** Metres the lens keeps over the ground beyond the ball it is swept with: in the grass it saw blades, and what lies on the land edge on. */
const KEEPS = 0.6;

interface P3 { x: number; y: number; z: number }
/** What is asked of the world: how far a ball goes from a point one way before it meets rock, whether a wall that opens before the lens is on the way, how far off what the player aims at is, and how high the water stands in a column, or a ship's planks. */
export interface Room { sweep(from: P3, dir: P3, far: number): number | null; veiled(from: P3, dir: P3, far: number): boolean; ahead(from: P3, dir: P3, far: number): number | null; face(at: P3): number | null }

/** Metres back, right and over the eye's own height; how far round; degrees off the field of view; a nod down. */
interface Stand { back: number; side: number; up: number; round: number; fov: number; nod: number }
const WALK: Stand = { back: 2.9, side: 0.55, up: 0.16, round: 0, fov: -4, nod: 0.04 };
const FIGHT: Stand = { back: 2.6, side: 0.92, up: 0.1, round: 0.42, fov: -16, nod: 0.17 }; // both on their feet in the picture, and no more sky than fight
const WORK: Stand = { back: 1.7, side: 0.62, up: 0.08, round: 0, fov: -8, nod: 0 };
/** An upright phone sees a third of the width: hero and foe can't stand side by side there, so the eye goes up and back and the foe stands beyond the hero. */
const TALL: Stand[] = [
  { back: 4.4, side: 0.4, up: 0.95, round: 0.32, fov: -9, nod: 0.22 },
  { back: 2.7, side: 0.4, up: 0.5, round: 0, fov: -8, nod: 0.08 },
  { back: 4.2, side: 0.3, up: 0.8, round: 0, fov: -6, nod: 0.2 },
];
/** Over the angler's shoulder, with the water before them. */
const ANGLE: Stand = { back: 3, side: 0.8, up: 0.18, round: 0, fov: 0, nod: 0 }, ANGLE_TALL: Stand = { back: 4.2, side: 0.5, up: 0.7, round: 0, fov: 0, nod: 0.1 };
const WIDE = [FIGHT, WORK, WALK], mix: Stand = { ...WALK };
/** The stand for this shape of picture: all of the upright one below 0.6 wide, all of the wide one from a square on. */
function pick(a: Stand, b: Stand, aspect: number): Stand {
  const t = narrow = Math.max(0, Math.min(1, (1 - aspect) / 0.4));
  for (const k of Object.keys(mix) as (keyof Stand)[]) mix[k] = a[k] + (b[k] - a[k]) * t;
  return mix;
}
const afoot = (which: number, aspect: number) => pick(WIDE[which], TALL[which], aspect);
/** How upright the picture is, 0 to 1: there the nod always counts, so that the hero stands over the thumbs and not behind them. */
let narrow = 0;
/** Under the kite, and in the water or the saddle: further off, and nothing to stand beside. */
const KITE: Stand = { back: 4.6, side: 0.2, up: 0.75, round: 0, fov: 0, nod: 0.12 };
/** On a vine or a ladder they look up it: from no higher than they are, or they would be under the picture's edge. */
const CLIMB: Stand = { back: 4, side: 0.45, up: -0.35, round: 0, fov: 0, nod: -0.06 };
/** The end of a foe: in close and low, from the side, until the blow; then it draws back to see them fly. */
const END: Stand = { back: 2.15, side: 1.1, up: -0.38, round: 0.85, fov: -24, nod: 0.02 },
  /** On an upright phone there is no beside: from over the shoulder, the one before the other. */
  END_TALL: Stand = { back: 3.3, side: 0.62, up: 0.2, round: 0.42, fov: -14, nod: 0.12 };
/** Two play on the one screen: it stands further off, so that both can see where they go. */
const TWO = { back: 1.7, up: 0.4 };
/** Beaten: the eye leaves them, up and back and slowly round. */
const FALLEN: Stand = { back: 4.3, side: 0.1, up: 1.7, round: 0, fov: -6, nod: 0.38 };
/** Round somebody who dances, the whole of them in sight. */
const DANCES: Stand = { back: 3.9, side: 0, up: 0.3, round: 0, fov: -4, nod: 0.05 };
const SWIM: Stand = { back: 4, side: 0.3, up: 1.05, round: 0, fov: -2, nod: 0.15 };
/** Behind the wings of the dragon the player is, and off to one side: its fire and whom it burns are past its neck. */
const WINGED: Stand = { back: 9, side: 5.2, up: 4.6, round: 0, fov: -9, nod: 0 }, WINGED_TALL: Stand = { back: 12, side: 0.8, up: 6.4, round: 0, fov: -2, nod: 0.1 };
/** A great blow that is held for draws the eye in, the more there is in it: a share of the way to the hero, metres down and degrees of field; and a lean. */
const DRAWS = { in: 0.2, down: 0.1, fov: -8, roll: 0.022 };
let drawnIn = 0;
/** How far down it looks over a giant's shoulder or a dragon's wings: what they fight is below them. */
const LOOKS_DOWN = 0.07;
/** Below the face: close over the diver, so that the lens is under it too. */
const DIVE: Stand = { back: 2.8, side: 0.4, up: 0.12, round: 0, fov: -2, nod: 0.05 };
/** How far off the water's face or the planks the lens keeps, metres, and how near a diver it may come for it. */
const DRY = 0.3, STRIDE = 1;
const SEAT: Stand = { back: 4.4, side: 0.35, up: 0.5, round: 0, fov: -2, nod: 0.06 };
const now: Stand = { ...WALK };
let boom = WALK.back, tight = false, lay = false, danced = false, roundV = 0, toeX = 0, toeY = 0, over = 1, still = 1, rise = 0, under = 0, lastYaw = 0; // `under`: metres of its height a ceiling keeps from it
/** How far over the hero the eye has gone up from what is behind them, radians; where it is going; and what it tries. */
let climb = 0, wantClimb = 0, angled = false, clears = 0; // `clears`: metres it is held up off the ground under it
/** What it takes to have both of them in the picture from their feet to their heads, where a hill or a giant's height has them out of it: a tilt, radians, and metres further back. */
let tilt = 0, stretch = 0;
/** And a turn, radians, after whoever is on their way down. */
let pan = 0;
/** Seen from behind, the one who strikes hides the one who is struck: the nearer the two are, the further round the eye goes, until they stand this far apart across the picture, metres. */
const ABREAST = 0.84;
/** When the last of them is down the eye stays where it is this long, seconds, and sees them fall: behind the hero their back would hide it. */
const WATCHES = 0.95;
let lately = 9; // since there was somebody to fight, seconds
const TILTS = 0.34, STRETCHES = 2.6;
const CLIMBS = [0.45, 0.9], ANGLER_CLIMBS = [0.25, 0.45]; // an angler looks out over the water, not down at their feet
const FAR = 60;
/** The eye over the soles (FightHero.tsx). */
const EYE_M = 0.95 + EYE_HEIGHT_M;
/** A wall or a roof between the lens and the hero opens at once, and stays open this long after the last of it, seconds: a row of posts doesn't flicker. */
const OPENS = 11, SHUTS = 3.5, STAYS_OPEN = 0.4;
let open = 0;
const _p = new Vector3(), _at = new Vector3(), _way = new Vector3(), _head = new Vector3();
function cut(at: P3, lens: Vector3, dt: number, room: Room) {
  const far = _way.set(lens.x - at.x, lens.y - at.y, lens.z - at.z).length();
  open = far > 0.3 && room.veiled(at, _way.divideScalar(far), far) ? STAYS_OPEN : open - dt;
  cutaway.value += ((open > 0 ? 1 : 0) - cutaway.value) * (1 - Math.exp(-dt * (open > 0 ? OPENS : SHUTS)));
}

/** Someone else has the camera, for a film or a title: nothing of the fight's is on it. */
export function skipFight(camera: PerspectiveCamera) {
  if (fightLook.out) camera.updateProjectionMatrix();
  fightLook.out = fightLook.round = roundV = tilt = stretch = pan = 0; tight = false; lately = 9;
  playerFight.behind = false;
  sightline.value.w = 0;
  moveSight(0, 0);
}

/** Lays this frame's on. `on`: the player is on foot. */
export function seeFight(camera: PerspectiveCamera, on: boolean, dt: number, juice: number, room: Room) {
  const { shake } = playerFight, { rotation, position: p } = camera;
  shake.amount = juice;
  const o = shake.step(dt), changed = reshaped(), fallen = playerFight.doing === 'fallen', dances = isDancing(playerFight.doing), behind = on && (changed || fallen || dances || viewNow() === 'behind'); // a body not their own is seen from outside
  // A giant's eye is as high over the ground as a giant's is, and everything it stands off by is a giant's too.
  const size = form.tall, lift = EYE_M * (size - 1);
  const want = behind && (changed || !tight) ? 1 : 0;
  fightLook.out += (want - fightLook.out) * (1 - Math.exp(-dt * 9));
  if (Math.abs(want - fightLook.out) < 0.002) fightLook.out = want;
  playerFight.behind = fightLook.out > 0.5;
  if (!on && !fightLook.out) { fightLook.round = roundV = 0; tight = false; sightline.value.w = 0; moveSight(0, 0); camera.updateProjectionMatrix(); return; }
  if (lay && !fallen) fightLook.round = roundV = 0; // they rise somewhere else: nothing has to turn back what it went round them while they lay
  lay = fallen;
  // It went round a dancer, whole turns of it: back by the shorter way.
  if (danced && !dances) fightLook.round = wrap(fightLook.round);
  danced = dances;
  const k = fightLook.out, cp = Math.cos(rotation.x), sp = Math.sin(rotation.x);
  drawnIn += (playerFight.filled ** 1.3 - drawnIn) * (1 - Math.exp(-dt * (playerFight.filled > drawnIn ? 7 : 11)));
  let right = o.x, up = o.y + lift, ahead = o.z, yaw = o.yaw, pitch = o.pitch, c = Math.cos(rotation.y), s = Math.sin(rotation.y);

  if (behind || k > 0) {
    // Whether the hero's head is under the water that the lens would hang in, and how much of the way back leaves it on the same side.
    const face = room.face({ x: p.x + s * cp * now.back, y: p.y, z: p.z + c * cp * now.back }), dives = face !== null && p.y < face;
    const foe = playerFight.foes.focus(), gap = foe && !foe.dead ? Math.hypot(foe.x - p.x, foe.z - p.z) : 99, tall = foe ? foe.shape[1].b[1] + foe.shape[1].r : 0;
    const fighting = gap < 4.5 + tall * 0.5, { doing } = playerFight;
    lately = fighting ? 0 : playerFight.ending ? Math.min(lately, 0.2) : lately + dt;
    const watches = !fighting && lately < WATCHES && !fallen && !doing, stand = form.dragon > 0 ? pick(WINGED, WINGED_TALL, camera.aspect) : playerFight.ending > 0 && playerFight.ending < 1.12 ? pick(END, END_TALL, camera.aspect) : fallen ? FALLEN : dances ? DANCES : doing === 'hang' ? KITE : doing === 'climb' ? CLIMB : doing === 'ride' ? SEAT : doing === 'swim' ? (dives ? DIVE : SWIM) : fightLook.angling ? pick(ANGLE, ANGLE_TALL, camera.aspect) : afoot(fighting || watches ? 0 : performance.now() < fightLook.workUntil ? 1 : 2, camera.aspect), big = fighting ? Math.max(0, Math.min(3.4, (tall - 2.2) * 1.3)) : 0, two = secondHands() ? 1 : 0;
    const ending = playerFight.ending, ease = 1 - Math.exp(-dt * (ending ? (ending < 1.12 ? 9 : 4) : fallen ? 0.9 : 5));
    // One who comes close is not let fill the picture, and a giant is seen from its feet to its head.
    now.back += ((dives && sp < 0 ? Math.min(stand.back, Math.max(STRIDE, (face - DRY - p.y - now.up) / -sp)) : stand.back * (1 - DRAWS.in * drawnIn)) + big + stretch + two * TWO.back + (fighting ? Math.max(0, Math.min(0.9, (2 - gap) * 0.9)) : 0) - now.back) * ease;
    now.side += (stand.side * over - now.side) * ease;
    now.up += (stand.up + two * TWO.up + big * 0.3 - DRAWS.down * drawnIn - now.up) * ease;
    now.fov += (stand.fov + big * 3 - now.fov) * ease;
    now.nod += (stand.nod - big * 0.012 - now.nod) * ease;
    // The eye goes round until hero and foe stand side by side, over whichever shoulder is the shorter way; one far off the look is left there.
    // While the player turns the view themselves it holds still.
    still = Math.abs(wrap(rotation.y - lastYaw)) > dt * 0.35 ? 0 : still + dt;
    lastYaw = rotation.y;
    let faced = false;
    let wantRound = fallen || dances ? fightLook.round + 0.035 : watches ? fightLook.round : 0, shoulder = watches ? over : 1;
    if (fighting && foe) {
      const off = wrap(Math.atan2(-(foe.x - p.x), -(foe.z - p.z)) - rotation.y), wide = stand.round * Math.max(0.7, Math.min(1.8, Math.asin(Math.min(1, ABREAST / Math.max(0.5, gap))) / FIGHT.round));
      faced = Math.abs(off) < 1.1;
      if (faced) {
        const r = off + wide, l = off - wide;
        shoulder = Math.abs(r) < Math.abs(l) + (over > 0 ? 0.35 : -0.15) ? 1 : -1;
        wantRound = shoulder > 0 ? Math.max(0, r) : Math.min(0, l);
      } else { shoulder = over; wantRound = fightLook.round; }
    }
    over = shoulder;
    roundV += ((wantRound - fightLook.round) * 3.2 * Math.min(1, still / 0.35) - roundV) * (1 - Math.exp(-dt * 7));
    fightLook.round += roundV * dt;
    // In the eyes for want of room, the room asked for is where the picture would stand: straight behind there may be some, and it would go out and in for ever.
    const heading = rotation.y + fightLook.round * (tight ? 1 : k);
    c = Math.cos(heading); s = Math.sin(heading);

    // Someone who stands between the eye and the hero, or in the eye's own place: it rises over them and looks down.
    let block = 0;
    for (const f of playerFight.foes.others(faced ? foe : null)) {
      const x = f.x - p.x, z = f.z - p.z, back = x * s + z * c, side = x * c - z * s - now.side * 0.6;
      if (back > 0.2 && back < now.back + 1.1) block = Math.max(block, (1 - Math.max(0, Math.abs(side) - 0.35 - f.shape[1].r * 0.5) / 0.8) * Math.max(1, Math.min(1.9, (f.shape[1].b[1] + f.shape[1].r) / 1.8)));
    }
    rise += (Math.max(0, block) - rise) * (1 - Math.exp(-dt * 4));

    // Up from the head, then off to its side, then back along the look: as far as there is room. A ball that began past a ceiling would meet
    // nothing on its way back, and the picture would be taken from inside the rock.
    // The higher the look past the wings, the lower the eye: they stay in the picture.
    const nowUp = now.up * size * (1 - form.dragon * Math.max(0, Math.min(0.6, 0.24 + sp * 1.5))), nowBack = now.back * size ** 0.86, nowSide = Math.abs(now.side) * size;
    const high = lift + nowUp + rise * 0.95 + (fighting && size < 1.1 ? Math.max(0, boom - stand.back) * 0.3 : 0), roof = high > 0 ? room.sweep(p, UP, high) : null, lost = roof === null ? 0 : high - Math.max(0, roof - 0.02);
    under = lost > under ? lost : under + (lost - under) * (1 - Math.exp(-dt * 5));
    const rose = Math.max(Math.min(0, high), high - under);
    const from = { x: p.x, y: p.y + rose, z: p.z }, to = Math.sign(now.side) || 1, beside = room.sweep(from, { x: c * to, y: 0, z: -s * to }, nowSide), across = to * Math.min(nowSide, beside ?? 99);
    const at = { x: from.x + c * across, y: from.y, z: from.z - s * across };
    const far = (up_: number) => {
      const a = Math.max(-1.4, rotation.x - up_), way = { x: s * Math.cos(a), y: -Math.sin(a), z: c * Math.cos(a) };
      return Math.min(nowBack, room.sweep(at, way, nowBack) ?? nowBack);
    };
    // With its back to something the eye goes up over it and looks down at the hero, before it gives up and goes into their head.
    if (angled !== fightLook.angling) { angled = fightLook.angling; wantClimb = 0; }
    const level = far(0), needs = Math.min(fightLook.angling ? 1.3 : 1.7, nowBack * 0.7);
    if (level >= needs + (wantClimb ? 0.3 : 0) || dives || form.dragon > 0 || size > 1.1) wantClimb = 0;
    else if (!wantClimb || far(wantClimb) < needs) wantClimb = (fightLook.angling ? ANGLER_CLIMBS : CLIMBS).find((u) => far(u) >= needs) ?? 0;
    climb += (wantClimb - climb) * (1 - Math.exp(-dt * 5));
    if (climb < 0.004 && !wantClimb) climb = 0;
    const slope = Math.max(-1.4, rotation.x - climb), sink = Math.sin(slope), dry = face !== null && !dives && sink > 0 ? Math.max(0, (from.y - face - DRY * Math.min(1, sink * 4)) / sink) : nowBack;
    const free = Math.min(climb ? far(climb) : level, dry), could = wantClimb ? Math.max(needs, free) : free;
    boom += (free - boom) * (free < boom ? 1 : 1 - Math.exp(-dt * 5));
    // No room behind: into the eyes, until there is some again.
    tight = tight ? could < Math.min(angled ? 1.3 : 1.5, nowBack) : could < 0.9;
    // Close in, a shoulder's width to the side is half the picture: the nearer the lens has to come, the more it is straight behind their head. (Over water it keeps its height.)
    const wide = Math.min(1, boom / (nowBack * 0.8)), shy = across * wide, over_ = face === null && rose > lift ? lift + (rose - lift) * Math.max(0.25, wide) : rose;
    right += shy * k; up += (over_ - lift - sink * boom) * k; ahead -= Math.cos(slope) * boom * k;
    // A look up, or a rise of the land behind the hero, brings it down to the grass.
    let wantClear = 0;
    if (sink > -0.35 && !dives && !fallen && !form.dragon) {
      const lens = { x: p.x + c * shy + s * Math.cos(slope) * boom, y: p.y + over_ - sink * boom + 0.05, z: p.z - s * shy + c * Math.cos(slope) * boom }, land = room.sweep(lens, DOWN, KEEPS + 0.05);
      if (land !== null) wantClear = KEEPS + 0.05 - land;
      if (wantClear > 0) wantClear = Math.min(wantClear, room.sweep(lens, UP, wantClear) ?? wantClear);
    }
    clears += (wantClear - clears) * (1 - Math.exp(-dt * 7));
    up += clears * k; pitch -= Math.atan2(clears, boom) * 0.6 * k;

    // The eye turns in to what the hero aims at, so the sight stays by the middle.
    const look = { x: -Math.sin(rotation.y) * cp, y: sp, z: -Math.cos(rotation.y) * cp }, d = aimedAt(p, look, room), ease2 = 1 - Math.exp(-dt * 6), toe = 1 - Math.min(1, Math.abs(fightLook.round) * 3);
    toeX += (Math.atan2(shy, boom + d) * toe - toeX) * ease2;
    toeY += (-Math.atan2(Math.min(nowUp + lift, over_), boom + d) * toe - toeY) * ease2;
    yaw += (fightLook.round + toeX) * k; pitch += (toeY - now.nod * Math.max(1 - toe, narrow) - rise * 0.24 - climb * (fightLook.angling ? 0.4 : 0.95) - LOOKS_DOWN * Math.max(form.dragon * 0.8, Math.min(1, (size - 1) / 4))) * k;
    let wantTilt = 0, crowded = -1, wantPan = 0, towers = 0;
    const down = watches && (playerFight.ours.falls?.dyingUntil ?? 0) > performance.now() ? playerFight.ours.falls : null; // not one who fell long ago
    if (down?.felled) {
      // They fly out of a picture that stands still: it turns after them as far as the hero stays in it, and draws back.
      const x = p.x + c * right - s * ahead, z = p.z - s * right - c * ahead, half = Math.atan(Math.tan(((camera.fov + now.fov) * Math.PI) / 360) * camera.aspect) * 0.76;
      const off = (to: { x: number; z: number }) => wrap(Math.atan2(-(to.x - x), -(to.z - z)) - rotation.y - yaw), him = off(down.position), me = off(p);
      wantPan = him > half ? Math.min(him - half, Math.max(0, me + half * 1.25)) : him < -half ? Math.max(him + half, Math.min(0, me - half * 1.25)) : 0;
      crowded = (Math.abs(him - me) / (2 * half) - 1) * boom * 1.6;
      wantTilt = Math.max(0, Math.min(0.2, ((down.felled.y ?? 0) - p.y) * 0.09));
    }
    pan += (wantPan - pan) * (1 - Math.exp(-dt * (wantPan ? 6 : 3)));
    if (fighting && foe && faced && !ending && size < 1.1 && !form.dragon) {
      const x = p.x + c * right - s * ahead, y = p.y + up, z = p.z - s * right - c * ahead, half = ((camera.fov + now.fov) * Math.PI) / 360;
      const rises = (at: number, to: P3) => Math.atan2(at - y, Math.hypot(to.x - x, to.z - z));
      const head = rises(foe.y + tall, foe), feet = Math.min(rises(p.y - EYE_M, p), rises(foe.y, foe)), mid = rotation.x + pitch, top = mid + half * 0.84, low = mid - half * 0.9;
      towers = tall;
      // The foe's head before the hero's shins, and the hero's belt before the foe's head.
      wantTilt = head > top ? Math.min(head - top, Math.max(0, rises(p.y - EYE_M * 0.45, p) - low)) : feet < low ? Math.max(feet - low, head - top) : 0;
      crowded = ((head - feet) / (half * 1.74) - 1) * (gap + boom);
    }
    tilt += (Math.max(-TILTS, Math.min(TILTS, wantTilt)) - tilt) * (1 - Math.exp(-dt * 4.5));
    stretch = Math.max(0, Math.min(Math.max(STRETCHES, towers * 0.65), stretch + crowded * (1 - Math.exp(-dt * (crowded < 0 ? 1 : 3)))));
    pitch += tilt * k; yaw += pan * k;
    _at.set(p.x + look.x * d, p.y + look.y * d, p.z + look.z * d);
  } else { fightLook.round = roundV = climb = wantClimb = clears = tilt = stretch = pan = 0; tight = false; }

  const hx = p.x, hy = p.y - EYE_M + MIDDLE + lift * 0.4, hz = p.z; // the hero's middle: the camera is still in their head
  _head.copy(p);
  laid.x = c * right - s * ahead; laid.y = up; laid.z = -s * right - c * ahead;
  laid.yaw = yaw; laid.pitch = pitch; laid.roll = o.roll + DRAWS.roll * drawnIn * juice;
  laid.fov = o.fov + now.fov * k + DRAWS.fov * drawnIn;
  wear(camera, 1); on_ = camera; seen = null; standsOff(true);
  camera.updateProjectionMatrix();
  if (k > 0.02) {
    camera.updateMatrixWorld();
    lookPast(camera, hx, hy, hz, k);
    cut(_head, p, dt, room);
    _p.copy(_at).project(camera);
    moveSight(_p.z < 1 ? _p.x * k : 0, _p.z < 1 ? _p.y * k : 0);
  } else { sightline.value.w = 0; moveSight(0, 0); }
}

/** After seeFight, for a lens that stands behind them on a boom that is not the fight's, a beast's (player/view.ts): what is before it opens as well. `at`: their
 *  middle; `share`: how far it is out, 0 in their eyes to 1. */
export function seePast(camera: PerspectiveCamera, at: P3, share: number, dt: number, room: Room) {
  camera.updateMatrixWorld();
  lookPast(camera, at.x, at.y, at.z, Math.max(share, sightline.value.w));
  cut(at, camera.position, dt, room);
}

/** How far off what the hero aims at is: rock, or a body on the line. */
function aimedAt(p: P3, look: P3, room: Room): number {
  let d = Math.max(1.5, room.ahead(p, look, FAR) ?? FAR);
  for (const { position: m, health } of mobsQuery.entities) {
    if (!(health > 0)) continue;
    const x = m.x - p.x, y = m.y + 0.4 - p.y, z = m.z - p.z, along = x * look.x + y * look.y + z * look.z;
    if (along > 1 && along < d && x * x + y * y + z * z - along * along < 0.8) d = along;
  }
  return d;
}
