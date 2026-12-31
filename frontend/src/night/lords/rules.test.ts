import { describe, expect, it } from 'vitest';
import { answers, atItsFace, BODIES, deeper, FRESH, isGreat, judge, lordOf, NATURES, returned, sanitize, strengthOf, together, type Lord, type Nature, type Tally } from './rules.ts';
import { stonePlace, stoneAt } from './stones.ts';
import { NOVICE } from '../might.ts';
import { planNight, NIGHTS } from '../siegeDirector.ts';

const blow = (damage: number, over = {}) => ({ damage, type: 'physical' as const, light: 25, ...over });
const nights = (tally: Tally, night = 2) => Array.from({ length: 400 }, (_, seed) => lordOf({ seed, night, tally }));
const share = (list: readonly Lord[], n: Nature) => list.filter((l) => l.natures.includes(n)).length / list.length;

describe('who comes', () => {
  it('is the same for the same world, night and tally, and wears a body the game has', () => {
    for (let night = 1; night < 30; night++) {
      const a = lordOf({ seed: 7, night, tally: { fire: 90 } }), b = lordOf({ seed: 7, night, tally: { fire: 90 } });
      expect(a).toEqual(b);
      expect(BODIES[a.type]).toBeDefined();
    }
  });

  it('has one nature till night 4 and two after, and never two that spoil each other', () => {
    for (let seed = 0; seed < 120; seed++) for (const night of [1, 2, 3, 4, 8, 9, 20]) {
      const { natures } = lordOf({ seed, night });
      expect(natures, `${night}`).toHaveLength(night < 4 ? 1 : 2);
      for (const a of natures) for (const b of natures) if (a !== b) expect(together(a, b), `${a}+${b}`).toBe(true);
    }
  });

  it('on a deep night knows more, the same more each time, and never two that spoil each other', () => {
    for (let seed = 0; seed < 120; seed++) {
      const lord = lordOf({ seed, night: 12 }), one = deeper(lord, 1, seed), two = deeper(lord, 2, seed);
      expect(deeper(lord, 0, seed)).toBe(lord);
      expect(one.natures.slice(0, 2)).toEqual(lord.natures);
      expect(two.natures.slice(0, one.natures.length)).toEqual(one.natures);
      expect(two.natures.length).toBeLessThanOrEqual(4);
      expect([one.name, one.type]).toEqual([lord.name, lord.type]);
      for (const a of two.natures) for (const b of two.natures) if (a !== b) expect(together(a, b), `${a}+${b}`).toBe(true);
    }
  });

  it('on a first night is one that a sword or a step aside answers', () => {
    for (let seed = 0; seed < 200; seed++) expect(['stone', 'digging', 'unburnt']).toContain(lordOf({ seed, night: 1, tally: { frost: 500 } }).natures[0]);
  });

  it.each([
    ['unburnt', { fire: 200, blade: 20 }], ['thieving', { frost: 200, blade: 20 }], ['stone', { blade: 200 }], ['many', { great: 200, blade: 30 }],
    ['tethered', { friend: 120, blade: 60 }], ['digging', { still: 90, blade: 40, fire: 40 }], ['veiled', { dodge: 60, blade: 40, fire: 40 }], ['thirsting', { away: 90, blade: 40, fire: 40 }],
  ] as const)('%s comes far more often for who leans on what it answers, and says so', (nature, tally) => {
    const leant = nights(tally), any = nights({});
    expect(share(leant, nature)).toBeGreaterThan(share(any, nature) * 2);
    expect(leant.filter((l) => l.natures.includes(nature)).every((l) => l.saw === nature)).toBe(true);
    expect(any.every((l) => l.saw === null)).toBe(true);
  });

  it('does not come in the nature of last night\'s, or seldom', () => {
    const again = Array.from({ length: 300 }, (_, seed) => lordOf({ seed, night: 3, before: [{ natures: ['stone'] }] }));
    expect(share(again, 'stone')).toBeLessThan(0.05);
  });

  it('that won comes back the night after as itself, knowing one thing more, and no more than twice', () => {
    const first = lordOf({ seed: 5, night: 2 }), second = returned(first, 'fell', { seed: 5 })!, third = returned(second, 'fire', { seed: 5 })!;
    expect(second).toMatchObject({ night: 3, name: first.name, type: first.type, beat: 1, how: 'fell' });
    expect(second.natures.slice(0, 1)).toEqual(first.natures);
    expect(second.natures).toHaveLength(2);
    expect(third).toMatchObject({ night: 4, beat: 2, how: 'fire' });
    for (const a of third.natures) for (const b of third.natures) if (a !== b) expect(together(a, b)).toBe(true);
    expect(returned(third, 'fell', { seed: 5 })).toBeNull();
  });

  it('every nature can be met, and no pair is beyond every other', () => {
    const met = new Set<string>();
    for (let seed = 0; seed < 600; seed++) for (const n of lordOf({ seed, night: 5 }).natures) met.add(n);
    expect([...met].sort()).toEqual([...NATURES].sort());
  });
});

