// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import type { PerspectiveCamera } from 'three';
import { seedClimate } from '../../src/world/climate.ts';
import { CELL } from '../../src/world/torrents.ts';

const asked = vi.hoisted((): string[] => []);
vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js' as string));
vi.mock('../../src/utils/helpers.ts', () => ({ helper: () => ({
  onmessage: null as ((e: unknown) => void) | null, onerror: null,
  postMessage(square: { cx: number; cz: number }) { asked.push(`${square.cx}_${square.cz}`); this.onmessage?.({ data: { ...square, fall: null } }); },
  terminate() {},
}) }));
vi.stubGlobal('Worker', class {});
const { mountR3F } = await import('../gates/_r3f.jsx');
const { TorrentsView } = await import('../../src/render/TorrentsView.tsx');
afterEach(() => { vi.restoreAllMocks(); });

it('looks for waterfalls in the squares round the eye once, and no frame goes through them again until it stands in another', async () => {
  seedClimate(12345);
  const h = await mountR3F(<TorrentsView />), { camera } = h.three() as { camera: PerspectiveCamera };
  camera.position.set(CELL / 2, 60, CELL / 2);
  await h.step(40);
  expect(new Set(asked).size).toBe(25);
  const apart = vi.spyOn(String.prototype, 'split');
  await h.step(10);
  expect(apart.mock.calls.filter(([by]) => (by as unknown) === '_')).toHaveLength(0);
  camera.position.x += CELL;
  await h.step(10);
  expect(asked).toHaveLength(30);
  // Another world has none of the last one's.
  seedClimate(777);
  await h.step(40);
  expect(asked).toHaveLength(55);
  await h.unmount();
});
