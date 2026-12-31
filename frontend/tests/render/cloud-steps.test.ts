import { expect, it, vi } from 'vitest';
import * as THREE from 'three';
import type { Tier } from '../../src/render/tierGovernor.ts';

const building: (() => void)[] = [];
vi.mock('../../src/render/buildAhead.ts', () => ({ buildAhead: () => new Promise<void>((go) => { building.push(go); }) }));
vi.mock('../../src/render/cloudFieldNode.ts', async (real) => ({ ...(await real<object>()), drawCloudField: () => true }));
const { CloudMap } = await import('../../src/render/cloudMapNode.ts');

/** Clouds on a card that answers when it is told to. */
async function sky(tier: Tier) {
  const seen: (() => void)[] = [];
  const renderer = { getRenderTarget: () => null, setRenderTarget() {}, autoClear: true, backend: { device: { queue: { onSubmittedWorkDone: () => new Promise<void>((go) => { seen.push(go); }) } } } };
  const map = new CloudMap(), painted = vi.fn();
  const step = async (answers = true) => {
    if (map.quad) map.quad.render = painted;
    map.update(renderer as never, { eye: new THREE.Vector3(), sun: new THREE.Vector3(0, 1, 0), lair: new THREE.Vector2(), way: new THREE.Vector2(1, 0), cover: 0.5, deck: 0, anvil: 0, rain: 0, cirrus: 0, boss: 0, spin: 0, gap: 0 } as never);
    if (answers) for (const go of seen.splice(0)) go();
    await Promise.resolve(); await Promise.resolve();
  };
  const built = () => building.splice(0).forEach((go) => go());
  map.setTier(tier);
  await step();
  expect(painted, 'nothing is drawn with a program that is not there').not.toHaveBeenCalled();
  built();
  for (let i = 0; i < 2000 && !map.new; i++) await step();
  expect(map.new).not.toBeNull();
  return { map, painted, step, built };
}

it('keeps the clouds it has through a step of quality until the new ones are whole', async () => {
  const { map, painted, step, built } = await sky('high'), whole = map.new;
  await step(false); // the card is still at the last columns of the old quality
  map.setTier('low');
  await step();
  painted.mockClear();
  for (let i = 0; i < 50; i++) await step();
  expect(painted).not.toHaveBeenCalled();
  expect(map.new).toBe(whole);
  built();
  for (let i = 0; i < 2000 && map.new === whole; i++) await step();
  expect(map.new).not.toBe(whole);
});

it.each([['high', 'med'], ['low', 'high']] as const)('and goes over to the new ones little by little, from %s to %s', async (one, other) => {
  const { map, step, built } = await sky(one);
  /** How much of each picture is in the sky. */
  const shown = () => new Map(map.old === map.new ? [[map.new, 1]] : [[map.old, 1 - map.fade.value], [map.new, map.fade.value]]);
  for (let i = 0; i < 2000 && map.old === map.new; i++) await step(); // until there are two
  while (map.fade.value < 0.6) await step();
  let before = shown(), leap = 0;
  const watch = async () => {
    await step();
    const now = shown();
    for (const p of new Set([...before.keys(), ...now.keys()])) leap = Math.max(leap, Math.abs((now.get(p) ?? 0) - (before.get(p) ?? 0)));
    before = now;
  };
  map.setTier(other);
  for (let i = 0; i < 30; i++) await watch();
  built();
  for (let i = 0; i < 2000 && map.retired.length; i++) await watch(); // until the last picture of the old quality has gone
  expect(map.retired).toEqual([]);
  expect(leap, 'the most of the sky that changed from one frame to the next').toBeLessThan(0.1);
});
