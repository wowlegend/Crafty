// @vitest-environment jsdom
// Somebody beside the player plays one of their creatures, in the running store: by the arrow keys and by a second controller, and nothing of it reaches the hero.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { EYE_HEIGHT_M } from '../combat/swingOrigin.ts';
import { alliesQuery, ecs } from '../ecs/world.ts';
import { advance } from '../game/clock.ts';
import { registerCreatureTypes } from '../game/creatures.ts';
import { GameMethods } from '../GameMethods.ts';
import { getInput, setActive } from '../input/inputState.ts';
import { notSecond, readSecond, secondHands, startSecondHands } from '../input/secondHands.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { adoptCreature } from '../world/squadPersistence.ts';
import { stepPlayed } from './playedCreature.ts';

registerCreatureTypes();
const FLOOR = 60, eye = { x: 300, y: FLOOR + 0.9 + EYE_HEIGHT_M, z: 300 };
const hits = vi.fn(() => ({ health: 5 })), heroHears = vi.fn();
let stop = () => {}, wall = 1e6, floor: (x: number, z: number) => number | null = () => FLOOR;
const run = (s: number) => { for (let t = 0; t < s; t += 0.02) { wall += 20; advance(wall, wall, false, 1); stepPlayed(0.02); } };
const key = (type: 'keydown' | 'keyup', code: string) => window.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true, cancelable: true }));
const creature = () => alliesQuery.entities[0]!;

beforeEach(() => {
  for (const e of [...ecs.entities]) ecs.remove(e);
  floor = () => FLOOR;
  // The lens looks down -z.
  useGameStore.setState({ gameStarted: true, atTitle: false, isAlive: true, missionShot: null, journey: null, worldWaking: false, hearthLit: true, playerPosition: eye, gameCamera: { position: eye, matrixWorld: { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] } },
    getMobFloor: (x: number, z: number) => floor(x, z), getMobGroundLevel: () => FLOOR, playSpatialSound: vi.fn(), addNotification: vi.fn() } as never);
  setActive(true);
  GameMethods.damageMob = hits as never;
  hits.mockClear(); heroHears.mockClear();
  stop = startSecondHands();
  window.addEventListener('keydown', heroHears);
});
afterEach(() => { stop(); window.removeEventListener('keydown', heroHears); run(0.05); });

it('an arrow key takes the nearest creature in hand and runs it where the screen says, and the hero hears none of it', () => {
  adoptCreature(useGameStore, { type: 'rimelet' }, { x: 302, y: FLOOR + 0.5, z: 300 });
  key('keydown', 'ArrowUp'); run(1);
  const { x, z } = creature().position;
  expect(creature().played).toBe(true);
  expect(x).toBeCloseTo(302, 1);
  expect(z).toBeLessThan(296);
  key('keyup', 'ArrowUp'); key('keydown', 'ArrowRight'); run(1); key('keyup', 'ArrowRight');
  expect(creature().position.x).toBeGreaterThan(306);
  expect(heroHears).not.toHaveBeenCalled();
  expect(getInput().moveF).toBeFalsy();
});

it('with no creature an arrow key is nobody\'s', () => {
  key('keydown', 'ArrowUp');
  expect(secondHands()).toBe(null);
  expect(heroHears).toHaveBeenCalledTimes(1);
});

it('it leaps and comes down, runs into no wall, and goes no further from the player than they can see', () => {
  adoptCreature(useGameStore, { type: 'rimelet' }, { x: 302, y: FLOOR + 0.5, z: 300 });
  key('keydown', 'ArrowDown'); key('keyup', 'ArrowDown'); run(0.2);
  key('keydown', 'ShiftRight'); run(0.3);
  expect(creature().position.y).toBeGreaterThan(FLOOR + 1.3);
  run(1);
  expect(creature().position.y).toBeCloseTo(FLOOR + 0.5, 1);
  floor = (x) => (x > 305 ? Infinity : FLOOR);
  key('keydown', 'ArrowRight'); run(2); key('keyup', 'ArrowRight');
  expect(creature().position.x).toBeLessThanOrEqual(305);
  key('keydown', 'ArrowUp'); run(8);
  expect(Math.hypot(creature().position.x - eye.x, creature().position.z - eye.z)).toBeLessThan(18);
});

it('its blow finds what stands before it, and the third of three is the heavy one', () => {
  adoptCreature(useGameStore, { type: 'rimelet' }, { x: 302, y: FLOOR + 0.5, z: 300 });
  ecs.add({ id: 'foe', isMob: true, type: 'zombie', health: 500, maxHealth: 500, position: { x: 303.5, y: FLOOR + 0.5, z: 300 }, bodySize: [0.8, 1.8, 0.5] } as never);
  key('keydown', 'ArrowLeft'); key('keyup', 'ArrowLeft'); run(0.1);
  for (let i = 0; i < 3; i++) { key('keydown', 'Enter'); key('keyup', 'Enter'); run(0.7); }
  const hurt = (hits.mock.calls as unknown as [string, number, string, string][]).map((c) => c[1]);
  expect(hits).toHaveBeenLastCalledWith('foe', expect.any(Number), 'physical', 'ally');
  expect(hurt).toHaveLength(3);
  expect(hurt[2]).toBeGreaterThan(hurt[1]! * 2);
});

it('a second controller is theirs while the first is in use, and the first stays the player\'s', () => {
  adoptCreature(useGameStore, { type: 'rimelet' }, { x: 302, y: FLOOR + 0.5, z: 300 });
  const pad = (index: number, pressed: number[], axes = [0, 0, 0, 0]) => ({ index, id: 'Xbox', axes, buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: pressed.includes(i), value: 0 })) }) as unknown as Gamepad;
  const now = performance.now(), first = pad(0, []);
  expect(notSecond([first, pad(1, [0])], first, now - 1000, now)).toEqual([first]);
  readSecond([first, pad(1, [], [0, -1, 0, 0])]); run(1);
  expect(creature().position.z).toBeLessThan(296);
  // With nobody else at the game for long, the one who holds it is the player.
  expect(notSecond([first, pad(1, [0])], first, now - 40_000, now + 40_000)).toHaveLength(2);
  expect(secondHands()).toBe(null);
  // Whoever has put the first down takes the other up.
  expect(notSecond([first, pad(1, [0])], first, now - 30_000, now)).toHaveLength(2);
});
