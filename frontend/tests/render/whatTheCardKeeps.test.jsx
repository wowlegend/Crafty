// @vitest-environment jsdom
import { beforeAll, describe, expect, it, onTestFinished, vi } from 'vitest';
import * as THREE from 'three';
import React from 'react';
import { modelsFromDisk } from './_modelsFromDisk.js';
import { fakeDevice } from '../_support/fakeCard.js';
import { shaderFaults } from '../e2e/_boot.js';

// WHAT GOES OUT OF SIGHT LEAVES THE CARD. WebGPURenderer keeps a record of each thing it has drawn, with its buffers and all the
// thing itself holds, until the thing, or its material, says it is disposed. A material here is shared for the whole visit, so
// every stone walked past and every elite that died stayed for good, and a phone ends a page that only grows. The real renderer
// runs here on a card that draws nothing.
vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
vi.mock('../../src/render/CoverProps.tsx', () => ({ CoverProps: () => null }));
vi.mock('../../src/render/sward/SwardView.tsx', () => ({ SwardView: () => null, swardShows: () => false }));
vi.mock('@react-three/rapier', () => ({ RigidBody: () => null, CylinderCollider: () => null, CuboidCollider: () => null, useRapier: () => ({}) }));
// The dragon's lair takes seconds to work out, and jsdom loads none of its photographs: one corner of each thing in it, then.
vi.mock('../../src/render/lair/make.ts', () => {
  const picture = { data: new Uint8Array(4), w: 1, h: 1 }, glass = { position: new Float32Array(9), normal: new Int8Array(12), facet: new Float32Array(6), vein: new Float32Array(12) };
  const shape = { position: new Float32Array(9), normal: new Float32Array(9), color: new Float32Array(9), index: new Uint32Array([0, 1, 2]) };
  return { make: () => ({ glass, heart: glass, bones: shape, chains: shape, snags: shape, veins: picture, flakes: picture, split: picture, plates: picture }) };
});
vi.mock('../../src/render/surface.ts', async (real) => ({ ...await real(), surfacesHere: async () => [] }));
// What the land's helpers find near its middle: one triangle of each thing, and nothing from further off.
const land = vi.hoisted(() => {
  const near = (x, z) => Math.hypot(x, z) < 300, index = () => new Uint32Array([0, 1, 2]), corners = (size) => new Float32Array(3 * size).map((_, i) => (size === 3 ? [-1, 0, 0, 1, 0, 0, 0, 1, 0][i] : 1));
  const shape = (...names) => ({ data: [['position', corners(3), 3], ...names.map(([name, size]) => [name, corners(size), size])], index: index(), ball: [0, 0, 0, 2] });
  const finds = {
    fields: ({ x, z }) => ({ fields: near(x, z) ? [{ key: 'one', x: 0, y: 0, z: 0, position: corners(3), own: corners(4), index: index(), walls: { position: corners(3), normal: corners(3), own: corners(4), index: index() } }] : [] }),
    icefalls: ({ cx, cz }) => ({ fall: cx || cz ? null : { icefall: { foot: { x: 0, y: 0, z: 0 } }, shape: { position: corners(3), normal: corners(3), ice: corners(4), index: index(), far: index(), reach: 2, solid: { position: corners(3), index: index() } } } }),
    torrents: ({ cx, cz }) => ({ fall: cx || cz ? null : { torrent: { strands: [[{ x: 0, y: 0, z: 0, wide: 1 }]], top: 0, spray: [{}] }, water: shape(['normal', 3], ['uv', 2], ['flow', 4]), spray: shape(['about', 4], ['own', 2]), stones: shape(['normal', 3], ['color', 3]) } }),
  };
  return (name) => finds[name] && { onmessage: null, postMessage(ask) { this.onmessage?.({ data: { ...ask, ...finds[name](ask) } }); }, terminate() {} };
});
vi.mock('../../src/utils/helpers.ts', async (real) => { const its = await real(); return { ...its, helper: (name) => land(name) ?? its.helper(name) }; });
modelsFromDisk();
const { mountR3F } = await import('../gates/_r3f.jsx');
const { act } = await import('@react-three/fiber');
const { CharacterBody, loadCharacter } = await import('../../src/render/CharacterBody.tsx');
const { MOB_MODEL_URLS, loadCharacterModel } = await import('../../src/render/characterModels.ts');
const { BeastBody } = await import('../../src/render/BeastBody.tsx');
const { BEASTS } = await import('../../src/render/beastForms.ts');
const { useGameStore } = await import('../../src/store/useGameStore.tsx');
const { WebGPURenderer, MeshStandardNodeMaterial } = await import('three/webgpu');

