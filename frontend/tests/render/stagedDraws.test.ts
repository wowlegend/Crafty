import { describe, it, expect } from 'vitest';
import { Group, Material, Mesh } from 'three';
import { meanwhile, stageDraws, stillToCome, untilBuilt, BUILD_MS, type StagedRenderer } from '../../src/render/stagedDraws.ts';

/** three's renderer: a draw shows its object once its pipeline is compiled, and builds what it lacks on the spot. */
function fake(costMs: number) {
  let clock = 0;
  const shown: string[] = [], freed: string[] = [], compiling: (() => void)[] = [];
  const data = new Map<object, { pipeline?: { ready: boolean } }>();
  const of = (o: object) => data.get(o) ?? data.set(o, {}).get(o)!;
  const renderer = {
    _currentRenderContext: {}, _currentRenderBundle: null,
    _objects: { get: (object: object) => object },
    _nodes: { nodeBuilderCache: new Map(), get: () => ({ nodeBuilderState: {} }), updateBefore() {}, updateForRender() { clock += costMs; } },
    _geometries: { updateForRender() {}, deleteNodeAttributes(o: { getAttributes(): { name: string }[] }) { freed.push(...o.getAttributes().map((a) => a.name)); } }, _bindings: { updateForRender() {} },
    _pipelines: {
      get: of,
      getForRender(o: object, promises: Promise<unknown>[]) { const pipeline = { ready: false }; of(o).pipeline = pipeline; promises.push(Promise.resolve()); compiling.push(() => { pipeline.ready = true; }); },
    },
    _renderObjectDirect(object: { name: string }) { const d = of(object); d.pipeline ??= { ready: true }; if (d.pipeline.ready) shown.push(object.name); },
  } as unknown as StagedRenderer;
  const frame = (scene: object, objects: object[], material: object = {}) => { shown.length = 0; for (const o of objects) renderer._renderObjectDirect(o as never, material, scene, {}, {}, null, {}); return [...shown]; };
  return { renderer, frame, freed, spend: (ms: number) => { clock += ms; }, now: () => clock, compiled: () => compiling.splice(0).forEach((f) => f()) };
}
const thing = (name: string) => ({ name, geometry: { drawRange: {} } });