describe('what a blow does', () => {
  const on = (natures: Nature[], mood = {}, b = blow(25)) => judge(natures, mood, b);
  it('the Unburnt: fire feeds it, cold bites deeper, and a brittle one shatters under a great blow', () => {
    expect(on(['unburnt'], {}, blow(40, { type: 'fireball' }))).toEqual({ damage: 0, deeds: ['feeds'] });
    expect(on(['unburnt'], {}, blow(40, { type: 'iceball' })).damage).toBeGreaterThan(40);
    expect(on(['unburnt'], { brittle: true }, blow(60)).deeds).toContain('shatters');
    expect(on(['unburnt']).damage).toBe(25);
  });
  it('the Mirrored: a spell comes back, steel does not, and a great blow opens it to both', () => {
    expect(on(['mirrored'], {}, blow(40, { type: 'arcane' }))).toEqual({ damage: 0, deeds: ['throws'] });
    expect(on(['mirrored'], {}, blow(4, { type: 'fireball', seeps: true }))).toEqual({ damage: 0, deeds: [] });
    expect(on(['mirrored'])).toEqual({ damage: 25, deeds: [] });
    expect(on(['mirrored'], {}, blow(60)).deeds).toEqual(['cracks']);
    expect(on(['mirrored'], { open: true }, blow(40, { type: 'arcane' })).damage).toBe(50);
  });
  it('the Stone-faced: next to nothing from in front, all of it from behind or once the stone is down', () => {
    expect(on(['stone'], {}, blow(100, { front: true })).damage).toBeLessThan(10);
    expect(on(['stone'], {}, blow(100, { front: false })).damage).toBe(100);
    expect(on(['stone'], { open: true }, blow(100, { front: true })).damage).toBe(100);
  });
  it('the Tethered: less for each lamp that burns, and more than its due with none', () => {
    const by = [0, 1, 2, 3].map((lamps) => on(['tethered'], { lamps }).damage);
    expect(by).toEqual([...by].sort((a, b) => b - a));
    expect(by[0]).toBeGreaterThan(25);
    expect(by[3]).toBeLessThan(5);
  });
  it('the Thief: what it has stolen slides off it, and a great blow gets it back', () => {
    expect(on(['thieving'], { stolen: 'iceball' }, blow(40, { type: 'iceball' })).deeds).toEqual(['slides']);
    expect(on(['thieving'], { stolen: 'iceball' }, blow(40, { type: 'fireball' })).damage).toBe(40);
    expect(on(['thieving'], { stolen: 'iceball' }, blow(60)).deeds).toContain('gives');
  });
  it('nothing reaches one that is under the ground or between its lives', () => { for (const n of NATURES) expect(on([n], { gone: true }, blow(500)).damage).toBe(0); });
  it('every nature leaves at least two of the four ways to hurt it whole', () => {
    for (const n of NATURES) {
      const ways = [blow(25), blow(60), blow(30, { type: 'iceball' }), blow(30, { type: 'fireball' })];
      expect(ways.filter((b) => on([n], { lamps: 0, stolen: 'fireball' }, b).damage >= b.damage).length, n).toBeGreaterThanOrEqual(2);
    }
  });
  it('a great blow is a heavy one of steel, and no burn is one', () => {
    expect(isGreat(blow(50))).toBe(true);
    expect(isGreat(blow(30))).toBe(false);
    expect(isGreat(blow(90, { type: 'arcane' }))).toBe(false);
  });
  it('its face is where it looks', () => {
    expect(atItsFace({ x: 0, z: 0 }, 0, 0, 3)).toBe(true);
    expect(atItsFace({ x: 0, z: 0 }, 0, 0, -3)).toBe(false);
    expect(atItsFace({ x: 0, z: 0 }, Math.PI / 2, 3, 0)).toBe(true);
  });
});

