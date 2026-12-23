// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

// tests/gates/_r3f.jsx says why the ESM build.
vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
vi.mock('./Friends.jsx', () => ({ default: () => null }));
vi.mock('./DuelRing.jsx', () => ({ DuelRing: () => null }));
vi.mock('./FriendSpells.tsx', () => ({ FriendSpells: () => null }));
const { mountR3F } = await import('../../../tests/gates/_r3f.jsx');
const { act } = await import('@react-three/fiber');
const { useCoop } = await import('../session.js');
const { CoopScene } = await import('./CoopScene.jsx');

let root;
beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] }); });
afterEach(async () => { await root.unmount(); vi.useRealTimers(); });

it('a place pointed at is marked for six seconds, and nothing of the mark is left after, whatever was drawn meanwhile', async () => {
  root = await mountR3F(<CoopScene />);
  const seen = () => { let n = 0; root.three().scene.traverse((o) => { if (o.isMesh) n += 1; }); return n; };
  await act(async () => { useCoop.setState({ news: { id: 1, kind: 'ping', name: [1, 1], colour: '#ff0000', at: [1, 2, 3], emote: null } }); });
  await root.step(5);
  expect(seen(), 'the beam and its ring').toBe(2);
  await act(async () => { vi.advanceTimersByTime(7000); }); // another tab: no frame in all that time
  await root.step(1);
  expect(seen()).toBe(0);
});
