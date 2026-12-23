import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { GameMethods } from '../GameMethods.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { tickWorldClock } from '../game/worldClock.ts';
import { eye } from './eye.ts';
import { QUICK, stepFlights } from './spells.ts';
import { flights } from './stage.ts';

// THE SIGHT IS ON THE BELL AND THE SPELL MEETS THE BELL. Seen from behind, the hero throws from a hand a good deal under the eye:
// through the window in the Sunken Bell the sight lay on the low bell and the ball went out on the window's sill.
const BELL = { x: 0, y: 1.6, z: -10 };
const met: string[] = [];
beforeEach(() => {
  met.length = 0; flights.length = 0;
  tickWorldClock(1000);
  // Level ground, and a sill a metre high four metres on.
  const floor = (_x: number, z: number) => (z < -4 && z > -5 ? 1 : 0);
  useGameStore.setState({ getMobFloor: floor as never, getMobGroundLevel: floor as never });
  GameMethods.mission = { struckBySpell: (p: { x: number; y: number; z: number }) => { const hit = Math.hypot(p.x - BELL.x, p.y - BELL.y, p.z - BELL.z) < 1.25; if (hit) met.push('bell'); return hit; } } as never;
  eye.at.set(0, 1.6, 0); eye.dir.set(0, 0, -1); eye.hand.set(0.3, 1.05, -0.5);
});
afterEach(() => { delete GameMethods.mission; flights.length = 0; });

describe('a quick spell from a hand under a ledge the hero sees over', () => {
  it.each(['fire', 'frost'] as const)('%s goes where the sight is', (el) => {
    QUICK[el]();
    for (let i = 0; i < 60; i++) stepFlights(1 / 60);
    expect(met).toEqual(['bell']);
  });
  it('leaves the hand where nothing is in its way', () => {
    eye.hand.y = 1.4;
    QUICK.fire();
    expect(flights[0].y).toBeCloseTo(1.4);
  });
});
