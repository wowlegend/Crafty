// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { Vector3 } from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import { SkyDriver } from './skyDriver.ts';
import { aurora } from './aurora.ts';
import { cloudMap } from './cloudMapNode.ts';
import { skyUniforms } from './skyDomeNodeMaterial.ts';
import { makeSkyFrame, sampleMood } from './mood.ts';
import { eyeLight } from '../world/caves/eyeLight.ts';
import { useGameStore } from '../store/useGameStore.tsx';

afterEach(() => { eyeLight.told = 1; cloudMap.new = null; vi.restoreAllMocks(); });

it('draws no more clouds where no sky is seen, and the hour that has come by once it is', () => {
  useGameStore.setState({ worldDrawn: true });
  const drawn = vi.spyOn(cloudMap, 'update').mockImplementation(() => {});
  vi.spyOn(cloudMap, 'show').mockImplementation(() => {});
  vi.spyOn(aurora, 'update').mockImplementation(() => {});
  const driver = new SkyDriver(), eye = new Vector3(0, 50, 0);
  /** A second at the clock's `cycle`: how many frames drew some of the sky, and whether one began it anew. */
  const second = (cycle: number) => {
    drawn.mockClear();
    for (let i = 0; i < 60; i++) driver.update({ renderer: {} as WebGPURenderer, eye, sky: sampleMood(0, cycle, makeSkyFrame()), mood: 0, cycle, uniforms: skyUniforms, tier: 'low', delta: 1 / 60 });
    return [drawn.mock.calls.length, drawn.mock.calls.some(([, , jump]) => jump)];
  };
  second(0.2);
  expect(second(0.2)).toEqual([60, false]);
  eyeLight.told = 0;
  expect(second(0.2)[0], 'its first picture is drawn wherever the player is').toBe(60);
  cloudMap.new = {} as typeof cloudMap.new;
  expect(second(0.21)[0], 'deep in a cave').toBe(0);
  second(0.6);
  eyeLight.told = 1;
  expect(second(0.6)).toEqual([60, true]);
});
