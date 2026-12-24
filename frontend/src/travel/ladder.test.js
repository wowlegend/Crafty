import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import RAPIER from '@dimforge/rapier3d-compat';
import { loadPlace } from '../render/placeModels.ts';
import { modelReader } from '../render/readModel.ts';
import { modelCollider } from '../world/structureColliders.js';
import { WATCHTOWER } from '../world/hubLayout.js';
import { makeLadder, stepLadder } from './ladder.js';
import { onLookout, reachesKite, lookoutWord, opensItself } from './lookout.ts';
import { hillWindAt } from './updrafts.js';
import { liveGear } from './gear.js';

const W = WATCHTOWER;
let world, body, kcc, col;

// The tower as it ships, on flat ground, and the player's own capsule and controller (player/Player.tsx).
beforeAll(async () => {
  await RAPIER.init();
  const file = readFileSync(new URL('../render/models/building-watchtower.glb', import.meta.url));
  const { solid } = await loadPlace('', () => modelReader().parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), ''));
  world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  world.createCollider(RAPIER.ColliderDesc.cuboid(60, 1, 60).setTranslation(W.x, W.y - 1, W.z));
  modelCollider(world, RAPIER, solid, [W.x, W.y, W.z], 0);
  body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
  col = world.createCollider(RAPIER.ColliderDesc.capsule(0.5, 0.4), body);
  kcc = world.createCharacterController(0.05);
  kcc.enableAutostep(1.05, 0.2, true);
  kcc.enableSnapToGround(0.5);
});

const feet = () => { const t = body.translation(); return { x: t.x, y: t.y - 0.9, z: t.z }; };

/** Walk from (x, y, z) for `seconds`, the keys asking for `ask(feet)`: a unit vector or null. Returns every place the feet were. */
function walk(from, seconds, ask, { fps = 60, jumpAt = -1, gaze = null, speed = 6 } = {}) {
  body.setTranslation({ x: from.x, y: from.y + 0.95, z: from.z }, true);
  world.step();
  const s = makeLadder(), dt = 1 / fps, path = [];
  let vy = 0, grounded = false, leap = null; // the loop carries a leap's speed on, as it does a dodge's
  for (let t = 0; t < seconds; t += dt) {
    const w = ask(feet()) ?? { x: 0, z: 0 };
    const wish = !!(w.x || w.z);
    const v = stepLadder(s, { dt, feet: feet(), grounded, live: true, jump: jumpAt >= 0 && t >= jumpAt && t < jumpAt + dt, wish, wx: w.x, wz: w.z, fx: (gaze ?? w).x, fz: (gaze ?? w).z });
    if (v && !s.on) leap = { x: v.x, z: v.z };
    else if (v || grounded) leap = null;
    vy = v ? v.y : grounded ? -2 : vy - 30 * dt;
    kcc.computeColliderMovement(col, { x: (v?.x ?? leap?.x ?? w.x * speed) * dt, y: vy * dt, z: (v?.z ?? leap?.z ?? w.z * speed) * dt }, undefined, undefined, (c) => c.handle !== col.handle);
    const m = kcc.computedMovement(), p = body.translation();
    grounded = kcc.computedGrounded() && !v;
    body.setNextKinematicTranslation({ x: p.x + m.x, y: p.y + m.y, z: p.z + m.z });
    world.step();
    path.push({ ...feet(), held: !!v });
  }
  return path;
}
const toward = { x: 0, z: 1 }, away = { x: 0, z: -1 };
const let_ = { go: false };
const foot = { x: W.x + 0.2, y: W.y, z: W.z - 4 };

