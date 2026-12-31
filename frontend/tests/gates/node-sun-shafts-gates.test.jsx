// @vitest-environment jsdom
import { describe, it, expect, beforeAll, vi } from 'vitest';
import React from 'react';
import * as W from 'three/webgpu';

vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
// The component's pipeline records what it is given and asked to do: drawing needs a GPU.
const pipelines = [];
vi.mock('three/webgpu', async (importOriginal) => {
  const actual = await importOriginal();
  class RecordingPipeline {
    constructor(renderer, outputNode) {
      Object.assign(this, { renderer, outputNode, renders: 0, disposed: false });
      pipelines.push(this);
    }
    render() { this.renders += 1; }
    dispose() { this.disposed = true; }
  }
  return { ...actual, RenderPipeline: RecordingPipeline };
});
// How three is put back after a draw that throws has a test of its own (src/render/afterThrow.test.ts): this file's renderer has nothing to put back.
vi.mock('../../src/render/afterThrow.ts', () => ({ drawWhole: (pipeline) => pipeline.render() }));
const { buildNodeMesh, boundTextures } = await import('./_nodeBuild.js');
const {
  buildNodePostChain, SunPassNode, sunScreenUv, driveSunShafts, NodePostFX,
} = await import('../../src/render/nodePostFx.jsx');
const { SUN_SHAFTS, SHAFTS_HIGH } = await import('../../src/render/sunShafts.js');
const { skyFrameRef } = await import('../../src/render/mood.js');
const { TIERS } = await import('../../src/render/quality.js');
const THREE = await import('three');
const { useGameStore } = await import('../../src/store/useGameStore');
const { mountR3F } = await import('./_r3f.jsx');
const { act } = await import('@react-three/fiber');

/**
 * THE SUN'S SHAFTS (render/nodePostFx.tsx): the sun drawn alone where nothing nearer stands, blurred, stepped toward the sun with SUN_SHAFTS' density, decay, weight,
 * exposure and clamp, and screened onto the frame before the grade. No GPU here: each program is built by three's own two builders and read.
 */

const viewmodel = () => ({ hands: new W.Group(), scene: new W.Scene(), camera: new W.PerspectiveCamera() });
const sunMesh = () => new W.Mesh(new W.SphereGeometry(13, 8, 8), new W.MeshBasicMaterial());
const sun = sunMesh();
const chain = buildNodePostChain(new W.Scene(), new W.PerspectiveCamera(), viewmodel(), sun);
const { shafts } = chain;
const built = {};
beforeAll(async () => {
  const programs = { composed: chain.composed, light: shafts.light.node, rays: shafts.rays.node };
  for (const [key, node] of Object.entries(programs)) {
    const m = new W.NodeMaterial();
    m.fragmentNode = node;
    built[key] = await buildNodeMesh(new W.Mesh(new W.PlaneGeometry(2, 2), m), new W.Scene());
  }
});

const U = (name) => `(?:object\\.)?${name}`;
const V3 = (s) => `vec3(?:<f32>)?\\(\\s*${s}\\s*\\)`;
const V4 = (s) => `vec4(?:<f32>)?\\(\\s*${s}\\s*\\)`;
const num = (v) => String(v).replace('.', '\\.');
const nodesOf = (root, test) => {
  const out = [];
  root.traverse((n) => { if (test(n)) out.push(n); });
  return out;
};

