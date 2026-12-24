// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { fakeDevice } from '../_support/fakeCard.js';
import { stageDraws, type StagedRenderer } from '../../src/render/stagedDraws.ts';

// The real renderer, on a card that draws nothing and takes its time over a program.
const { WebGPURenderer, MeshBasicNodeMaterial } = await import('three/webgpu');
vi.stubGlobal('navigator', Object.assign(navigator, { gpu: { getPreferredCanvasFormat: () => 'bgra8unorm' } }));

/** Frames the browser takes over a program. */
const TAKES = 6;
async function game() {
  const { device, canvas } = fakeDevice(), under: { left: number; done: () => void }[] = [];
  device.createRenderPipelineAsync = () => new Promise((done) => { under.push({ left: TAKES, done: () => done({ getBindGroupLayout: () => ({}) }) }); });
  const gl = new WebGPURenderer({ device: device as never, canvas: canvas as never, antialias: false });
  await gl.init();
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1.3, 0.1, 100), shown = new Set<object>();
  camera.position.set(0, 1.6, 4);
  const stage = stageDraws(gl as unknown as StagedRenderer, [scene], () => 0); // this machine's own speed is out of it
  stage.play(); // the title has had its whole frame
  const backend = gl.backend as unknown as { draw(o: { object: object }, info: object): void }, { draw } = backend;
  backend.draw = function (o, info) { shown.add(o.object); draw.call(this, o, info); };
  /** A frame of play, and what of the scene is on the screen in it. */
  const frame = async () => {
    shown.clear();
    gl.render(scene, camera);
    stage.play();
    for (const u of under.splice(0)) if (--u.left > 0) under.push(u); else u.done();
    await new Promise((r) => setTimeout(r, 0));
    return shown;
  };
  return { scene, frame, async walk(seconds: number) { for (let i = 0; i < seconds * 60; i++) await frame(); } };
}
/** The `n`th of many things with a program each. */
const kind = (n: number) => new THREE.Mesh(new THREE.PlaneGeometry(), new MeshBasicNodeMaterial({ transparent: !!(n & 1), depthWrite: !(n & 2), depthTest: !(n & 4), side: n & 8 ? THREE.BackSide : THREE.FrontSide, polygonOffset: true, polygonOffsetFactor: n }));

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