let renderer, husk, card;
beforeAll(async () => {
  husk = await loadCharacter(MOB_MODEL_URLS.zombie);
  await loadCharacterModel(MOB_MODEL_URLS.emberhusk);
  await loadCharacterModel(BEASTS.ice.url); // before there is a card, or its pictures are packed for one
  const { device, canvas, live } = fakeDevice();
  card = live;
  Object.defineProperty(navigator, 'gpu', { value: { getPreferredCanvasFormat: () => 'bgra8unorm' }, configurable: true });
  renderer = new WebGPURenderer({ device, canvas, antialias: false });
  await renderer.init();
  renderer.shadowMap.enabled = true;
});
const kept = () => [...renderer._objects._renderObjects].map((o) => o.object.name || o.object.type);
const camera = new THREE.PerspectiveCamera(60, 1.3, 0.1, 100);
camera.position.set(0, 3, 14);

/** Puts one after another on stage, draws it and takes it away; how many records and pictures (a body's bones are one) of each are left over once the first is gone. */
async function passes(one, n = 3) {
  const root = await mountR3F(<group name="stage" />, { webgpu: true }), { scene } = root.three();
  const sun = new THREE.DirectionalLight();
  sun.castShadow = true;
  sun.position.set(3, 9, 5);
  scene.add(sun, new THREE.AmbientLight());
  let before = 0, most = 0, pictures = 0;
  for (let i = 0; i <= n; i++) {
    await act(async () => { root.render(<group name="stage">{one(i)}</group>); });
    await root.step(2);
    scene.updateMatrixWorld(true);
    renderer.render(scene, camera);
    most = Math.max(most, kept().length - before);
    await act(async () => { root.render(<group name="stage" />); });
    await root.step(1);
    await new Promise((r) => setTimeout(r, 20)); // React Three Fiber disposes when the page is idle
    renderer.render(scene, camera);
    if (i === 0) { before = kept().length; pictures = renderer.info.memory.textures; }
  }
  expect(most, 'it was drawn').toBeGreaterThan(0);
  return [(kept().length - before) / n, (renderer.info.memory.textures - pictures) / n];
}

// The specs that look for a shader no card takes once looked for words that only the renderer before this one wrote, and passed any.
it('a shader that the card refuses is said in words that the play specs look for', async () => {
  const said = vi.spyOn(console, 'error').mockImplementation(() => {}), { device } = renderer.backend, answer = device.popErrorScope;
  device.popErrorScope = async () => ({ message: 'no' });
  try {
    renderer.render(new THREE.Scene().add(new THREE.Mesh(new THREE.BoxGeometry(), new MeshStandardNodeMaterial({ name: 'the sea' }))), camera);
    await new Promise((r) => setTimeout(r));
    expect(shaderFaults(said.mock.calls.map((a) => a.join(' '))).join()).toMatch(/the sea/);
  } finally { device.popErrorScope = answer; said.mockRestore(); }
});

