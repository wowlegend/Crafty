// @vitest-environment jsdom
import { afterEach, describe, it, expect, vi } from 'vitest';
import { loadedOre } from '../../src/world/caves/loadedOre.ts';
import { oreOnRay, strikeOre, struck } from '../../src/world/caves/strike.ts';

vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
const { mountR3F } = await import('../gates/_r3f.jsx');
const { default: OreField } = await import('../../src/render/ore/OreField.tsx');

const spot = (x, y, z) => [x + 0.5, y + 0.5, z, 0, 0, -1, 10, x + z * 16 + y * 256, 1];
afterEach(() => vi.restoreAllMocks());
describe('ore that is struck', () => {
  it('shivers, stands still again, and when it is won is looked for no more', async () => {
    let now = 5000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    loadedOre.set('0_0', Float32Array.from([...spot(4, 20, 8), ...spot(9, 20, 8)]));
    const view = await mountR3F(<OreField />), post = vi.fn(), { scene } = view.three();
    await view.step(2);
    const mesh = scene.getObjectByName('ore-10'), lit = () => Math.max(...[0, 1].map((n) => mesh.geometry.getAttribute('iHit').getX(n)));
    const from = { x: 4.5, y: 20.5, z: 5 }, { ore } = oreOnRay(from, { x: 0, y: 0, z: 1 }, 8);
    strikeOre(ore, from, { post });
    now += 50; await view.step(1);
    expect(lit()).toBeGreaterThan(0.5);
    now += 300; await view.step(2);
    expect(lit()).toBe(0);

    strikeOre(ore, from, { post });
    expect(post, 'SETUP: coal takes two blows').toHaveBeenCalledTimes(1);
    loadedOre.set('0_0', Float32Array.from(spot(9, 20, 8))); // the worker's new chunk has the other alone
    now += 30; await view.step(1);
    expect(struck.size, 'the guard of a cave may still ask').toBe(1);
    now += 2000; await view.step(1);
    expect(struck.size, 'or every piece within 72 m is gone over in every frame from now on').toBe(0);
    await view.unmount();
    loadedOre.delete('0_0');
  });
});
