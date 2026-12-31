import { expect, it } from 'vitest';
import { NO_WONDERS, SOURCES, WONDERS, WONDER_MOST, found, greatIn, holds, inWeapon, liveWonders, put, sourceOf, wonderFrom, type Wonders } from './wonders.ts';

const known = (...ids: Parameters<typeof found>[1][]): Wonders => ids.reduce((w, id) => found(w, id, 'Nobody').wonders, NO_WONDERS);

it('every place has a wonder of its own, gives what is new three times as readily as what grows, and nothing once all it has is as great as it can be', () => {
  for (const s of SOURCES) expect(WONDERS.some((id) => sourceOf(id) === s), s).toBe(true);
  let w = NO_WONDERS;
  const mine = WONDERS.filter((id) => sourceOf(id) === 'sea');
  for (let i = 0; i < mine.length * WONDER_MOST; i++) { const id = wonderFrom(w, 'sea', (i * 0.37) % 1)!; expect(mine).toContain(id); w = found(w, id, 'Stone Sword').wonders; }
  expect(mine.map((id) => w.known[id])).toEqual(mine.map(() => WONDER_MOST));
  expect(wonderFrom(w, 'sea', 0.5)).toBeNull();
  const one = known('riptide'), rolls = Array.from({ length: 700 }, (_, i) => wonderFrom(one, 'sea', i / 700));
  expect(rolls.filter((id) => id === 'riptide').length).toBeCloseTo(100, -1);
});

it('one found is in the weapon it came with while that has room, one of that kind found again is greater wherever it is, and a full weapon loses nothing', () => {
  const a = found(NO_WONDERS, 'moonfall', 'Stone Sword');
  expect(a.won).toEqual({ id: 'moonfall', tier: 1, isNew: true, inIt: true });
  const b = found(a.wonders, 'riptide', 'Stone Sword');
  expect([holds('Stone Sword'), b.won.inIt, inWeapon(b.wonders, 'Stone Sword')]).toEqual([1, false, ['moonfall']]);
  expect(put(b.wonders, 'Everfrost', 0, 'riptide'), 'and Mara can put it elsewhere').not.toBeNull();
  const c = found(b.wonders, 'moonfall', 'Everfrost');
  expect(c.won).toEqual({ id: 'moonfall', tier: 2, isNew: false, inIt: true });
  expect(greatIn(c.wonders, 'Stone Sword')).toEqual([['moonfall', 2]]);
});

it('Mara puts in only what is known and is not there yet, in a place the weapon has, and takes one out', () => {
  const w = known('moonfall', 'riptide');
  expect([put(w, 'Everfrost', 0, 'comet'), put(w, 'Everfrost', 3, 'moonfall'), put(w, 'Stone Sword', 1, 'moonfall')]).toEqual([null, null, null]);
  const two = put(put(w, 'Everfrost', 0, 'moonfall')!, 'Everfrost', 1, 'riptide')!;
  expect(inWeapon(two, 'Everfrost')).toEqual(['moonfall', 'riptide']);
  expect(put(two, 'Everfrost', 1, 'moonfall')).toBeNull();
  expect(inWeapon(put(two, 'Everfrost', 0, null)!, 'Everfrost')).toEqual(['riptide']);
});

it('a save from before there were any has none, and one that says what cannot be is made safe', () => {
  expect(liveWonders(undefined)).toEqual(NO_WONDERS);
  const w = liveWonders({ known: { moonfall: 9, riptide: 0, nonsense: 2, comet: 1.5, bubble: 1 }, on: { 'Stone Sword': ['bubble', 'moonfall', 'nonsense'], Everfrost: ['moonfall', 'moonfall', 'riptide'], Bad: 'x' } });
  expect(w.known).toEqual({ moonfall: WONDER_MOST, bubble: 1 });
  expect([w.on['Stone Sword'], w.on.Everfrost, w.on.Bad]).toEqual([['bubble'], ['moonfall'], undefined]);
  expect(liveWonders(JSON.parse(JSON.stringify(w)))).toEqual(w);
});
