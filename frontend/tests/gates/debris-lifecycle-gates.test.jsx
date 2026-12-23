// @vitest-environment jsdom
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import * as THREE from 'three';
import React, { Suspense } from 'react';
import { WARM_FRAMES } from '../../src/render/warmUp.js';

/**
 * THE BLOCK-BREAK DEBRIS IS DRAWN WHILE IT LIVES, AND WHILE NONE LIVES IT IS NOTHING: no body, no object, no draw
 * (world/BlockParticleSystem.jsx over world/debrisPool.js: eight dynamic cubes a broken block, 2 s each, 200 at most).
 *
 * What it guards:
 *  - three culls an InstancedMesh by a bounding sphere computed once, so the debris was almost never drawn wherever a
 *    block was mined;
 *  - a pool of 200 standing bodies cost every physics step a copy of each one's pose, and the renderer 400 objects to
 *    walk, with nothing on screen;
 *  - a cube's drawn place follows its body, between two physics steps too.
 *
 * Mounted: the real BlockParticleSystem under the real <Physics> of @react-three/rapier 2.2 (its ESM build, so it shares
 * the reconciler) through R3F's own createRoot, with a renderer whose render() runs three's own cull decision
 * (WebGLRenderer.projectObject: visible, layers, then `!frustumCulled || frustum.intersectsObject(object)`), and the
 * debris' worker message sent as the terrain worker sends it. Each row reads its instrument's positive case first.
 *
 * WHAT THIS DOES NOT CHECK: pixels or a GPU (the lookbook is read by a person), what the world's queries see of it
 * (tests/gates/verb-ledger-gates.test.jsx, tests/gates/player-debris-gates.test.jsx).
 *
 * Mutation-Proof: see the commit trailer.
 */

vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
vi.mock('@react-three/rapier', () => import('@react-three/rapier/dist/react-three-rapier.esm.js'));
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
// A burst's throws are drawn from Math.random: seeded, so every run throws the same cubes.
{
  let seed = 7;
  vi.spyOn(Math, 'random').mockImplementation(() => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; });
}

const _proj = new THREE.Matrix4();
const frustum = new THREE.Frustum();
/** A renderer that draws nothing and records what three's own cull would draw. */
function cullingRenderer(canvas) {
  return {
    domElement: canvas, shadowMap: { enabled: false, type: THREE.PCFShadowMap }, xr: null,
    outputColorSpace: THREE.SRGBColorSpace, toneMapping: THREE.NoToneMapping, toneMappingExposure: 1,
    setPixelRatio() {}, getPixelRatio: () => 1, setSize() {}, dispose() {},
    getDrawingBufferSize: (t) => t.set(canvas.width, canvas.height),
    drawn: new Set(),
    render(scene, camera) {
      if (scene.matrixWorldAutoUpdate === true) scene.updateMatrixWorld();
      if (camera.parent === null && camera.matrixWorldAutoUpdate === true) camera.updateMatrixWorld();
      _proj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      frustum.setFromProjectionMatrix(_proj);
      const drawn = new Set();
      const project = (o) => {
        if (o.visible === false) return;
        if (o.layers.test(camera.layers) && (o.isMesh || o.isLine || o.isPoints)) {
          if (!o.frustumCulled || frustum.intersectsObject(o)) drawn.add(o);
        }
        for (const c of o.children) project(c);
      };
      project(scene);
      this.drawn = drawn;
    },
  };
}

const listeners = new Set();
const worker = {
  addEventListener(t, fn) { if (t === 'message') listeners.add(fn); },
  removeEventListener(t, fn) { listeners.delete(fn); },
  postMessage() {},
};
const breakBlock = (x, y, z) => { for (const fn of listeners) fn({ data: { type: 'block_broken', payload: { x, y, z, color: '#7a5230', blockType: 2 } } }); };

let useGameStore;
let root, store, act, advance, mesh, rapierWorld, t = 0;
const H = { rapier: null };
const frame = async (dt) => { t += dt; await act(async () => { advance(t, true, store.getState()); }); };
const step = async (n = 1) => { for (let i = 0; i < n; i++) await frame(1 / 60); };
const camera = () => store.getState().camera;
const look = (eye, at) => { camera().position.set(...eye); camera().lookAt(...at); camera().updateMatrixWorld(); };
const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _c = new THREE.Color();
/** Instance i as it would be drawn: in the camera's frustum with a nonzero scale. */
const instanceShown = (i) => {
  mesh.getMatrixAt(i, _m);
  _m.decompose(_p, _q, _s);
  return _s.x * _s.y * _s.z > 1e-9 && frustum.containsPoint(_p);
};
const cubeAt = (i) => { mesh.getMatrixAt(i, _m); return new THREE.Vector3().setFromMatrixPosition(_m); };
const drawnInstances = () => (mesh.visible ? [...Array(mesh.count).keys()].filter(instanceShown) : []);
const dynamicBodies = () => {
  const out = [];
  rapierWorld.forEachRigidBody((b) => { if (b.isDynamic()) out.push(b); });
  return out;
};
const objectsInScene = () => { let n = 0; store.getState().scene.traverse(() => { n++; }); return n; };

