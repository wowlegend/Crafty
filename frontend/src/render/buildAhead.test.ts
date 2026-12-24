import { expect, it, vi } from 'vitest';
import { buildAhead } from './buildAhead.ts';

it('has a program built without drawing, says when it is, and leaves the renderer drawing as before', async () => {
  let compiled = () => {};
  const drawn = vi.fn(), ready = vi.fn(), update = () => {};
  const renderer = {
    _renderObjectDirect: drawn, _currentRenderContext: {},
    _objects: { get: () => ({}) }, _nodes: { updateBefore: update, updateForRender: update }, _geometries: { updateForRender: update }, _bindings: { updateForRender: update },
    _pipelines: { getForRender: (_: object, made: Promise<void>[]) => { made.push(new Promise((go) => { compiled = go; })); } },
  };
  const paint = () => renderer._renderObjectDirect({ geometry: { drawRange: {} } }, {}, {}, {}, {}, null, {});
  const waits = buildAhead(renderer, paint).then(ready);
  await Promise.resolve();
  expect(drawn).not.toHaveBeenCalled();
  expect(ready).not.toHaveBeenCalled();
  compiled();
  await waits;
  paint();
  expect(drawn).toHaveBeenCalledTimes(1);
});
