import { describe, expect, it } from 'vitest';
import { aimFrom, traceBeam } from './beam.js';
import { BEACON, DOORS, LENS, MIRRORS, MIRROR_KEYS, SHAFT, SUN_MIRROR, mirrorPlan } from './plan.js';
import { FRESH, sanitize, step } from './rules.js';
import { AIR, UNTOUCHED, planCell } from '../blueprint.js';
import { missionSites, toWorld } from '../sites.ts';
import { makeWorldNoise } from '../../world/worldNoise.js';
import { computeHeight, landBeforeMissions } from '../../world/heightAt.js';
import { makeMirror } from './run.ts';
import { setPlayerPoint } from '../../game/playerPoint.js';

const cell = (x, h, z) => planCell(mirrorPlan(), x, h, z);
const wall = (x, h, z) => { const c = cell(x, h, z); return c !== AIR && c !== UNTOUCHED; };
const eyes = Object.entries(DOORS).map(([id, d]) => ({ id, at: d.eye }));
/** What the lens lights with the mirrors at `turns`; a sleeping door is stone to the light. */
const lit = (turns, open = []) => {
  const shut = Object.entries(DOORS).filter(([k]) => !open.includes(k)).map(([, d]) => d.door);
  const inDoor = (d, x, h, z) => h < d.height && (d.across === 'z'
    ? x === Math.floor(d.at.x) && Math.abs(z + 0.5 - d.at.z) < 1.6 : z === Math.floor(d.at.z) && Math.abs(x + 0.5 - d.at.x) < 1.6);
  return traceBeam(LENS, {
    mirrors: MIRROR_KEYS.map((k) => ({ id: k, at: MIRRORS[k].at, turn: turns[k] })),
    eyes: eyes.filter((e) => !open.includes(e.id)),
    solid: (x, h, z) => wall(x, h, z) || (h >= 0 && shut.some((d) => inDoor(d, x, h, z))),
  }).lit;
};
const each = (n, k) => Math.floor(n / 4 ** k) % 4;

describe('the light', () => {
  it('wakes the first door at one turn of its mirror, and not at the turn it is found at', () => {
    const at = [0, 1, 2, 3].filter((a) => lit({ ...FRESH.turns, a }).has('first'));
    expect(at).toEqual([1]);
    expect(FRESH.turns.a).not.toBe(1);
  });

  it('of all the ways four mirrors can stand, some wake the east door, few enough to be a puzzle, and none the high eye', () => {
    let east = 0;
    for (let n = 0; n < 256; n++) {
      const l = lit({ a: each(n, 0), b: each(n, 1), c: each(n, 2), d: each(n, 3) }, ['first']);
      if (l.has('hand')) east++;
      expect(l.has('court')).toBe(false);
    }
    expect(east).toBeGreaterThan(0);
    expect(east).toBeLessThan(5);
  });

  it('tears the Gloam only when a hand turns it there, not when it walks through the court\'s own shaft', () => {
    const solid = (x, h) => h < 0, bodies = [{ id: 'keeper', at: { ...SHAFT.at, h: 0.9 }, r: 1.1 }];
    // A beast, somebody fallen or a friend with no mirror holds nothing (run.ts shine).
    for (const holder of [null, { at: { x: SHAFT.at.x + 6, h: 1.5, z: SHAFT.at.z }, look: { x: 1, h: 0, z: 0 }, r: 0.75 }]) {
      const b = traceBeam(SHAFT, { solid, bodies, holder });
      expect([b.bodies.has('keeper'), b.thrown.has('keeper')]).toEqual([true, false]);
    }
    const hand = { at: { ...SHAFT.at, h: 2 }, look: { x: 1, h: 0, z: 0 }, r: 0.75 };
    expect(traceBeam(SHAFT, { solid, bodies: [{ id: 'keeper', at: { x: SHAFT.at.x + 5, h: 2, z: SHAFT.at.z }, r: 1.1 }], holder: hand }).thrown.has('keeper')).toBe(true);
  });

  it('goes from a friend\'s hand to the player\'s own, and on to what they look at', () => {
    const solid = (x, h) => h < 0, bodies = [{ id: 'keeper', at: { x: SHAFT.at.x + 6, h: 2, z: SHAFT.at.z + 5 }, r: 1.1 }];
    const friend = { at: { ...SHAFT.at, h: 2 }, look: { x: 1, h: 0, z: 0 }, r: 0.75 }, own = { at: { x: SHAFT.at.x + 6, h: 2, z: SHAFT.at.z }, look: { x: 0, h: 0, z: 1 }, r: 0.75 };
    const b = traceBeam(SHAFT, { solid, bodies, holder: own, others: [friend] });
    expect([b.held, b.thrown.has('keeper')]).toEqual([true, true]);
    expect(traceBeam(SHAFT, { solid, bodies, holder: own }).held, 'the light is not theirs without the friend').toBe(false);
  });

  it('leaves a hand where the crosshair points, near and far', () => {
    const eye = { x: 3, h: 1.6, z: -7.4 }, hand = { ...eye, h: 1.25 };
    const to = DOORS.court.eye;
    const v = { x: to.x - eye.x, h: to.h - eye.h, z: to.z - eye.z }, len = Math.hypot(v.x, v.h, v.z);
    const look = aimFrom(hand, eye, { x: v.x / len, h: v.h / len, z: v.z / len }, { solid: wall });
    expect(traceBeam({ at: hand, dir: look }, { eyes, solid: wall }).lit.has('court')).toBe(true);
  });
});