describe('what a world keeps', () => {
  it('a book that a save or a friend sends is read with care', () => {
    expect(sanitize(undefined)).toBe(FRESH);
    expect(sanitize({ coming: { night: 'x' }, marks: [null, { name: [1, 2], natures: ['stone', 'nonsense'], night: 3 }, { name: [999, 0], natures: ['stone'], night: 1 }], tally: { fire: 3, x: 9, blade: -1 } }))
      .toEqual({ coming: null, marks: [{ name: [1, 2], natures: ['stone'], night: 3, beat: 0 }], tally: { fire: 3 } });
    const lord = lordOf({ seed: 3, night: 6, tally: { fire: 100 } });
    expect(sanitize(JSON.parse(JSON.stringify({ coming: lord, marks: [], tally: {} }))).coming).toEqual(lord);
  });
  it('stones stand apart, and each is read from where it stands', () => {
    const marks = Array.from({ length: 24 }, (_, i) => ({ name: [0, 0] as const, natures: ['stone' as const], night: i + 1, beat: 0 }));
    const at = marks.map((_, i) => stonePlace(i));
    at.forEach((a, i) => { at.forEach((b, j) => { if (i !== j) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(0.75); }); expect(stoneAt(marks, a.x, a.z)?.night).toBe(i + 1); });
    expect(stoneAt(marks, 40, 0)).toBeNull();
  });
});

describe('its strength and its place in the night', () => {
  it('meets the player, and lasts a little longer with the nights, but strikes no harder for them', () => {
    const l = lordOf({ seed: 1, night: 2 });
    expect(strengthOf(l, { hit: 4, hold: 3 }).health).toBeGreaterThan(strengthOf(l, NOVICE).health * 3);
    expect(strengthOf(l, { hit: 4, hold: 3 }).damage).toBeGreaterThan(strengthOf(l, NOVICE).damage);
    const late = strengthOf({ ...l, night: 12 }, NOVICE);
    expect(late.health).toBeGreaterThan(strengthOf(l, NOVICE).health);
    expect(late.damage).toBe(strengthOf(l, NOVICE).damage);
    expect(answers({ fire: 3 }).unburnt).toBe(0); // three blows say nothing of anybody
  });
  it('it is the last wave and alone in it, where the captain was one of the last', () => {
    const plain = planNight({ night: 1, seed: 7 }), led = planNight({ night: 1, seed: 7, lord: 'geodolith' });
    expect(led.waves).toHaveLength(plain.waves.length + 1);
    expect(led.waves.at(-1)!.members).toEqual([expect.objectContaining({ type: 'geodolith', role: 'captain' })]);
    expect(led.waves.at(-2)!.members.some((m) => m.role === 'captain')).toBe(false);
    expect(plain.waves.at(-1)!.members.at(-1)).toMatchObject({ role: 'captain', type: NIGHTS.husks.captain });
  });
});
