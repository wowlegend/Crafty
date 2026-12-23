import { describe, expect, it } from 'vitest';
import { aimFrom, traceBeam } from './beam.ts';
import { DOORS, LENS, MIRRORS, MIRROR_KEYS, mirrorPlan } from './plan.ts';
import { FRESH, sanitize, step } from './rules.ts';
import { AIR, UNTOUCHED, planCell } from '../blueprint.ts';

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