describe('the watchtower is climbed by walking at its ladder', () => {
  for (const fps of [60, 12]) it(`from the ground to the kite, at ${fps} frames a second`, () => {
    const path = walk(foot, 6, (p) => (p.y > W.y + W.floor - 0.1 && p.z > W.z ? null : toward), { fps });
    const end = path.at(-1);
    expect(onLookout(end)).toBe(true);
    expect(path.some(reachesKite)).toBe(true);
    expect(end.y).toBeCloseTo(W.y + W.floor, 0);
  });
  it('by a stick or a thumb held a third of the way, as by one held right over', () => {
    const path = walk(foot, 12, (p) => (p.y > W.y + W.floor - 0.1 && p.z > W.z ? null : { x: 0, z: 0.33 }));
    expect(path.at(-1).y).toBeGreaterThan(W.y + W.floor - 0.2);
  });
  it('from a poor angle too, and not from beside it', () => {
    const slant = { x: 0.6, z: 0.8 };
    expect(Math.max(...walk({ x: W.x - 0.6, y: W.y, z: W.z - 2.3 }, 2.6, () => slant).map((p) => p.y))).toBeGreaterThan(W.y + 5);
    expect(walk({ x: W.x + 1.2, y: W.y, z: W.z - 4 }, 1.5, () => toward).some((p) => p.held)).toBe(false);
  });
  it('hangs on with the keys let go, and comes down backing away', () => {
    const path = walk(foot, 6, (p) => (p.y < W.y + 3 && !let_.go ? toward : ((let_.go = true), null)));
    const y = path.at(-1).y;
    expect(y).toBeGreaterThan(W.y + 2.8);
    expect(Math.abs(y - path.at(-60).y)).toBeLessThan(0.02);
    let_.go = false;
    let turned = false;
    const back = walk(foot, 6, (p) => { if (p.y > W.y + 4) turned = true; return turned ? away : toward; });
    expect(Math.max(...back.map((p) => p.y))).toBeGreaterThan(W.y + 4);
    expect(back.at(-1).y).toBeLessThan(W.y + 0.3);
  });
  it('walked off at the top, takes the ladder down instead of the fall', () => {
    const path = walk({ x: W.x, y: W.y + W.floor + 0.1, z: W.z - 0.6 }, 2.6, () => ({ x: 0, z: -0.5 }));
    expect(path.some((p) => p.held && p.y < W.y + 5)).toBe(true);
  });
  it('at the top the feet are on the floor: let go, or turn to the board, and they stay up there', () => {
    for (const next of [null, { x: -1, z: 0 }]) {
      const path = walk(foot, 4, (p) => (p.y > W.y + W.floor - 0.1 && p.z > W.z - 1.5 ? next : toward));
      expect(path.some((p) => p.held && p.y > W.y + 6)).toBe(true);
      expect(path.at(-1).held).toBe(false);
      expect(path.at(-1).y).toBeGreaterThan(W.y + W.floor - 0.1);
      expect(path.at(-1).z).toBeGreaterThan(W.z - 1.8);
    }
  });
  it('a look round from high on it does not stop the climb', () => {
    const path = walk(foot, 4, (p) => (p.y > W.y + 4 && p.z < W.z - 1.7 ? { x: -1, z: 0 } : p.z < W.z - 1.7 ? toward : null));
    expect(path.at(-1).y).toBeGreaterThan(W.y + W.floor - 0.1);
    expect(path.at(-1).z).toBeGreaterThan(W.z - 1.8);
  });
  it('at the foot a touch of it holds nobody', () => {
    let t = 0;
    const path = walk({ x: W.x, y: W.y, z: W.z - 2.6 }, 2, () => ((t += 1 / 60) < 0.25 ? toward : { x: 1, z: 0 }));
    expect(path.at(-1).x).toBeGreaterThan(W.x + 2);
  });
  it('someone backing into it from a fight is not carried up', () => {
    expect(walk(foot, 1.5, () => toward, { gaze: away }).some((p) => p.held)).toBe(false);
  });
  it('catches a run off the top at eight frames a second', () => {
    const path = walk({ x: W.x, y: W.y + W.floor + 0.1, z: W.z + 0.9 }, 1, () => away, { fps: 8, speed: 14 });
    expect(path.some((p) => p.held)).toBe(true);
  });
  it('a jump leaves it, outward', () => {
    const path = walk(foot, 2.6, (p) => (p.z < W.z - 5 ? null : toward), { jumpAt: 1.4 });
    expect(Math.min(...path.slice(80).map((p) => p.z))).toBeLessThan(W.z - 2.6);
  });
  it('the board is walked to its end, and past it there is air', () => {
    const path = walk({ x: W.x, y: W.y + W.floor + 0.1, z: W.z }, 2, () => ({ x: -1, z: 0 }));
    expect(path.some((p) => p.x < W.tip.x + 0.3 && p.y > W.y + W.floor - 0.2)).toBe(true);
    expect(path.at(-1).y).toBeLessThan(W.y + 3);
  });
});
describe('the first flight', () => {
  it('is told one thing at a time', () => {
    const at = (x, y, z) => ({ x: W.x + x, y: W.y + y, z: W.z + z });
    expect(lookoutWord(at(4, 0, -5), {})).toBe('climb');
    expect(lookoutWord(at(40, 0, 0), {})).toBe(null);
    expect(lookoutWord(at(0, W.floor, 0), { has: true })).toBe('leap');
    expect(lookoutWord(at(-20, 20, 0), { has: true, flown: true, first: true })).toBe('fly');
    expect(lookoutWord(at(0, W.floor, 0), { has: true, flown: true })).toBe(null);
  });
  it('opens by itself in the fall from the board, once in a life', () => {
    const p = { x: W.tip.x - 1, y: W.y + W.floor, z: W.z };
    expect(opensItself(p, -4, false)).toBe(true);
    expect(opensItself(p, -1, false)).toBe(false);
    expect(opensItself(p, -4, true)).toBe(false);
    expect(opensItself({ x: W.x, y: W.y + 5, z: W.z - 3 }, -6, false), 'a leap off the ladder is not that leap').toBe(false);
  });
  it('is lifted: the wind rises off the board and out over the slope, and not on the Hearth or along the ground', () => {
    expect(hillWindAt(W.tip.x - 2, W.y + 5, W.z)).toBeGreaterThan(6);
    expect(hillWindAt(W.x - 40, W.y + 20, W.z)).toBeGreaterThan(6);
    expect(hillWindAt(W.x - 40, W.y, W.z)).toBe(0);
    expect(hillWindAt(0, W.y + 5, 0)).toBe(0);
    for (let x = -30; x < -8; x += 1) expect(hillWindAt(x, W.y + 2.2, W.z), 'a hop beside the tower').toBe(0);
  });
  it('a saved record is only what it can be', () => {
    expect(liveGear({ glider: true, flown: 'yes', wings: true })).toEqual({ glider: true });
    expect(liveGear(null)).toEqual({});
  });
});