describe('the programs', () => {
  it(`the frame reads the shafts, and builds clean`, () => {
    const b = built.composed;
    expect(b.logged, b.logged.map((l) => l.join(': ')).join('\n')).toEqual([]);
    expect(boundTextures(b, 'fragment')).toContain(shafts.rays.value);
  });

  it(`the light is the sun pass where its depth is no further than the world's`, () => {
    const b = built.light;
    expect(b.logged, b.logged.map((l) => l.join(': ')).join('\n')).toEqual([]);
    const t = boundTextures(b, 'fragment');
    expect(t).toHaveLength(3);
    expect(t).toEqual(expect.arrayContaining([shafts.sunPass.renderTarget.texture, shafts.sunPass.renderTarget.depthTexture, chain.world.renderTarget.depthTexture]));
    // step(sun depth, world depth): 1 where the world stands at or past the sun; read in binding order.
    const [sunDepth, worldDepth] = [shafts.sunPass.renderTarget.depthTexture, chain.world.renderTarget.depthTexture]
      .map((tex) => b.builder.getBindings().flatMap((g) => g.bindings).find((x) => x.texture === tex).name);
    const read = (name) => `${name}[^;]*;`;
    const varOf = (name) => b.fragment.match(new RegExp(`(\\w+) = (?:texture|textureLoad)\\(\\s*${read(name)}`))[1];
    expect(b.fragment).toMatch(new RegExp(`\\w+\\.xyz \\* ${V3(`step\\(\\s*${varOf(sunDepth)}(?:\\.x)?,\\s*${varOf(worldDepth)}(?:\\.x)?\\s*\\)`)}`));
  });

  it('the blur takes the light, and the sun, the light and the shafts are drawn at half the frame\'s size', () => {
    expect(shafts.blur.textureNode).toBe(shafts.light);
    expect([shafts.sunPass.getResolutionScale(), shafts.light.getResolutionScale(), shafts.rays.getResolutionScale()]).toEqual([0.5, 0.5, 0.5]);
  });

  it('with no sun the chain has no shafts and the world is graded as it was', () => {
    const plain = buildNodePostChain(new W.Scene(), new W.PerspectiveCamera(), viewmodel());
    expect(plain.shafts).toBeNull();
    expect(nodesOf(plain.composed, (n) => n instanceof SunPassNode)).toEqual([]);
  });
});

/** A renderer that records each draw, the clear colour it drew with, and the target. */
function recordingRenderer() {
  let target = null;
  const clear = new W.Color(0.3, 0.4, 0.5);
  let alpha = 1;
  const r = {
    draws: [], autoClear: true, autoClearColor: true, autoClearDepth: true, autoClearStencil: true,
    transparent: true, opaque: true, lighting: null, contextNode: null, mrt: null,
    getOutputRenderTarget: () => null,
    getDrawingBufferSize: (v) => v.set(640, 360),
    getRenderTarget: () => target,
    setRenderTarget: (t) => { target = t; },
    getMRT: () => r.mrt,
    setMRT: (m) => { r.mrt = m; },
    getClearColor: (c) => c.copy(clear),
    getClearAlpha: () => alpha,
    setClearColor: (c, a = 1) => { clear.set(c); alpha = a; },
    render: (scene, camera) => r.draws.push({ scene, camera, target, clear: [clear.getHex(), alpha], children: [...scene.children] }),
  };
  return r;
}

describe('the sun pass', () => {
  it('draws a stand-in for the sun, where the sun stands, on black, and leaves the sun in its own scene', () => {
    const world = new W.Scene();
    const group = new W.Group();
    group.position.set(5, 0, 0);
    world.add(group);
    const s = sunMesh();
    s.position.set(0, 100, -300);
    group.add(s);
    const camera = new W.PerspectiveCamera();
    const gate = { value: 1 };
    const pass = new SunPassNode(s, camera, gate);
    const r = recordingRenderer();
    pass.updateBefore({ renderer: r });
    const [d] = r.draws;
    expect([r.draws.length, d.scene, d.camera, d.target]).toEqual([1, pass.scene, camera, pass.renderTarget]);
    expect(d.clear, 'the light is drawn onto black').toEqual([0x000000, 0]);
    const [stand] = d.children;
    expect([stand.geometry, stand.material]).toEqual([s.geometry, s.material]);
    expect(stand.matrix.elements.slice(12, 15)).toEqual([5, 100, -300]);
    expect(s.parent, 'the sun never leaves the world').toBe(group);
    expect([r.getClearColor(new W.Color()).getHex(), r.getClearAlpha()]).toEqual([new W.Color(0.3, 0.4, 0.5).getHex(), 1]);
    s.visible = false;
    pass.updateBefore({ renderer: r });
    expect(r.draws[1].children[0].visible, 'a hidden sun casts nothing').toBe(false);
  });

  it('draws nothing, and nor does any stage after it, while the gate is shut', () => {
    const gate = shafts.uniforms.on;
    gate.value = 0;
    const r = recordingRenderer();
    shafts.sunPass.updateBefore({ renderer: r });
    expect(r.draws).toEqual([]);
    const runs = [];
    for (const [name, Base] of [['light', W.RTTNode], ['blur', Object.getPrototypeOf(shafts.blur.constructor)]]) {
      const spy = vi.spyOn(Base.prototype, 'updateBefore').mockImplementation(function () { runs.push(this); });
      try {
        shafts[name].updateBefore({ renderer: r });
        if (name === 'light') shafts.rays.updateBefore({ renderer: r });
        expect(runs).toEqual([]);
        gate.value = 1;
        shafts[name].updateBefore({ renderer: r });
        if (name === 'light') shafts.rays.updateBefore({ renderer: r });
        expect(runs).toEqual(name === 'light' ? [shafts.light, shafts.rays] : [shafts.blur]);
      } finally {
        spy.mockRestore();
        gate.value = 0;
        runs.length = 0;
      }
    }
  });
});

