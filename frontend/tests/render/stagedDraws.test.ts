import { describe, it, expect } from 'vitest';
import { stageDraws, BUILD_MS, type StagedRenderer } from '../../src/render/stagedDraws.ts';

/** three's renderer: a draw shows its object once its pipeline is compiled, and builds what it lacks on the spot. */
function fake(costMs: number) {
  let clock = 0;
  const shown: string[] = [], compiling: (() => void)[] = [];
  const data = new Map<object, { pipeline?: { ready: boolean } }>();
  const of = (o: object) => data.get(o) ?? data.set(o, {}).get(o)!;
  const renderer = {
    _currentRenderContext: {}, _currentRenderBundle: null,
    _objects: { get: (object: object) => object },
    _nodes: { updateBefore() {}, updateForRender() { clock += costMs; } },
    _geometries: { updateForRender() {} }, _bindings: { updateForRender() {} },
    _pipelines: {
      get: of,
      getForRender(o: object, promises: Promise<unknown>[]) { const pipeline = { ready: false }; of(o).pipeline = pipeline; promises.push(Promise.resolve()); compiling.push(() => { pipeline.ready = true; }); },
    },
    _renderObjectDirect(object: { name: string }) { const d = of(object); d.pipeline ??= { ready: true }; if (d.pipeline.ready) shown.push(object.name); },
  } as unknown as StagedRenderer;
  const frame = (scene: object, objects: object[]) => { shown.length = 0; for (const o of objects) renderer._renderObjectDirect(o as never, {}, scene, {}, {}, null, {}); return [...shown]; };
  return { renderer, frame, now: () => clock, compiled: () => compiling.splice(0).forEach((f) => f()) };
}
const thing = (name: string) => ({ name, geometry: { drawRange: {} } });

describe('things seen for the first time', () => {
  it('join over the next frames, a frame building only what its budget holds, and never leave again', () => {
    const world = {}, three = fake(BUILD_MS * 0.6);
    const next = stageDraws(three.renderer, [world], three.now);
    const land = thing('land'), site = [thing('a'), thing('b'), thing('c')];
    expect(three.frame(world, [land])).toEqual(['land']); // the first frame builds all it meets
    next();
    expect(three.frame(world, [land, ...site])).toEqual(['land']); // a and b are compiling, c waits
    three.compiled(); next();
    expect(three.frame(world, [land, ...site])).toEqual(['land', 'a', 'b']);
    three.compiled(); next();
    expect(three.frame(world, [land, ...site])).toEqual(['land', 'a', 'b', 'c']);
  });

  it('are staged once on a renderer, however often the post chain is built, and the world does not go out while one takes over', () => {
    const world = {}, three = fake(BUILD_MS * 2), land = ['hill', 'trees', 'sky'].map(thing);
    const next = stageDraws(three.renderer, [world], three.now), wrapped = three.renderer._renderObjectDirect;
    three.frame(world, land);
    next();
    three.renderer._currentRenderContext = {}; // the new chain's own targets
    expect(stageDraws(three.renderer, [world], three.now)).toBe(next);
    expect(three.renderer._renderObjectDirect).toBe(wrapped);
    expect(three.frame(world, [...land, thing('new light')])).toEqual(['hill', 'trees', 'sky', 'new light']);
    next();
    expect(three.frame(world, [...land, thing('site')])).toEqual(['hill', 'trees', 'sky']);
  });

  it('leaves the full-screen passes and other scenes alone', () => {
    const three = fake(50);
    const next = stageDraws(three.renderer, [{}], three.now);
    next();
    expect(three.frame({}, [thing('bloom'), thing('grade')])).toEqual(['bloom', 'grade']);
  });
});