describe('the record', () => {
  it('any press in any order leaves a door awake that has woken, and never skips to a treasure behind a shut one', () => {
    const events = [['turn', 'a'], ['turn', 'x'], ['lit', 'first'], ['lit', 'nowhere'], ['power'], ['treasure'], ['keeper'], ['seen']];
    let s = { ...FRESH };
    for (let i = 0; i < 400; i++) {
      const before = s;
      s = step(s, ...events[(i * 7 + (i >> 3)) % events.length]);
      for (const f of ['first', 'hand', 'power', 'court', 'keeper', 'done']) if (before[f]) expect(s[f]).toBe(true);
      if (s.done) expect(s.keeper).toBe(true);
    }
    expect(step({ ...FRESH }, 'treasure').done).toBe(false);
  });

  it('a save of any shape reads as a playable one', () => {
    for (const raw of [null, 3, [], { turns: { a: 9, b: 'x' } }, { done: true }]) {
      const s = sanitize(raw);
      for (const k of MIRROR_KEYS) expect([0, 1, 2, 3]).toContain(s.turns[k]);
      if (s.done) expect(s).toMatchObject({ first: true, hand: true, power: true, court: true, keeper: true });
    }
  });
});

describe('the gold sun over the summit', () => {
  it('shows from the mountain and its foot, on every side, in most of any world', () => {
    let seen = 0, asked = 0;
    for (let i = 1; i <= 20; i++) {
      const { noise2D } = makeWorldNoise(Math.imul(i, 2654435761) >>> 0), site = missionSites(noise2D, landBeforeMissions(noise2D)).mirror;
      const sun = toWorld(site, SUN_MIRROR.at.x, SUN_MIRROR.at.z), top = site.floor + BEACON.h;
      const land = (x, z) => computeHeight(noise2D, Math.floor(x), Math.floor(z)).baseHeight + 1;
      for (const far of [60, 80, 100, 130]) for (let a = 0; a < 8; a++) {
        const x = sun.x + far * Math.cos((a * Math.PI) / 4), z = sun.z + far * Math.sin((a * Math.PI) / 4), eye = land(x, z) + 1.6;
        let clear = true;
        for (let d = 3; d < far; d += 3) if (land(x + ((sun.x - x) * d) / far, z + ((sun.z - z) * d) / far) > eye + ((top - eye) * d) / far) clear = false;
        asked++;
        if (clear) seen++;
      }
    }
    expect(seen / asked).toBeGreaterThan(0.9);
  });
});

describe('the shrine in play', () => {
  const site = { x: 0, z: 0, turn: 0, floor: 50 };
  const s = {}, clock = { now: 1000 };
  let sites = {};
  const run = makeMirror({ getState: () => s, setState: (p) => Object.assign(s, p), sites: () => ({ mirror: site, ...sites }), mobs: () => [], remove() {}, now: () => clock.now });
  const play = (mirror, others = {}) => {
    Object.assign(s, { worldBlocks: new Map(), isAlive: true, level: 5, missionHere: 'mirror', missions: { bell: { done: true }, mirror: { ...FRESH, heard: true, seen: true, first: true, hand: true, power: true, ...mirror } } });
    sites = others;
    run.reset();
  };

  it('its great mirror throws the sun toward the story\'s next place, and not the next in the list of what is built', () => {
    play({ court: true, keeper: true }, { bell: { x: 500, z: 0, turn: 0 }, tower: { x: -300, z: 400, turn: 0 }, pup: { x: 200, z: 400, turn: 0 } });
    run.ask('treasure');
    const { x, z } = run.fx.over, m = SUN_MIRROR.at, to = toWorld(site, x, z), from = toWorld(site, m.x, m.z);
    expect(Math.atan2(to.x - from.x, to.z - from.z)).toBeCloseTo(Math.atan2(200 - from.x, 400 - from.z), 1);
  });

  it('whoever finds no light for the hand mirror is led to the one that was turned away, and else into the light', () => {
    const led = (a) => {
      const p = toWorld(site, 3, -5);
      play({ turns: { ...FRESH.turns, a } });
      setPlayerPoint({ x: p.x, y: site.floor + 1.6, z: p.z });
      run.shine({ x: 1, y: 0, z: 0 });
      run.mark(); clock.now += 60_000;
      const { x, z } = run.mark(), a0 = toWorld(site, MIRRORS.a.at.x, MIRRORS.a.at.z), ray = toWorld(site, 0.5, -1);
      return Math.hypot(x - a0.x, z - a0.z) < 1 ? 'mirror' : Math.hypot(x - ray.x, z - ray.z) < 1 ? 'light' : `${x}, ${z}`;
    };
    expect([0, 1, 2, 3].map(led)).toEqual(['mirror', 'light', 'mirror', 'mirror']);
  });
});