describe('the drivers', () => {
  const camera = new W.PerspectiveCamera(90, 1, 0.1, 500);
  camera.updateMatrixWorld();

  it('the sun\'s screen place is in the chain\'s uvs, y down, clamped to [-1, 2]', () => {
    const s = sunMesh();
    const at = (x, y, z) => { s.position.set(x, y, z); return sunScreenUv(s, camera, new W.Vector2()).toArray(); };
    expect(at(0, 0, -100)).toEqual([0.5, 0.5]);
    const [x, y] = at(50, 50, -100); // up and to the right, half way to the edge of a 90 degree view
    expect([x, y].map((v) => +v.toFixed(6))).toEqual([0.75, 0.25]);
    expect(at(1000, -1000, -10)).toEqual([2, 2]);
  });

  it('casts them when the tier does and the sun is up, at the tier\'s samples, from this frame\'s camera', () => {
    const s = sunMesh();
    s.position.set(50, 50, -100);
    const c = buildNodePostChain(new W.Scene(), new W.PerspectiveCamera(), viewmodel(), s);
    const u = c.shafts.uniforms;
    driveSunShafts(c.shafts, TIERS.med, camera);
    expect([u.on.value, u.samples.value, c.shafts.sunPass.camera]).toEqual([1, TIERS.med.godRaySamples, camera]);
    expect(u.sunUv.value.toArray().map((v) => +v.toFixed(6))).toEqual([0.75, 0.25]);
    driveSunShafts(c.shafts, TIERS.high, camera, 0);
    expect(u.on.value, 'no shafts below the horizon').toBe(0);
    driveSunShafts(c.shafts, TIERS.low, camera);
    expect(u.on.value, 'the low tier casts none').toBe(0);
    driveSunShafts(c.shafts, TIERS.med, camera, 0.35);
    expect(u.on.value, 'the shafts blend at the strength the sun height gives').toBe(0.35);
  });

  it('draws nothing for them while the sun is out of the picture, and is at it before the first of its face comes in', () => {
    const s = sunMesh(), eye = new W.PerspectiveCamera(75, 1.6, 0.1, 3000), { shafts: its } = buildNodePostChain(new W.Scene(), eye, viewmodel(), s), at = new W.Vector3();
    s.geometry.computeBoundingSphere();
    let unseen = 0, edges = 0, was = null;
    for (const y of [0.05, 0.3, 0.53]) for (let turn = 0; turn <= 360; turn += 0.25) {
      eye.rotation.y = turn * Math.PI / 180; // turned, and nobody has worked out its matrices
      s.position.set(0, y, -Math.sqrt(1 - y * y)).multiplyScalar(382); // the ball is as large as the game's from there
      driveSunShafts(its, TIERS.high, eye);
      const on = its.uniforms.on.value > 0, w = its.sunPass.sun.geometry.getAttribute('position');
      let seen = false;
      for (let i = 0; i < w.count && !seen; i++) { at.fromBufferAttribute(w, i).add(s.position).project(eye); seen = at.z > -1 && at.z < 1 && Math.abs(at.x) < 1 && Math.abs(at.y) < 1; }
      if (seen) expect(on, `sun at ${y}, turned ${turn}`).toBe(true);
      if (seen && was === false) edges++;
      was = seen;
      if (!on) unseen++;
    }
    expect(edges, 'SETUP: it never came in').toBeGreaterThanOrEqual(3);
    expect(unseen / (3 * 1441), 'of all the ways to look').toBeGreaterThan(0.6);
  });
});

