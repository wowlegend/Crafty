import { expect, it, vi } from 'vitest';
import { setPlayerPoint } from '../game/playerPoint.ts';
import { makeMirror } from './mirror/run.ts';
import { makeTower } from './tower/run.ts';

// Nothing on the screen says that a place has a voice: without this it would only fall silent again.
it.each([['mirror', makeMirror, 'glassRing'], ['tower', makeTower, 'towerCalls']] as const)('the %s is heard from afar, seldom, until its own music takes over or it is done', (id, make, voice) => {
  let t = 1000;
  const played = vi.fn(), s: Record<string, unknown> = { missions: {}, playSpatialSound: played };
  const run = make({ getState: () => s, setState() {}, sites: () => ({ [id]: { x: 0, z: 0, turn: 0, floor: 50 } }), mobs: () => [], remove() {}, now: () => t } as never);
  const heard = (metres: number, state = {}) => {
    Object.assign(s, { missionHere: null, missions: {} }, state);
    setPlayerPoint({ x: metres, y: 50, z: 0 });
    played.mockClear();
    for (const end = t + 300_000; t < end; t += 250) run.tick();
    return played.mock.calls.filter(([name]) => name === voice).length;
  };
  const five = heard(150);
  expect(five).toBeGreaterThan(7);
  expect(five).toBeLessThan(16);
  expect([heard(230), heard(70, { missionHere: id }), heard(150, { missions: { [id]: { heard: true, seen: true, done: true } } })]).toEqual([0, 0, 0]);
});