beforeAll(async () => {
  let createRoot, extend;
  ({ createRoot, advance, act, extend } = await import('@react-three/fiber'));
  const { Physics, RigidBody, CuboidCollider, useRapier } = await import('@react-three/rapier');
  const { BlockParticleSystem } = await import('../../src/world/BlockParticleSystem.jsx');
  ({ useGameStore } = await import('../../src/store/useGameStore.jsx'));
  extend(THREE);
  function RapierProbe() { H.rapier = useRapier(); return null; }
  const canvas = document.createElement('canvas');
  root = createRoot(canvas);
  await act(async () => {
    await root.configure({
      gl: () => cullingRenderer(canvas), frameloop: 'never', size: { width: 1600, height: 900, top: 0, left: 0 },
      camera: { fov: 75, near: 0.1, far: 500, position: [0, 30, 0] }, events: undefined,
    });
  });
  await act(async () => {
    store = root.render(
      <Suspense fallback={null}>
        <Physics gravity={[0, -30, 0]}>
          <RapierProbe />
          <RigidBody type="fixed" colliders={false}><CuboidCollider args={[200, 0.5, 200]} position={[0, 19.5, 0]} /></RigidBody>
          <BlockParticleSystem worker={worker} />
        </Physics>
      </Suspense>,
    );
  });
  for (let i = 0; i < 400 && !(mesh && listeners.size > 0 && H.rapier); i++) {
    await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
    store.getState().scene.traverse((o) => { if (o.isInstancedMesh) mesh = o; });
  }
  expect(mesh?.instanceMatrix.count, 'SETUP: the debris pool did not mount').toBe(200);
  expect(listeners.size, 'SETUP: the debris does not listen to the worker').toBe(1);
  rapierWorld = H.rapier.world;
  useGameStore.setState({ isSpawnChunkLoaded: true, worldDrawn: true });
});
afterAll(async () => { await act(async () => { root.unmount(); }); });

describe('while no block has broken', () => {
  it('there is no body and one scene object, which draws no instance and leaves the frame once its program is built', async () => {
    const gl = () => store.getState().gl;
    await step(1);
    expect(gl().drawn.has(mesh), 'the first frames must hold the mesh, or its program is built at the first burst').toBe(true);
    expect(drawnInstances(), 'a cube is drawn with no block broken').toEqual([]);
    await step(WARM_FRAMES + 1);
    // The scene, the floor's body and collider, and the debris' one mesh.
    expect({ bodies: dynamicBodies().length, drawn: gl().drawn.has(mesh), objects: objectsInScene() })
      .toEqual({ bodies: 0, drawn: false, objects: 4 });
  });
});

describe('a block broken in view', () => {
  it('its eight cubes are drawn while they live, and then their bodies are gone and nothing is drawn', async () => {
    // A mine 40 m from spawn, looking at the block.
    look([40.5, 21.6, -26.5], [40.5, 20.5, -29.5]);
    breakBlock(40, 20, -30);
    expect(dynamicBodies().length).toBe(8);
    const gl = () => store.getState().gl;
    let inView = 0, drawn = 0, moved = 0;
    let last = cubeAt(0);
    for (let f = 0; f < 60; f++) {
      await step(1);
      if (drawnInstances().length > 0) inView++;
      if (gl().drawn.has(mesh)) drawn++;
      const at = cubeAt(0);
      if (at.distanceTo(last) > 1e-4) moved++;
      last = at;
    }
    expect(inView, 'SETUP: no live debris lay in the camera\'s view, so this measured nothing').toBe(60);
    expect(drawn, 'live debris in view was culled').toBe(60);
    expect(moved, 'the drawn cube does not follow its body').toBeGreaterThan(20);
    mesh.getColorAt(3, _c);
    expect(_c.getHexString(), 'the cube is not the block\'s colour').toBe('7a5230');

    await step(65); // past its 2 s
    expect({ bodies: dynamicBodies().length, drawn: gl().drawn.has(mesh), instances: drawnInstances().length })
      .toEqual({ bodies: 0, drawn: false, instances: 0 });
  });

  it('on a display twice as fast as the physics step, a falling cube moves on every frame', async () => {
    breakBlock(40, 30, -30);
    for (let i = 0; i < 6; i++) await frame(1 / 120);
    const path = [];
    for (let i = 0; i < 12; i++) { await frame(1 / 120); path.push(cubeAt(0)); }
    const still = path.slice(1).filter((at, i) => at.distanceTo(path[i]) < 1e-5).length;
    expect(still, 'the cube stood still between two physics steps').toBe(0);
    await step(130);
    expect(dynamicBodies().length).toBe(0);
  });

  it('bursts past the cap take the oldest cubes, so the world never holds more than 200', async () => {
    for (let i = 0; i < 30; i++) breakBlock(i, 40, 0);
    expect(dynamicBodies().length).toBe(200);
    await step(1);
    expect(mesh.count).toBe(200);
    // The first blocks' cubes were taken by the last ones.
    expect(dynamicBodies().filter((b) => b.translation().x < 5).length, 'an old cube outlived a newer one').toBe(0);
    await step(130);
    expect({ bodies: dynamicBodies().length, visible: mesh.visible }).toEqual({ bodies: 0, visible: false });
  });
});
