import { describe, it, expect } from 'vitest';
import { stageDraws, BUILD_MS, OPENING_MS, type StagedRenderer } from '../../src/render/stagedDraws.ts';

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
  const frame = (scene: object, objects: object[], camera: { isOrthographicCamera?: boolean } = {}) => { shown.length = 0; for (const o of objects) renderer._renderObjectDirect(o as never, {}, scene, camera, {}, null, {}); return [...shown]; };
  return { renderer, frame, now: () => clock, compiled: () => compiling.splice(0).forEach((f) => f()) };
}
const thing = (name: string) => ({ name, geometry: { drawRange: {} } });

describe('things seen for the first time', () => {
  it('join over the next frames, a frame building only what its budget holds, and never leave again', () => {
    const world = {}, three = fake(BUILD_MS * 0.6);
    const next = stageDraws(three.renderer, [world], three.now);
    const land = thing('land'), site = [thing('a'), thing('b'), thing('c')];
    next();
    expect(three.frame(world, [land])).toEqual(['land']);
    next();
    three.frame(world, [land]); // nothing left out: the world stands
    next();
    expect(three.frame(world, [land, ...site])).toEqual(['land']); // a and b are compiling, c waits
    three.compiled(); next();
    expect(three.frame(world, [land, ...site])).toEqual(['land', 'a', 'b']);
    three.compiled(); next();
    expect(three.frame(world, [land, ...site])).toEqual(['land', 'a', 'b', 'c']);
  });

  it('leave the first frame to the ground and the sky, and their shadows wait for them', () => {
    const world = {}, three = fake(OPENING_MS * 0.6), sun = { isOrthographicCamera: true };
    const next = stageDraws(three.renderer, [world], three.now);
    const ground = [thing('land'), thing('sky')], trees = [thing('a'), thing('b'), thing('c')];
    next();
    expect(three.frame(world, [...ground, ...trees])).toEqual(['land', 'sky']); // a and b are compiling, c waits
    three.compiled(); next();
    three.renderer._currentRenderContext = {}; // the sun's map, drawn before the world
    expect(three.frame(world, [...ground, ...trees], sun)).toEqual([]);
  });

  it('are staged once on a renderer, however often the post chain is built', () => {
    const world = {}, three = fake(1);
    const next = stageDraws(three.renderer, [world], three.now), wrapped = three.renderer._renderObjectDirect;
    expect(stageDraws(three.renderer, [world], three.now)).toBe(next);
    expect(three.renderer._renderObjectDirect).toBe(wrapped);
  });

  it('leaves the full-screen passes and other scenes alone', () => {
    const three = fake(50);
    const next = stageDraws(three.renderer, [{}], three.now);
    next();
    expect(three.frame({}, [thing('bloom'), thing('grade')])).toEqual(['bloom', 'grade']);
  });
});
