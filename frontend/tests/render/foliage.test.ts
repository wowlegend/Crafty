import { describe, expect, it, vi } from 'vitest';
import type { Texture } from 'three';
import { installLetGo } from '../../src/render/letGo.ts';

vi.mock('../../src/render/trees/treeModels.worker.ts?worker', () => ({ default: class { postMessage() {} terminate() {} } }));

describe('the leaves, packed', () => {
  it('come back for the finer quality after a coarser one let every step go', async () => {
    const { foliageTextures } = await import('../../src/render/trees/foliage.ts');
    const levels = (k: number) => [512, 256, 128].map((width, i) => ({ data: new Uint8Array([k, i]), width, height: width }));
    const layers = { detail: levels(1), relief: levels(2), format: 36492 };
    const shown: [string, number, number[][]][] = [];
    const backend = { updateTexture(t: Texture) { shown.push([t.uuid, t.version, t.mipmaps!.map((m) => [...(m as unknown as { data: Uint8Array }).data])]); } };
    installLetGo(backend);
    const med = foliageTextures(layers, 'med'), high = foliageTextures(layers, 'high');
    backend.updateTexture(med.detail);
    expect(shown.map((s) => s[2])).toEqual([[[1, 1], [1, 2]]]);
    expect(layers.detail.every((l) => l.data === null)).toBe(true);
    backend.updateTexture(high.detail);
    expect(shown).toHaveLength(1);
    while (shown.length < 2) { await new Promise((go) => { setTimeout(go); }); backend.updateTexture(high.detail); } // the browser reads them back in its own time
    expect(shown[1]![2]).toEqual([[1, 0], [1, 1], [1, 2]]);
    expect(high.detail.format).toBe(36492);
  });
});
