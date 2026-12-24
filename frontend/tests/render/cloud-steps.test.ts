import { expect, it, vi } from 'vitest';
import * as THREE from 'three';

const building: (() => void)[] = [];
vi.mock('../../src/render/buildAhead.ts', () => ({ buildAhead: () => new Promise<void>((go) => { building.push(go); }) }));
vi.mock('../../src/render/cloudFieldNode.ts', async (real) => ({ ...(await real<object>()), drawCloudField: () => true }));

it('keeps the clouds it has through a step of quality until the new ones are whole', async () => {
  const { CloudMap } = await import('../../src/render/cloudMapNode.ts');
  const seen: (() => void)[] = [];
  const renderer = { getRenderTarget: () => null, setRenderTarget() {}, autoClear: true, backend: { device: { queue: { onSubmittedWorkDone: () => new Promise<void>((go) => { seen.push(go); }) } } } };
  const map = new CloudMap(), painted = vi.fn();
  const step = async (answers = true) => {
    if (map.quad) map.quad.render = painted;
    map.update(renderer as never, { eye: new THREE.Vector3(), sun: new THREE.Vector3(0, 1, 0), lair: new THREE.Vector3(), cover: 0.5, deck: 0, anvil: 0, rain: 0, cirrus: 0, boss: 0, spin: 0 } as never);
    if (answers) for (const go of seen.splice(0)) go();
    await Promise.resolve(); await Promise.resolve();
  };
  map.setTier('high');
  await step();
  expect(painted, 'nothing is drawn with a program that is not there').not.toHaveBeenCalled();
  building.splice(0).forEach((go) => go());
  for (let i = 0; i < 2000 && !map.new; i++) await step();
  const whole = map.new;
  expect(whole).not.toBeNull();
  await step(false); // the card is still at the last columns of the old quality
  map.setTier('low');
  await step();
  painted.mockClear();
  for (let i = 0; i < 50; i++) await step();
  expect(painted).not.toHaveBeenCalled();
  expect(map.new).toBe(whole);
  building.splice(0).forEach((go) => go());
  for (let i = 0; i < 2000 && map.new === whole; i++) await step();
  expect(map.new).not.toBe(whole);
});
