// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { fakeDevice } from '../_support/fakeCard.js';
import { Effects } from '../../src/fight/effects.ts';
import { setDustMaterialFactory } from '../../src/render/dustMaterial.ts';
import { createDustNodeMaterial } from '../../src/render/dustNodeMaterial.ts';
import { bringGraphicsBack } from '../../src/render/graphicsBack.ts';
import { restage, stageDraws, type StagedRenderer } from '../../src/render/stagedDraws.ts';
import { useGameStore } from '../../src/store/useGameStore.tsx';

// The real renderer, on a card that draws nothing and takes its time over a program. What a blow throws up lives for a fifth of a second: were its
// programs asked for when it lands, nobody would see it.
const { WebGPURenderer, MeshBasicNodeMaterial } = await import('three/webgpu');
setDustMaterialFactory(createDustNodeMaterial);
vi.stubGlobal('navigator', Object.assign(navigator, { gpu: { getPreferredCanvasFormat: () => 'bgra8unorm' } }));

/** Frames the browser takes over a program. */
const TAKES = 6;
async function game() {
  const { device, canvas } = fakeDevice(), under: { left: number; done: () => void }[] = [];
  let answers = true, most = 0;
  device.createRenderPipelineAsync = () => new Promise((done) => { if (answers) under.push({ left: TAKES, done: () => done({ getBindGroupLayout: () => ({}) }) }); });
  const gl = new WebGPURenderer({ device: device as never, canvas: canvas as never, antialias: false });
  await gl.init();
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1.3, 0.1, 100), fx = new Effects(() => 0.5), shown = new Set<object>();
  scene.add(fx.group);
  camera.position.set(0, 1.6, 4);
  const stage = stageDraws(gl as unknown as StagedRenderer, [scene], () => 0); // this machine's own speed is out of it
  stage.play(); // the title has had its whole frame
  const watch = () => {
    const backend = gl.backend as unknown as { draw(o: { object: object }, info: object): void }, { draw } = backend;
    backend.draw = function (o, info) { shown.add(o.object); draw.call(this, o, info); };
  };
  watch();
  useGameStore.setState({ isSpawnChunkLoaded: true, worldDrawn: true });
  /** A frame of play, and what of the scene is on the screen in it. */
  const frame = async () => {
    shown.clear();
    fx.update(1 / 60, camera);
    gl.render(scene, camera);
    stage.play();
    most = Math.max(most, under.length);
    for (const u of under.splice(0)) if (--u.left > 0) under.push(u); else u.done();
    await new Promise((r) => setTimeout(r, 0));
    return shown;
  };
  return {
    gl, scene, frame, most: () => most,
    async walk(seconds: number) { for (let i = 0; i < seconds * 60; i++) await frame(); },
    /** The ground breaks under a blow that struck stone: which of its own things are there to be seen, and which are seen. */
    async blow() {
      fx.shock({ x: 0, y: 0, z: 0 }, 3, () => 0);
      fx.thud({ x: 0, y: 0, z: 0 }, 1);
      fx.scraped({ at: { x: 0, y: 1, z: 0 }, out: { x: 0, y: 0, z: 1 }, of: 'stone' }, 0, 3, { dust: 1, crumbs: 1, under: 1 });
      const seen = await frame(), there = fx.group.children.filter((o) => o.visible);
      return [there.length, there.filter((o) => seen.has(o)).length];
    },
    /** The card goes, in the middle of what it was building, and another comes. */
    async losesItsCard() {
      answers = false;
      scene.add(kind(20), kind(21));
      await frame();
      answers = true;
      expect(await bringGraphicsBack(gl, () => restage(gl as unknown as StagedRenderer))).toBe(true);
      watch();
    },
  };
}
/** The `n`th of many things with a program each. */
const kind = (n: number) => new THREE.Mesh(new THREE.PlaneGeometry(), new MeshBasicNodeMaterial({ transparent: !!(n & 1), depthWrite: !(n & 2), depthTest: !(n & 4), side: n & 8 ? THREE.BackSide : THREE.FrontSide, polygonOffset: true, polygonOffsetFactor: n }));

it('the first blow of a visit has its cracks, dust, crumbs and sparks, though a whole village stood in line before them', async () => {
  const { scene, walk, blow, most } = await game();
  scene.add(...Array.from({ length: 16 }, (_, n) => kind(n)));
  await walk(3);
  expect(await blow()).toEqual([4, 4]);
  expect(most(), 'a core was left for the frames').toBe(2);
});

it('so has the first after the graphics came back, and what the lost card never finished holds nothing up', async () => {
  const { scene, walk, blow, losesItsCard } = await game();
  await walk(2);
  await losesItsCard();
  scene.add(kind(1));
  await walk(2);
  expect(await blow()).toEqual([4, 4]);
});

it('another of a kind the card knows is on the screen in its first frame, while two programs and a third thing in line keep it busy', async () => {
  const { scene, frame, walk } = await game(), next = kind(1), unknown = [kind(2), kind(3), kind(4)];
  scene.add(kind(1));
  await walk(1);
  scene.add(...unknown);
  await frame(); await frame();
  scene.add(next);
  const seen = await frame();
  expect(unknown.some((o) => seen.has(o))).toBe(false);
  expect(seen.has(next)).toBe(true);
});

// A chest that is opened, a tree that is felled, a village left behind before their programs were built: three counted each off as one that used the
// buffers all drawn things share, the camera's numbers among them, and the last count took those from under what stands on the screen.
it('what goes before it was ever built takes nothing from what is drawn', async () => {
  const { gl, scene, frame, walk } = await game(), stands = kind(0), goes = Array.from({ length: 40 }, (_, n) => kind(n + 1));
  scene.add(stands);
  await walk(0.5);
  const queue = (gl.backend as unknown as { device: { queue: { writeBuffer: (to: unknown) => void } } }).device.queue, write = vi.spyOn(queue, 'writeBuffer');
  scene.add(...goes);
  for (let i = 0; i < 3; i++) await frame();
  for (const one of goes) { scene.remove(one); one.geometry.dispose(); one.material.dispose(); }
  for (let i = 0; i < 20; i++) { stands.position.x = i / 20; expect((await frame()).has(stands)).toBe(true); }
  expect(write.mock.calls.filter(([to]) => !to)).toHaveLength(0);
});