describe('things seen for the first time', () => {
  it('join over the next frames, a frame building only what its budget holds, and never leave again', async () => {
    const world = {}, three = fake(BUILD_MS * 0.6);
    const { play } = stageDraws(three.renderer, [world], three.now);
    const land = thing('land'), site = [thing('a'), thing('b'), thing('c')];
    expect(three.frame(world, [land])).toEqual(['land']); // the first frame builds all it meets
    play();
    expect(three.frame(world, [land, ...site])).toEqual(['land']); // a and b are compiling, c waits
    three.compiled(); await Promise.resolve(); play();
    expect(three.frame(world, [land, ...site])).toEqual(['land', 'a', 'b']);
    three.compiled(); await Promise.resolve(); play();
    expect(three.frame(world, [land, ...site])).toEqual(['land', 'a', 'b', 'c']);
  });

  it('wait for no shader but their own: the land behind you stands there as you turn, whatever is being written', async () => {
    const world = {}, three = fake(BUILD_MS * 2), { play } = stageDraws(three.renderer, [world], three.now), rock = {};
    const { _objects, _nodes, _pipelines, _bindings } = three.renderer as unknown as Record<string, Record<string, unknown>>, own = { vertexShader: 'v', fragmentShader: 'f' };
    // Another piece of land has the first one's looks, and the first one's program is on the card.
    Object.assign(_objects!, { get: (o: { initialCacheKey?: string; name: string }) => Object.assign(o, { initialCacheKey: o.name.split(' ')[0] }) });
    Object.assign(_nodes!, { nodeBuilderCache: new Map([['land', own]]), updateForRender() {} });
    Object.assign(_bindings!, { updateForRender: () => three.spend(0.5) });
    Object.assign(_pipelines!, { programs: { vertex: new Map([['v', {}]]), fragment: new Map([['f', {}]]) }, caches: new Map([['one', {}]]), _getRenderCacheKey: () => 'one' });
    const compile = _pipelines!.getForRender as (o: object, made: unknown[]) => void, get = _pipelines!.get as (o: object) => { pipeline?: object };
    _pipelines!.getForRender = (o: { name: string }, made: unknown[]) => { if (o.name.startsWith('land')) get(o).pipeline = { ready: true }; else { three.spend(BUILD_MS * 2); compile(o, made); } };
    const lands = Array.from({ length: 12 }, (_, i) => thing(`land ${i}`));
    play();
    expect(three.frame(world, [thing('tower'), thing('mill'), ...lands], rock)).toHaveLength(8); // four milliseconds of it, half a one each
    play();
    expect(three.frame(world, [thing('forge'), ...lands], rock)).toHaveLength(12);
  });

  it('are drawn into a single point behind the title, a few a frame and each once, so that the card has met them before the first picture', async () => {
    const world = {}, three = fake(0), cuts: number[][] = [], stage = stageDraws(three.renderer, [world], three.now), site = ['a', 'b', 'c', 'd', 'e'].map(thing), none = { has: () => false };
    Object.assign(three.renderer, { backend: { get: () => ({ currentPass: { setScissorRect: (...cut: number[]) => { cuts.push(cut); } } }) } });
    const unseen = async () => { stage.warm(100, none); const drew = [...three.frame(world, site)]; three.compiled(); await new Promise((r) => { setTimeout(r); }); return drew; };
    expect(await unseen()).toEqual([]); // no program is there yet
    expect(await unseen()).toEqual(['a', 'b']);
    expect(await unseen()).toEqual(['c', 'd']);
    expect(await unseen()).toEqual(['e']);
    expect(await unseen()).toEqual([]);
    expect(cuts).toEqual(Array(5).fill([0, 0, 1, 1]));
    stage.play();
    expect(three.frame(world, site)).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('are known by what they hang under, so that a film of them begins with the last', async () => {
    const world = {}, three = fake(BUILD_MS * 2), { play } = stageDraws(three.renderer, [world], three.now), ring = new Group(), piece = Object.assign(new Mesh(), { name: 'piece' });
    ring.add(piece);
    play();
    three.frame(world, [piece]);
    expect(stillToCome(ring)).toBe(true);
    expect(stillToCome(new Group())).toBe(false);
    three.compiled(); await Promise.resolve(); play();
    three.frame(world, [piece]);
    expect(stillToCome(ring)).toBe(false);
  });

  it('are handed to the browser two at a time, so that a core is left for the frames', async () => {
    const world = {}, three = fake(0), stage = stageDraws(three.renderer, [world], three.now), site = ['a', 'b', 'c', 'd', 'e'].map(thing);
    stage.play();
    three.frame(world, site);
    three.compiled(); // the promises of the first two are not heard yet
    stage.play();
    expect(three.frame(world, site)).toEqual(['a', 'b']);
    await Promise.resolve(); stage.play(); three.frame(world, site); three.compiled(); await Promise.resolve(); stage.play();
    expect(three.frame(world, site)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('are staged once on a renderer, however often the post chain is built, and the world does not go out while one takes over', () => {
    const world = {}, three = fake(BUILD_MS * 2), land = ['hill', 'trees', 'sky'].map(thing);
    const stage = stageDraws(three.renderer, [world], three.now), { play } = stage, wrapped = three.renderer._renderObjectDirect;
    three.frame(world, land);
    play();
    three.renderer._currentRenderContext = {}; // the new chain's own targets
    expect(stageDraws(three.renderer, [world], three.now)).toBe(stage);
    expect(three.renderer._renderObjectDirect).toBe(wrapped);
    expect(three.frame(world, [...land, thing('new light')])).toEqual(['hill', 'trees', 'sky', 'new light']);
    play();
    expect(three.frame(world, [...land, thing('site')])).toEqual(['hill', 'trees', 'sky']);
  });

  it('wait in a scene that only a later chain has too: the sun, for a picture that gets its beams in the middle of play', () => {
    const world = {}, sky = {}, three = fake(BUILD_MS * 2), sun = thing('sun');
    stageDraws(three.renderer, [world], three.now);
    const { play, waiting } = stageDraws(three.renderer, [world, sky], three.now);
    play();
    expect(three.frame(sky, [sun])).toEqual([]);
    expect([...waiting()]).toContain(sun);
  });

  it('have no shader written for them when they go before their turn: three would write it for whatever is drawn into then, and keep it for all of their kind', () => {
    const three = fake(0);
    stageDraws(three.renderer, [{}], three.now);
    const { _geometries } = three.renderer;
    _geometries.deleteNodeAttributes({ ...thing('in line'), _nodeBuilderState: null } as never);
    expect(three.freed).toEqual([]);
  });

  it('take only what their shader brought along when they go: corners taken off a shape first are others\' too', () => {
    const three = fake(0), brought = { name: 'brought' }, corners = { name: 'corners' };
    stageDraws(three.renderer, [{}], three.now);
    three.renderer._geometries.deleteNodeAttributes({
      ...thing('a suit'), getAttributes: () => [brought, corners],
      _nodeBuilderState: { nodeAttributes: [{ node: { attribute: brought, getObjectAttribute: () => brought } }, { node: null }] },
    } as never);
    expect(three.freed).toEqual(['brought']);
  });

  it('are drawn by another material until the card has their own program, which it is asked for once nothing else waits', async () => {
    const world = {}, three = fake(0), stand = new Material(), own = meanwhile(new Material(), stand), house = thing('house'), kept = thing('kept'), drawnBy: unknown[] = [];
    three.renderer._objects.get = ((object: object, material: object) => (material === own ? kept : object)) as never;
    const draw = three.renderer._renderObjectDirect;
    three.renderer._renderObjectDirect = function by(...of) { drawnBy.push(of[1]); draw.apply(this, of); };
    const { play } = stageDraws(three.renderer, [world], three.now), other = thing('other');
    const frame = async (...of: object[]) => { play(); drawnBy.length = 0; three.frame(world, of, own); three.compiled(); await new Promise((r) => { setTimeout(r); }); return [...new Set(drawnBy)]; };
    expect(await frame(house, other)).toEqual([stand]); // first in line: what stands in for it
    expect(await frame(house, other)).toEqual([stand]); // now its own is asked for
    expect(await frame(house)).toEqual([own]);
  });

  it('leaves the full-screen passes and other scenes alone', () => {
    const three = fake(50);
    const { play } = stageDraws(three.renderer, [{}], three.now);
    play();
    expect(three.frame({}, [thing('bloom'), thing('grade')])).toEqual(['bloom', 'grade']);
  });

  it('are built behind the title without a draw, the full-screen passes with them, and said to be ready once they compiled', async () => {
    const world = {}, three = fake(BUILD_MS), bloom = {}, other = {};
    const stage = stageDraws(three.renderer, [world], three.now), built = untilBuilt(stage.waiting);
    const land = ['hill', 'trees', 'sky'].map(thing), quad = thing('quad');
    const frame = () => { stage.warm(BUILD_MS * 1.5, { has: (m) => m === bloom }); const shown = three.frame(world, land); shown.push(...three.frame({}, [quad], bloom)); return shown; };
    expect(frame()).toEqual([]); // hill, trees and bloom are compiling, sky waits
    expect(stage.waiting().size).toBe(4);
    expect(built()).toBe(false);
    three.compiled(); await Promise.resolve();
    expect(frame()).toEqual([]);
    land.push(thing('late')); // arrives while the last of the first ones compile
    three.compiled(); await Promise.resolve(); frame();
    expect(built()).toBe(true);
    expect(three.frame({}, [quad], other)).toEqual(['quad']); // a pass that is not the chain's, a bake, draws
    stage.play();
    expect(three.frame(world, land.slice(0, 3))).toEqual(['hill', 'trees', 'sky']);
  });

  it('hold back the full-screen passes they are told may come late, and build those off the page too', async () => {
    const world = {}, three = fake(BUILD_MS), glow = {}, stage = stageDraws(three.renderer, [world], three.now), quad = thing('glow'), land = thing('land');
    const frame = () => { stage.play(new Set([glow])); const shown = three.frame(world, [land]); return [...shown, ...three.frame({}, [quad], glow)]; };
    expect(frame()).toEqual([]); // the land takes the frame's time
    expect(stage.waiting()).toEqual(new Set([land, glow]));
    three.compiled(); await Promise.resolve();
    expect(frame()).toEqual(['land']);
    expect(stage.waiting()).toEqual(new Set([glow]));
    three.compiled(); await Promise.resolve();
    expect(frame()).toEqual(['land', 'glow']);
    expect(stage.waiting().size).toBe(0);
  });

  it('have nothing built for the world\'s picture if they are there for their shadow alone, and no first picture waits for it', () => {
    const world = {}, three = fake(1), stage = stageDraws(three.renderer, [world], three.now), into = three.renderer as { _currentSourceMaterial: object | null };
    const crown = thing('crown'), shade = Object.assign(thing('its shadow'), { castsOnly: true });
    into._currentSourceMaterial = null;
    stage.warm(100, new Set());
    three.frame(world, [crown, shade]);
    expect([...stage.waiting()]).toEqual([crown]);
    into._currentSourceMaterial = {}; // three draws the sun's maps so, in the thing's own material's place
    stage.warm(100, new Set());
    three.frame(world, [shade]);
    expect(stage.waiting().has(shade)).toBe(true);
  });

  it('ask only for what comes first while they are told to, and wait for nothing else', async () => {
    const world = {}, three = fake(1), stage = stageDraws(three.renderer, [world], three.now), built = untilBuilt(stage.waiting);
    const all = ['grass', 'land', 'sky'].map(thing), first = (o: object) => o !== all[0], none = { has: () => false };
    stage.warm(BUILD_MS, none, first); three.frame(world, all);
    expect(stage.waiting()).toEqual(new Set(all.slice(1)));
    expect(built()).toBe(false);
    three.compiled(); await Promise.resolve();
    expect(built()).toBe(true);
    stage.warm(BUILD_MS, none); three.frame(world, all);
    expect(stage.waiting()).toEqual(new Set([all[0]]));
  });
});
