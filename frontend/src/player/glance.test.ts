import { afterEach, expect, it, vi } from 'vitest';
import { Euler } from 'three';
import { useGameStore } from '../store/useGameStore.tsx';
import { glanceAt } from './glance.ts';

let now = 0;
vi.mock('../game/worldClock.ts', async (whole) => ({ ...(await whole<typeof import('../game/worldClock.ts')>()), worldNow: () => now }));
vi.mock('../net/players.ts', async (whole) => ({ ...(await whole<typeof import('../net/players.ts')>()), me: () => ({ x: 0, y: 51, z: 0 }) }));
const waiting: (() => void)[] = [];
vi.stubGlobal('requestAnimationFrame', (f: () => void) => waiting.push(f));
const play = (ms: number) => { for (let t = 0; t < ms; t += 16) { now += 16; for (const f of waiting.splice(0)) f(); } };
afterEach(() => { waiting.length = 0; });

it('the view turns to a chest behind the player until it is seen beside them, and leaves one alone that is in view', () => {
  const rotation = new Euler(0, 0, 0, 'YXZ'); // it looks along -z
  useGameStore.setState({ gameCamera: { rotation } as never });
  const seenAt = (x: number, z: number) => { const a = Math.atan2(-x, -z) - rotation.y; return Math.abs(Math.atan2(Math.sin(a), Math.cos(a))); };
  glanceAt({ x: 0.5, z: -3 });
  play(600);
  expect(rotation.y).toBe(0);
  glanceAt({ x: 1, z: 3 });
  play(600);
  expect(seenAt(1, 3)).toBeLessThan(0.5);
  expect(seenAt(1, 3), 'the hero stands before it').toBeGreaterThan(0.25);
});

it('with Reduced Motion on the view is there at once and sweeps over nothing', () => {
  const rotation = new Euler(0, 0, 0, 'YXZ');
  useGameStore.setState({ gameCamera: { rotation } as never, reducedMotion: true });
  glanceAt({ x: 1, z: 3 });
  play(16);
  const then = rotation.y;
  expect(Math.abs(then)).toBeGreaterThan(1.5);
  play(600);
  expect(rotation.y).toBe(then);
  useGameStore.setState({ reducedMotion: false });
});
