import { describe, expect, it, vi } from 'vitest';
import type { Texture } from 'three';
import { installLetGo } from '../../src/render/letGo.ts';
import { whenDrawn } from '../_support/whenLoaded.js';

vi.mock('../../src/render/trees/treeModels.worker.ts?worker', () => ({ default: class { postMessage() {} terminate() {} } }));

describe('the leaves, packed', () => {
  it('go from the page once they are on the card, and come back as they were packed for a card that takes its place', async () => {
    const { foliageTextures } = await import('../../src/render/trees/foliage.ts');
    const levels = (k: number) => [512, 256, 128].map((width, i) => ({ data: new Uint8Array([k, i]), width, height: width }));
    const layers = { detail: levels(1), relief: levels(2), format: 36492 };
    const card = () => { const shown: number[][][] = []; return { shown, updateTexture(t: Texture) { shown.push(t.mipmaps!.map((m) => [...(m as unknown as { data: Uint8Array }).data])); } }; };
    const first = card(), second = card();
    installLetGo(first);
    const { detail } = foliageTextures(layers, 'med');
    expect(foliageTextures(layers, 'high').detail, 'a step in play keeps the ones that are there').toBe(detail);
    first.updateTexture(detail);
    expect(first.shown).toEqual([[[1, 1], [1, 2]]]);
    expect(layers.detail.every((l) => l.data === null)).toBe(true);
    installLetGo(second);
    expect(await whenDrawn(() => { second.updateTexture(detail); return second.shown[0]; }, () => {})).toEqual([[1, 1], [1, 2]]);
    expect(detail.format).toBe(36492);
  });
});
