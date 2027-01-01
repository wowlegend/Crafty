// A pat for one's own creature, in the running store: asked for once the player stands by it, and by then not again for a while.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { EYE_HEIGHT_M } from '../combat/swingOrigin.ts';
import { alliesQuery, ecs } from '../ecs/world.ts';
import { CREATURES, registerCreatureTypes } from '../game/creatures.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { adoptCreature } from '../world/squadPersistence.ts';
import { comesToHand, patMate, patOffer } from './creaturePat.ts';

let now = 0;
vi.mock('../game/worldClock.ts', async (real) => ({ ...await real<object>(), worldNow: () => now }));
registerCreatureTypes();
const eye = { x: 0, y: 52 + 0.9 + EYE_HEIGHT_M, z: 0 }, camera = { position: eye, matrixWorld: { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] } };
/** What is asked for once they have stood for a moment. */
const asked = () => { patOffer(); now += 600; return patOffer(); };
beforeEach(() => {
  now += 1e6; eye.x = 0;
  useGameStore.setState({ isAlive: true, playerPosition: eye, gameCamera: camera, fightSize: 0, lastHurtAt: 0, coach: null, shipState: null, playSpatialSound: vi.fn(), addNotification: vi.fn(), treasureChestsList: [] } as never);
});
afterEach(() => { for (const a of [...alliesQuery.entities]) ecs.remove(a); });
const beside = (at = { x: 0, y: 52.5, z: -1.3 }, type = 'rimelet') => adoptCreature(useGameStore, { type }, at)!;

it('asks by its name once they stand, and a pat makes it hop', () => {
  const pal = beside();
  pal.givenName = 'Mochi';
  expect([patOffer(), patMate()], 'not to whoever walks by').toEqual([null, false]);
  expect(asked()).toBe('Mochi');
  expect(patMate()).toBe(true);
  expect(pal.toss?.at).toBe(now);
  expect(pal.happyUntil).toBeGreaterThan(now);
  expect([asked(), patMate()], 'it is content for now').toEqual([null, false]);
  now += 60_000;
  expect(asked()).toBe('Mochi');
});

it('not one behind them, nor one out of reach', () => {
  beside({ x: 0, y: 52.5, z: 1.3 }); beside({ x: 0, y: 52.5, z: -4 });
  expect([asked(), patMate()]).toEqual([null, false]);
});

it('one they stand and look at comes to the hand, waits there for a while, and is not called again at once', () => {
  const pal = beside({ x: 0.3, y: 52.5, z: -4 }), ahead = { x: 0, z: -1 };
  beside({ x: 5, y: 52.5, z: 0 });
  comesToHand(ahead); now += 600;
  const at = comesToHand(ahead)!;
  expect(at.id).toBe(pal.id);
  expect(Math.hypot(at.x, at.z)).toBeLessThan(1.9);
  pal.position.set(at.x, 52.5, at.z);
  expect(patOffer(), 'within reach of the hand').not.toBe(null);
  now += 8000;
  expect(comesToHand(ahead), 'nobody patted it').toBe(null);
  now += 60_000; eye.x = 1;
  expect(comesToHand(ahead), 'nor while they walk').toBe(null);
});

it('a great one stops at its own skin, beside the middle of the view, and within reach of the hand there', () => {
  for (const { id: type, bodySize: [wide, , long] } of Object.values(CREATURES)) {
    const pal = beside({ x: 0.3, y: 52.5, z: -6 }, type), ahead = { x: 0, z: -1 };
    comesToHand(ahead); now += 600;
    const at = comesToHand(ahead)!;
    expect(Math.hypot(at.x, at.z), type).toBeGreaterThan(0.9 + Math.max(wide, long) / 2);
    expect(Math.abs(at.x), type).toBeGreaterThan(0.6);
    pal.position.set(at.x, 52.5, at.z);
    expect(patOffer(), type).not.toBe(null);
    ecs.remove(pal);
    now += 1e5;
  }
});
