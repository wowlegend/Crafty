// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';

vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
const { mountR3F } = await import('../../tests/gates/_r3f.jsx');
const { MinersLight } = await import('./MinersLight.tsx');
const { PointLightPool } = await import('./lightPool.tsx');
const { eyeLight, LEAST } = await import('../world/caves/eyeLight.ts');
const { setPlayerPoint, clearPlayerPoint } = await import('../game/playerPoint.ts');

let view = null;
afterEach(async () => { await view?.unmount(); view = null; clearPlayerPoint(); });

it('the lamp in a cave goes with the hero at every frame, over their head and not in them', async () => {
  eyeLight.told = 0; eyeLight.open = LEAST;
  const body = { x: 60, y: 40.95, z: 20 };
  setPlayerPoint(body);
  view = await mountR3F(<><MinersLight /><PointLightPool /></>);
  await view.step(2);
  const lamps = [];
  view.three().scene.traverse((o) => { if (o.isPointLight && o.intensity > 0) lamps.push(o); });
  expect(lamps, 'SETUP: it is lit').toHaveLength(1);
  for (let i = 0; i < 60; i++) { // a second at a run
    body.x += 6 / 60; body.z += 2.5 / 60;
    setPlayerPoint(body);
    await view.step(1);
    const { x, y, z } = lamps[0].position, feet = body.y - 0.95;
    expect(Math.hypot(x - body.x, z - body.z), 'metres it is left behind').toBeLessThan(0.3);
    expect(y - feet).toBeGreaterThan(1.85);
    expect(y - feet).toBeLessThan(2.4);
  }
});
