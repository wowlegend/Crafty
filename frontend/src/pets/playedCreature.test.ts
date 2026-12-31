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
/** A hand on the mouse: no test can send an event that a browser trusts. */
let hands: (e: unknown) => void = () => {};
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
  const listens = vi.spyOn(window, 'addEventListener');
  stop = startSecondHands();
  hands = listens.mock.calls.find(([type]) => type === 'mousedown')![1] as (e: unknown) => void;
  listens.mockRestore();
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

it('the one that carries the player is nobody else\'s to play, and whoever played it gets the next', () => {
  adoptCreature(useGameStore, { type: 'rimelet' }, { x: 300.5, y: FLOOR + 0.5, z: 300 });
  adoptCreature(useGameStore, { type: 'coilet' }, { x: 304, y: FLOOR + 0.5, z: 300 });
  const [one, other] = alliesQuery.entities as [typeof alliesQuery.entities[number], typeof alliesQuery.entities[number]];
  key('keydown', 'ArrowUp'); run(0.2);
  expect(one.played).toBe(true);
  one.carries = () => {};
  run(0.3);
  expect([one.played, other.played]).toEqual([false, true]);
  expect(other.position.z).toBeLessThan(299.5);
  one.carries = null;
});

it('it comes after the player to another floor, once they have stood there a moment', () => {
  adoptCreature(useGameStore, { type: 'rimelet' }, { x: 302, y: FLOOR + 0.5, z: 300 });
  key('keydown', 'ArrowDown'); key('keyup', 'ArrowDown'); run(0.2);
  const high = FLOOR + 14;
  floor = () => high;
  const at = { ...eye, y: eye.y + 14 };
  useGameStore.setState({ playerPosition: at, gameCamera: { ...useGameStore.getState().gameCamera, position: at } } as never);
  run(0.6);
  expect(creature().position.y).toBeLessThan(high);
  run(1.5);
  expect(creature().position.y).toBeCloseTo(high + 0.5, 1);
});

it('an arrow that is let go while another key is held is let go', () => {
  adoptCreature(useGameStore, { type: 'rimelet' }, { x: 302, y: FLOOR + 0.5, z: 300 });
  key('keydown', 'ArrowRight'); run(0.2);
  window.dispatchEvent(new KeyboardEvent('keyup', { code: 'ArrowRight', ctrlKey: true }));
  expect(secondHands()).toMatchObject({ x: 0, y: 0 });
});

it('the player\'s own controller stays theirs when they touch a key between two of its buttons', () => {
  adoptCreature(useGameStore, { type: 'rimelet' }, { x: 302, y: FLOOR + 0.5, z: 300 });
  const pad = { index: 0, id: 'Xbox', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: i === 0, value: 0 })) } as unknown as Gamepad;
  let now = performance.now();
  expect(notSecond([pad], pad, now, now)).toEqual([pad]);
  hands({ isTrusted: true }); // a click takes the game back from the controller (gamepad.ts), so there is no first one now
  now = performance.now();
  expect(notSecond([pad], null, now, now + 300)).toEqual([pad]);
  expect(secondHands()).toBe(null);
  // Laid down for a while and taken up again it may be somebody else's: nobody touches anything else for three seconds, and it is not.
  expect(notSecond([pad], null, now - 30_000, now + 300)).toEqual([]);
  expect(notSecond([pad], null, now - 30_000, now + 2000)).toEqual([]);
  expect(notSecond([pad], null, now - 30_000, now + 3400)).toEqual([pad]);
});

it('on a hillside it runs as far as on the flat, and is not fetched for it', () => {
  adoptCreature(useGameStore, { type: 'rimelet' }, { x: 302, y: FLOOR + 0.5, z: 300 });
  floor = (_x, z) => FLOOR + (300 - z) / 3;
  key('keydown', 'ArrowUp');
  let back = 0, was = 0;
  for (let i = 0; i < 30; i++) { run(0.2); const far = 300 - creature().position.z; if (far < was - 3) back++; was = far; }
  expect(back).toBe(0);
  expect(was).toBeGreaterThan(14);
});

it('a controller that was the player\'s is somebody else\'s once both of them are at it', () => {
  adoptCreature(useGameStore, { type: 'rimelet' }, { x: 302, y: FLOOR + 0.5, z: 300 });
  const pad = { index: 0, id: 'Xbox', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: i === 0, value: 0 })) } as unknown as Gamepad;
  const from = performance.now();
  notSecond([pad], pad, from, from);
  hands({ isTrusted: true });
  // The parent has the mouse in hand all along and the child presses again and again, which counts as the first one's use of it.
  let taken = -1;
  const clock = vi.spyOn(performance, 'now');
  for (let t = 0; t < 8000 && taken < 0; t += 100) { clock.mockReturnValue(from + t); hands({ isTrusted: true }); if (notSecond([pad], null, from + t, from + t).length === 0) taken = t; }
  clock.mockRestore();
  expect(taken).toBeGreaterThan(1000);
  expect(taken).toBeLessThan(3000);
});
