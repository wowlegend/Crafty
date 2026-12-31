// What the suits off the lords do while they are worn, through the real store, events and bodies.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { alliesQuery, ecs, mobsQuery } from '../ecs/world.ts';
import type { Mob } from '../ecs/entity.ts';
import { GameMethods } from '../GameMethods.ts';
import { EVENTS, emit } from '../game/eventBus.ts';
import { getItemSlot } from '../game/equipment.ts';
import { SETS, type SetId } from '../game/sets.ts';
import { worldNow } from '../game/worldClock.ts';
import { eye } from '../powers/eye.ts';
import { burning, iced } from '../powers/states.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { startLordGifts } from './lordGifts.ts';
import { startSetPowers } from './setPowers.ts';

const s = () => useGameStore.getState();
let stops: (() => void)[] = [], id = 5000;
const wear = (set: SetId, n: number) => useGameStore.setState({ equipment: { ...s().equipment, ...Object.fromEntries(SETS[set].slice(0, n).map((i) => [getItemSlot(i), i])) } });
const foe = (x: number, z: number, more = {}) => ecs.add({ id: ++id, isMob: true, type: 'zombie', health: 100, maxHealth: 100, rotation: 0, position: new THREE.Vector3(x, 52.5, z), ...more } as never) as Mob;
const bears = (wound: number, x: number, z: number) => GameMethods.gifts!.bears(wound, 'melee', { x, y: 52.5, z } as never);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['performance', 'Date', 'setTimeout', 'clearTimeout'] });
  vi.advanceTimersByTime(60000);
  useGameStore.setState(useGameStore.getInitialState(), true);
  useGameStore.setState({ isAlive: true, isDay: false, nightCount: 3, playerHealth: 100, maxHealth: 100, playerPosition: { x: 40, y: 52.5, z: 0 } } as never);
  eye.dir.x = 0; eye.dir.y = 0; eye.dir.z = 1;
  stops = [startLordGifts(), startSetPowers()];
});
afterEach(() => { for (const stop of stops) stop(); for (const e of [...mobsQuery.entities, ...alliesQuery.entities]) ecs.remove(e); vi.useRealTimers(); });

it('whoever strikes two pieces of Cinderhorn burns, and nobody else does', () => {
  const near = foe(41, 0), far = foe(46, 0);
  bears(10, 41, 0);
  expect(burning(near, worldNow())).toBe(false);
  wear('cinder', 2);
  expect(bears(10, 41, 0)).toBe(10);
  expect([near, far].map((e) => burning(e, worldNow()))).toEqual([true, false]);
});

it('a wolf comes to a dodge in the last moment, not to every one, and not to three pieces', () => {
  wear('dusk', 3); emit(EVENTS.verbUsed, 'perfectDodge');
  expect(alliesQuery.entities).toHaveLength(0);
  wear('dusk', 4); emit(EVENTS.verbUsed, 'dodge');
  expect(alliesQuery.entities).toHaveLength(0);
  emit(EVENTS.verbUsed, 'perfectDodge'); emit(EVENTS.verbUsed, 'perfectDodge');
  expect(alliesQuery.entities.map((a) => [a.type, !!a.riseFor])).toEqual([['duskhound', true]]);
});

it('whoever the Palebone parries freezes', () => {
  wear('pale', 2);
  const e = foe(41, 0);
  GameMethods.gifts!.parried({ x: 41, z: 0 });
  expect(iced(e, worldNow())).toBe(true);
});

it('winter breaks out once as they are badly hurt, and not again so soon', () => {
  wear('pale', 4);
  const e = foe(43, 0);
  bears(20, 60, 0);
  expect(iced(e, worldNow())).toBe(false);
  bears(70, 60, 0);
  expect(iced(e, worldNow())).toBe(true);
  const later = foe(42, 2);
  bears(70, 60, 0);
  expect(iced(later, worldNow())).toBe(false);
});
