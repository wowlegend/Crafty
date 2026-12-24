// @vitest-environment jsdom
import { expect, it } from 'vitest';
import * as THREE from 'three';
import { fakeDevice } from '../_support/fakeCard.js';

// Once a frame has been drawn a few times, nothing in it is new: every draw reads what was worked out for it (render/quickDraws.ts).
// Two passes that three took for one, though the card drew them in two formats, had 14 draws worked out anew in every frame: 140 MB a
// minute that nothing let go, on every device that had once been on high.
const { device, canvas } = fakeDevice();
device.features.add('rg11b10ufloat-renderable');
Object.defineProperty(navigator, 'gpu', { value: { getPreferredCanvasFormat: () => 'bgra8unorm' }, configurable: true });
const { WebGPURenderer, RenderPipeline, MeshStandardNodeMaterial, MeshBasicNodeMaterial } = await import('three/webgpu');
const { buildNodePostChain, applyRenderScale, driveAmbient } = await import('../../src/render/nodePostFx.tsx');
const { installUniformArena } = await import('../../src/render/uniformArena.ts');
const { installQuickDraws, quickCounts } = await import('../../src/render/quickDraws.ts');
const { shareSkyLight } = await import('../../src/render/skyLightNode.ts');

it.each([[true, true], [true, false], [false, true], [false, false]])('frames that are all alike are worked out once (ambient light %s, shafts of light %s)', async (ambient, shafts) => {
  const gl = new WebGPURenderer({ device, canvas, antialias: false, depth: false });
  await gl.init();
  gl.setSize(801, 603, false);
  installUniformArena(gl.backend); installQuickDraws(gl); shareSkyLight(gl);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1.3, 0.1, 100);
  camera.position.z = 5;
  const sun = new THREE.Mesh(new THREE.SphereGeometry(), new MeshBasicNodeMaterial());
  scene.add(new THREE.Mesh(new THREE.BoxGeometry(), new MeshStandardNodeMaterial()), new THREE.HemisphereLight(), sun);
  const chain = buildNodePostChain(scene, camera, { hands: new THREE.Group(), scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera() }, shafts ? sun : null, { temporal: true, ambient });
  if (chain.shafts) chain.shafts.uniforms.on.value = 1;
  const pipeline = new RenderPipeline(gl, chain.output);
  pipeline.outputColorTransform = false;
  if (chain.ambient) driveAmbient(chain.ambient, { ambient: true }, camera);
  const frame = () => { applyRenderScale(chain, 0.8); gl._nodes.nodeFrame.update(); pipeline.render(); };
  frame();
  await new Promise((r) => setTimeout(r, 5));
  for (let i = 0; i < 10; i++) frame();
  const { slow, quick } = quickCounts;
  for (let i = 0; i < 20; i++) frame();
  expect(quickCounts.quick - quick).toBeGreaterThan(20 * 5);
  expect(quickCounts.slow - slow).toBe(0);
});
