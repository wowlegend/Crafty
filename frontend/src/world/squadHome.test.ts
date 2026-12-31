import { afterEach, beforeEach, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { alliesQuery, ecs } from '../ecs/world.ts';
import { registerCreatureTypes } from '../game/creatures.ts';
import { HOME_MOST, outside, whoStays } from '../game/homeRoster.ts';
import { liveSquad, rosterOf } from '../game/squadRoster.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { callIt, comesAlong, goesHome, leavesHome, letGoFromHome, stayHome } from './squadChoices.ts';
import { adoptCreature, installSquadPersistence } from './squadPersistence.ts';

registerCreatureTypes();
let off = () => {};
const types = (list: readonly { type: string }[]) => list.map((m) => m.type);
beforeEach(() => {
  useGameStore.setState({ squad: [], home: [], binds: 2, playerPosition: { x: 0, y: 20, z: 0 } });
  off = installSquadPersistence(useGameStore);
});
afterEach(() => { off(); for (const a of [...alliesQuery.entities]) ecs.remove(a); });

it('one bound with nobody\'s place free lives at home, comes along later with all it has won, and somebody weaker stays', () => {
  adoptCreature(useGameStore, { type: 'scorchnewt', wins: 4 });
  adoptCreature(useGameStore, { type: 'duskhound' });
  const third = adoptCreature(useGameStore, { type: 'rimelet', wins: 7 })!;
  expect(goesHome(useGameStore, third)).toBe(true);
  let s = useGameStore.getState();
  expect([types(s.squad), s.home]).toEqual([['scorchnewt', 'duskhound'], [{ type: 'rimelet', wins: 7 }]]);

  const stays = s.squad[whoStays(s.squad)];
  expect(comesAlong(useGameStore, 0)).toEqual(stays);
  s = useGameStore.getState();
  expect(s.squad).toContainEqual({ type: 'rimelet', wins: 7 });
  expect([s.squad.length, s.home]).toEqual([2, [stays]]);
});

it('with a place free nobody has to stay, and it comes from where it stands', () => {
  useGameStore.setState({ home: [{ type: 'duskhound' }] });
  expect(comesAlong(useGameStore, 0, new Vector3(5, 30, 6))).toBe(null);
  expect([alliesQuery.entities[0].position.x, useGameStore.getState().home]).toEqual([5, []]);
  expect(comesAlong(useGameStore, 0)).toBe(undefined);
});

it('one is left at home from the page, or let go from there; a full village takes nobody', () => {
  adoptCreature(useGameStore, { type: 'duskhound' });
  expect(stayHome(useGameStore, 0, 'duskhound')).toBe(true);
  expect([types(useGameStore.getState().squad), types(useGameStore.getState().home)]).toEqual([[], ['duskhound']]);
  expect(letGoFromHome(useGameStore, 0)).toBe(true);
  expect(useGameStore.getState().home).toEqual([]);
  useGameStore.setState({ home: Array.from({ length: HOME_MOST }, () => ({ type: 'zombie' })) });
  const one = adoptCreature(useGameStore, { type: 'duskhound' })!;
  expect([goesHome(useGameStore, one), alliesQuery.entities.length]).toEqual([false, 1]);
});

it('of many at home one of each kind is seen about first, the great ones before the small', () => {
  const home = [{ type: 'rimelet' }, { type: 'rimelet' }, { type: 'aurorel' }, { type: 'duskhound' }];
  expect(outside(home, 3).map((i) => home[i].type)[0]).toBe('aurorel');
  expect(new Set(outside(home, 3).map((i) => home[i].type)).size).toBe(3);
  expect(outside(home, 9)).toHaveLength(4);
});

it('the one the page names stays, also after a swap has put the bodies in another order', () => {
  useGameStore.setState({ binds: 3, home: [{ type: 'cow' }, { type: 'cow' }] });
  for (const type of ['cow', 'skeleton', 'spider']) adoptCreature(useGameStore, { type });
  for (let i = 0; i < 2; i++) {
    const { squad } = useGameStore.getState();
    expect(comesAlong(useGameStore, 0)).toEqual(squad[whoStays(squad)]);
  }
});

it('one that went home and was a friend\'s catch after all leaves the village, and once only', () => {
  const one = adoptCreature(useGameStore, { type: 'duskhound' })!;
  useGameStore.setState({ home: [{ type: 'duskhound' }] });
  goesHome(useGameStore, one);
  expect(leavesHome(useGameStore, one.id)).toBe(true);
  expect(useGameStore.getState().home).toHaveLength(1);
  expect(leavesHome(useGameStore, one.id)).toBe(false);
});

it('a name goes with a creature: home, along again, and through a save', () => {
  adoptCreature(useGameStore, { type: 'rimelet', wins: 3 });
  const twin = adoptCreature(useGameStore, { type: 'rimelet' })!, squad = () => useGameStore.getState().squad;
  callIt(useGameStore, { type: 'rimelet', at: 1 }, 'Button');
  expect(twin.givenName).toBe('Button');
  expect(squad()).toEqual([{ type: 'rimelet', wins: 3 }, { type: 'rimelet', name: 'Button' }]);
  stayHome(useGameStore, 1, 'rimelet');
  expect(useGameStore.getState().home).toEqual([{ type: 'rimelet', name: 'Button' }]);
  callIt(useGameStore, { type: 'rimelet', at: 0, home: true }, 'Bean');
  comesAlong(useGameStore, 0);
  expect(squad()).toContainEqual({ type: 'rimelet', name: 'Bean' });
  expect(rosterOf(liveSquad(JSON.parse(JSON.stringify(squad()))))).toEqual(squad());
  expect(liveSquad([{ type: 'rimelet', name: 7 }, { type: 'rimelet', name: 'x'.repeat(400) }])).toEqual([{ type: 'rimelet' }, { type: 'rimelet' }]);
});
