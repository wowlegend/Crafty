// @vitest-environment jsdom
// The gold carp at the foot of a fall as each page draws them (src/missions/secrets/CarpView.tsx).
import { expect, it, vi } from 'vitest';
import * as THREE from 'three';

vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js')); // tests/gates/_r3f.jsx says why

const { mountR3F } = await import('../gates/_r3f.jsx');
const { LeapingCarp } = await import('../../src/missions/secrets/CarpView.tsx');
const { clearPlayerPoint, setPlayerPoint } = await import('../../src/game/playerPoint.ts');
const { tickWorldClock } = await import('../../src/game/worldClock.ts');
const { pictures } = await import('../../src/powers/stage.ts');

it('no friend is told of the rings they make, and nothing of them is left on the card once the fall is far behind', async () => {
  let now = 5000;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  setPlayerPoint({ x: 0, y: 32, z: 6 });
  const near = [{ key: '0_0', foot: { x: 0, y: 30, z: 0 }, out: { x: 0, z: 1 }, up: [], far: [], secs: 4 }], carp = { near: () => near, leaping: () => null };
  const root = await mountR3F(<LeapingCarp carp={carp} />), { scene, camera } = root.three();
  camera.position.set(0, 32, 6);
  for (let i = 0; i < 90; i++) { now += 1000 / 30; tickWorldClock(now); await root.step(1, 1 / 30); }
  expect(pictures.length, 'SETUP: they leap').toBeGreaterThan(5);
  expect(pictures.filter((p) => !p.told)).toEqual([]);
  let gone = 0;
  const glows = [];
  scene.traverse((o) => { if (o.isMesh && !o.isInstancedMesh) glows.push(o.material); });
  for (const m of glows) m.addEventListener('dispose', () => { gone++; });
  expect(glows.every((m) => m instanceof THREE.Material) && glows.length).toBe(2);
  await root.unmount();
  expect(gone).toBe(2);
  clearPlayerPoint(); vi.restoreAllMocks();
});