describe('the component', () => {
  it('builds the chain with the shafts once a tier asks for them, frees the one before, and drives them from the store', async () => {
    pipelines.length = 0;
    let setProps = null;
    function Host() {
      const [p, set] = React.useState({ sunMesh: null, withGodRays: false });
      setProps = set;
      return <NodePostFX {...p} />;
    }
    const before = useGameStore.getState();
    const sunY = skyFrameRef.current.sunDir[1];
    const h = await mountR3F(<Host />);
    // The shafts' last stage, the one the frame reads: the sun pass and the blur sit inside its program, out of reach of
    // a walk of the output's nodes.
    const shaftsIn = (p) => nodesOf(p.outputNode, (n) => n.isRTTNode && 'gate' in n);
    try {
      expect(pipelines).toHaveLength(1);
      expect(shaftsIn(pipelines[0])).toEqual([]);
      const s = sunMesh();
      await act(async () => setProps({ sunMesh: s, withGodRays: false }));
      expect(pipelines, 'a sun with no tier asking builds nothing new').toHaveLength(1);
      await act(async () => setProps({ sunMesh: s, withGodRays: true }));
      expect(pipelines).toHaveLength(2);
      expect(pipelines[0].disposed).toBe(true);
      const [rays] = shaftsIn(pipelines[1]);
      expect(rays).toBeDefined();
      useGameStore.setState({ qualityTier: 'med' });
      await act(async () => useGameStore.setState({ worldDrawn: false, atTitle: true }));
      skyFrameRef.current.sunDir[1] = 0.07;
      await h.step();
      expect(pipelines[1].renders).toBe(1);
      expect(rays.gate.value, 'golden hour casts full shafts').toBe(1);
      skyFrameRef.current.sunDir[1] = 0.54;
      await h.step();
      expect(rays.gate.value, "noon blends them at the sun height's strength").toBeCloseTo(SHAFTS_HIGH, 6);
    } finally {
      useGameStore.setState({ qualityTier: before.qualityTier, worldDrawn: before.worldDrawn, atTitle: before.atTitle });
      skyFrameRef.current.sunDir[1] = sunY;
      await h.unmount();
    }
    expect(pipelines[1].disposed).toBe(true);
  });

  it('asks for the shafts\' programs after the first frame of play, wherever the sun is, and lays them on little by little', async () => {
    const before = useGameStore.getState(), sunY = skyFrameRef.current.sunDir[1], s = sunMesh();
    let show = null;
    function Host() { const [on, set] = React.useState(false); show = set; return on ? <NodePostFX sunMesh={s} withGodRays /> : null; }
    const h = await mountR3F(<Host />);
    // A card that builds off the page, with nothing in line.
    Object.assign(h.three().gl, { _renderObjectDirect() {}, _bindings: { has: () => false, deleteForRender() {} }, _geometries: { deleteNodeAttributes() {} }, _nodes: { nodeFrame: { update() {} } } });
    pipelines.length = 0;
    try {
      useGameStore.setState({ qualityTier: 'med', worldDrawn: true, atTitle: false });
      skyFrameRef.current.sunDir[1] = 0.07;
      await act(async () => show(true));
      const [rays] = nodesOf(pipelines[0].outputNode, (n) => n.isRTTNode && 'gate' in n), laidOn = async (n) => { const out = []; for (let i = 0; i < n; i++) { await h.step(); out.push(rays.gate.value); } return out; };
      useGameStore.setState({ worldDrawn: false });
      expect(await laidOn(2), 'the first picture does not wait for them').toEqual([0, 0]);
      useGameStore.setState({ worldDrawn: true });
      s.position.copy(h.three().camera.position).z += 500; // behind the player
      const behind = await laidOn(3);
      expect(behind[0], 'the first frame of play').toBe(0);
      expect(behind[1], 'their passes run').toBeGreaterThan(0);
      expect(behind[1], 'and nobody sees them').toBeLessThan(0.01);
      s.position.copy(h.three().camera.position).z -= 500;
      const seen = await laidOn(120);
      expect(seen.at(-1)).toBe(1);
      expect(Math.max(...seen.map((v, i) => v - (seen[i - 1] ?? 0))), 'the most a frame adds').toBeLessThan(0.2);
      s.position.copy(h.three().camera.position).z += 500;
      expect((await laidOn(1))[0], 'out of the picture, once they are there').toBe(0);
    } finally {
      useGameStore.setState({ qualityTier: before.qualityTier, worldDrawn: before.worldDrawn, atTitle: before.atTitle });
      skyFrameRef.current.sunDir[1] = sunY;
      await h.unmount();
    }
  });
});
