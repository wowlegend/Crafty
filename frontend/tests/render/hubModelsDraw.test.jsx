// @vitest-environment jsdom
// HubModels drawing each building's model in its place or, until the models load and wherever one failed, the block
// stand-in HubRender hands it.
import { describe, it, expect, vi } from 'vitest';
import * as THREE from 'three';
import { act, render, cleanup } from '@testing-library/react';

vi.mock('../../src/render/MobToonMaterial', () => ({ MobToonMaterial: () => null }));
const { default: HubModels } = await import('../../src/render/HubModels.jsx');

describe('HubModels', () => {
  const buildings = [{ kind: 'forge', pos: [1, 2], rot: 0.3 }, { kind: 'cabin', pos: [3, 4] }];

  it('draws the block stand-ins until the models load, then each loaded model in its place', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {}); // React DOM has no <group> or <mesh>
    let resolve;
    const load = () => new Promise((r) => { resolve = r; });
    const fallback = (kind) => <i data-blocks={kind} />;
    let view;
    await act(async () => { view = render(<HubModels buildings={buildings} fallback={fallback} load={load} />); });
    const blocks = () => [...view.container.querySelectorAll('[data-blocks]')].map((n) => n.dataset.blocks);
    expect(blocks()).toEqual(['forge', 'cabin']);
    expect(view.container.querySelectorAll('mesh').length).toBe(0);
    await act(async () => resolve({ forge: new THREE.BoxGeometry(), cabin: null }));
    expect(view.container.querySelectorAll('mesh').length, 'the loaded model is not drawn').toBe(1);
    expect(blocks(), 'a failed model leaves its stand-in, a loaded one takes its place').toEqual(['cabin']);
    const placed = [...view.container.children].map((g) => [g.getAttribute('position'), g.getAttribute('rotation')]);
    expect(placed).toEqual([['1,0,2', '0,0.3,0'], ['3,0,4', '0,0,0']]);
    expect(view.container.children[0].querySelector('mesh'), 'the model is not in its building\'s place').not.toBeNull();
    cleanup();
    error.mockRestore();
  });
});