describe('what the card keeps of a thing that is gone', () => {
  it('a broken stone walked past', async () => {
    const { Seal } = await import('../../src/missions/mend/Seal.tsx');
    const place = { id: 'fire', x: 0, y: 0, z: 0, yaw: 0 };
    expect(await passes((i) => <Seal key={i} place={place} age={() => -1} />)).toEqual([0, 0]);
  }, 60_000);

  it('a monster that died, a plain one and one of the blood moon', async () => {
    for (const elite of [undefined, 'blood']) {
      const mob = (i) => <CharacterBody key={i} gltf={husk.gltf} motion={husk.motion} entity={{ id: i, type: 'zombie', elite, position: new THREE.Vector3(), health: 5 }} />;
      expect(await passes(mob), elite ?? 'plain').toEqual([0, 0]);
    }
  }, 60_000);

  it('a beast\'s shape that was put off', async () => {
    const read = () => ({ deed: { speed: 0, ahead: 1, vy: 0, grounded: true, bornAt: 0, strikeAt: 0, hurtAt: 0, powerAt: 0 }, side: 0, flash: 0 });
    expect(await passes((i) => <BeastBody key={i} own element="ice" read={read} />)).toEqual([0, 0]);
  }, 60_000);

  it('whoever stood in the Hearth\'s fire yesterday', async () => {
    const { Vision } = await import('../../src/night/lords/Vision.tsx');
    const { hearthGlowRef } = await import('../../src/render/hearthGlow.ts');
    const { isDay, nightCount, lords } = useGameStore.getState(), glow = hearthGlowRef.current;
    hearthGlowRef.current = 1;
    const comes = (i) => { useGameStore.setState({ isDay: true, nightCount: i + 1, lords: { coming: { night: i + 2, type: 'emberhusk', name: [1, 2], natures: ['stone'], saw: null, beat: 0, how: null }, marks: [], tally: {} } }); return <Vision key={i} />; };
    expect((await passes(comes))[1]).toBe(0);
    useGameStore.setState({ isDay, nightCount, lords });
    hearthGlowRef.current = glow;
  }, 60_000);

  it('the grass of a quality that was left', async () => {
    const { default: GroundCover } = await import('../../src/render/GroundCover.tsx');
    const before = useGameStore.getState().qualityTier, blades = () => kept().filter((name) => /^grass-/.test(name)).length;
    useGameStore.setState({ qualityTier: 'low' });
    const root = await mountR3F(<GroundCover />, { webgpu: true }), { scene } = root.three();
    const draw = async () => {
      await root.step(2);
      await new Promise((r) => setTimeout(r, 20));
      scene.traverse((o) => { if (/^grass-/.test(o.name)) { o.visible = true; o.geometry.instanceCount = 1; } }); // no land is loaded here to show any
      scene.updateMatrixWorld(true);
      renderer.render(scene, camera);
    };
    await draw();
    const one = blades();
    expect(one).toBeGreaterThan(0);
    for (const tier of ['med', 'low', 'med', 'low']) { await act(async () => { useGameStore.setState({ qualityTier: tier }); }); await draw(); }
    expect(blades()).toBe(one);
    await root.unmount();
    useGameStore.setState({ qualityTier: before });
  }, 60_000);

  it('the buffers that a wood of many kinds has outgrown', async () => {
    const { PiecePool, poolsLieOn } = await import('../../src/render/pieces.ts');
    poolsLieOn(renderer._geometries.attributes); // as render/quickDraws.ts does
    const pool = new PiecePool([{ of: Float32Array, stride: 3, parts: [['position', 3, 0]] }], { stride: 4, parts: [['at', 4, 0]] }, { vertices: 1024, indices: 1024, placed: 4 });
    const scene = new THREE.Scene().add(pool.mesh(new MeshStandardNodeMaterial())), before = new Set(card.buffers), held = () => [...card.buffers].filter((b) => !before.has(b) && b.usage & (GPUBufferUsage.VERTEX | GPUBufferUsage.INDEX)).map((b) => b.size);
    pool.geometry.instanceCount = 1;
    const sent = vi.spyOn(renderer.backend.device, 'createBuffer');
    for (let i = 0; i < 12; i++) { for (let k = 0; k <= i % 2; k++) pool.add([new Float32Array(900 * 3)], new Uint16Array(900)); pool.sent(1); renderer.render(scene, camera); }
    const now = [pool.geometry.getAttribute('position').data.array.byteLength, pool.geometry.index.array.byteLength];
    expect(held().filter((size) => size > 1000)).toEqual(now);
    expect(now[0] / (18 * 900 * 12), 'how much larger than what is in it').toBeLessThan(1.3);
    const sizes = sent.mock.calls.map(([b]) => b.size).filter((size) => size > 1000);
    expect(new Set(sizes).size, 'what still has room is not sent anew with what has not').toBe(sizes.length);
    sent.mockRestore();
  });

  it('the fields, the ice and the falls that somebody went away from, and a pane that was broken', async () => {
    const { FieldsView } = await import('../../src/render/FieldsView.tsx'), { IcefallsView } = await import('../../src/render/IcefallsView.tsx'), { TorrentsView } = await import('../../src/render/TorrentsView.tsx');
    const { LandMesh } = await import('../../src/world/landMesh.ts'), { seedClimate } = await import('../../src/world/climate.ts');
    vi.stubGlobal('Worker', class {});
    onTestFinished(() => { vi.unstubAllGlobals(); });
    seedClimate(12345);
    const root = await mountR3F(<><FieldsView tier="low" /><IcefallsView /><TorrentsView /></>, { webgpu: true }), { scene, camera: eye } = root.three(), ground = new LandMesh(new MeshStandardNodeMaterial(), 100, 100);
    const glass = (from) => ({ positions: new Float32Array(9), normals: new Float32Array(9), uvs: new Float32Array(6), colors: new Float32Array(9), ao: new Float32Array(3), indices: new Uint16Array([0, 1, 2]), surfaceIndexCount: 0, drawnIndexCount: 0, glassFrom: from, sphere: [0, 0, 0, 1] });
    const things = async () => {
      await root.step(90);
      scene.updateMatrixWorld(true);
      scene.traverse((o) => { o.frustumCulled = false; });
      renderer.render(scene, camera);
      return [...new Set(kept().filter((name) => /^(field|icefall|torrent|panes)/.test(name)))].sort();
    };
    scene.add(new THREE.DirectionalLight(), ground);
    ground.setChunk(0, 0, glass(0));
    expect(await things()).toEqual(['field walls', 'field water', 'icefall', 'panes', 'torrent', 'torrent-spray', 'torrent-stones']);
    eye.position.set(6000, 0, 0);
    ground.setChunk(0, 0, glass(3));
    expect(await things()).toEqual([]);
    await root.unmount();
  }, 60_000);

  it('the lair of the dragon, however often somebody comes and goes', async () => {
    const { lairStands } = await import('../../src/render/lair/Lair.ts'), scene = new THREE.Scene(), near = new THREE.Group(), landmark = new THREE.Object3D();
    const things = () => kept().filter((name) => /^lair-/.test(name)).length;
    scene.add(near, new THREE.DirectionalLight());
    for (let visit = 0; visit < 2; visit++) {
      await new Promise((here) => { lairStands(near, landmark, 10, 320, here); });
      lairStands(near, landmark, 10, 320, () => {});
      near.traverse((o) => { o.frustumCulled = false; });
      renderer.render(scene, camera);
      expect(things()).toBeGreaterThan(5);
      lairStands(near, landmark, 700, 320, () => {});
      expect(things(), `visit ${visit + 1}`).toBe(0);
    }
  });

  it('the chain that drew the world before the quality went up', async () => {
    const { RenderPipeline } = await import('three/webgpu'), { buildNodePostChain, disposeChain } = await import('../../src/render/nodePostFx.tsx');
    const scene = new THREE.Scene(), hands = new THREE.Group(), stone = new MeshStandardNodeMaterial(), things = () => kept().filter((name) => name === 'a thing').length;
    const thing = (transparent) => Object.assign(new THREE.Mesh(new THREE.BoxGeometry(), transparent ? new MeshStandardNodeMaterial({ transparent }) : stone), { name: 'a thing', frustumCulled: false });
    scene.add(new THREE.DirectionalLight(), ...[0, 0, 0, 1].map(thing));
    hands.add(thing(0));
    const swap = () => {
      const chain = buildNodePostChain(scene, camera, { hands, scene: new THREE.Scene().add(hands), camera }, null, { ambient: false }), pipeline = new RenderPipeline(renderer, chain.output);
      pipeline.render();
      const drawn = things();
      disposeChain({ ...chain, pipeline });
      return [drawn, things()];
    };
    expect([swap(), swap()]).toEqual([[5, 0], [5, 0]]);
  });

  it('a tree that was felled and carried off', async () => {
    const { createFelling } = await import('../../src/render/trees/felling.ts'), { treePainter } = await import('../../src/render/trees/treePainter.ts');
    const scene = new THREE.Scene(), wood = () => Object.assign(new MeshStandardNodeMaterial(), { uniforms: {} }), painter = treePainter(null, () => ({ body: wood(), shadow: wood() })); // the forest's own two
    const grown = { place: new Float32Array(15), look: new Uint8Array(16 * 40), index: new Uint32Array([0, 1, 2]) };
    const felling = createFelling({
      grownOf: () => grown, add: (m) => scene.add(m), remove: (m) => scene.remove(m),
      one: painter.one,
      around: { ground: () => 0, crack() {}, land() {}, shed() {}, taker: () => null, taken() {} },
    });
    const felled = () => kept().filter((name) => /^felled/.test(name)).length;
    felling.fell({ x: 0, y: 0, z: 0, kind: 0, seed: 7, source: 'player' }, 1, 0);
    felling.step(0.05);
    renderer.render(scene, camera);
    expect(felled(), 'it and its shadow').toBeGreaterThan(1);
    for (let i = 0; i < 400 && felling.count; i++) { felling.step(0.05); renderer.render(scene, camera); }
    expect(felling.count).toBe(0);
    expect(felled()).toBe(0);
  });
});
