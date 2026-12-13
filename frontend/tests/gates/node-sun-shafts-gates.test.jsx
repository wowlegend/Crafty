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
const { buildNodeMesh, boundTextures } = await import('./_nodeBuild.js');
const {
  buildNodePostChain, SunPassNode, sunScreenUv, driveSunShafts, NodePostFX,
} = await import('../../src/render/nodePostFx.jsx');
const { SUN_SHAFTS, SHAFTS_HIGH } = await import('../../src/render/sunShafts.js');
const { skyFrameRef } = await import('../../src/render/mood.js');
const { TIERS } = await import('../../src/render/quality.js');
const { GatedGodRaysEffect } = await import('../../src/render/postFx.jsx');
const THREE = await import('three');
const { useGameStore } = await import('../../src/store/useGameStore');
const { mountR3F } = await import('./_r3f.jsx');
const { act } = await import('@react-three/fiber');

/**
 * THE SUN'S SHAFTS UNDER THE WEBGPU RENDERER (docs/superpowers/plans/2026-12-01-webgpu-renderer-plan.md, step 3).
 * GameScene's GodRays is pmndrs postprocessing's GodRaysEffect, WebGL only. render/nodePostFx.jsx casts the same shafts
 * on three's node pipeline: the sun drawn alone where nothing nearer stands, blurred, stepped toward the sun with
 * SUN_SHAFTS' density, decay, weight, exposure and clamp (GodRaysMaterial), and screened onto the frame before the grade.
 * No GPU here: each program is built by three's GLSL (WebGL 2 backend) and WGSL (WebGPU) node builders and read.
 */

const viewmodel = () => ({ hands: new W.Group(), scene: new W.Scene(), camera: new W.PerspectiveCamera() });
const sunMesh = () => new W.Mesh(new W.SphereGeometry(13, 8, 8), new W.MeshBasicMaterial());
const sun = sunMesh();
const chain = buildNodePostChain(new W.Scene(), new W.PerspectiveCamera(), viewmodel(), sun);
const { shafts } = chain;
const built = {};
beforeAll(async () => {
  const programs = { composed: chain.composed, light: shafts.light.node, rays: shafts.rays.node };
  for (const [lang, Builder] of [['glsl', W.GLSLNodeBuilder], ['wgsl', W.WGSLNodeBuilder]]) {
    for (const [key, node] of Object.entries(programs)) {
      const m = new W.NodeMaterial();
      m.fragmentNode = node;
      built[`${lang}-${key}`] = await buildNodeMesh(Builder, new W.Mesh(new W.PlaneGeometry(2, 2), m), new W.Scene());
    }
  }
});

const U = (name) => `(?:object\\.)?${name}`;
const V3 = (s) => `vec3(?:<f32>)?\\(\\s*${s}\\s*\\)`;
const V4 = (s) => `vec4(?:<f32>)?\\(\\s*${s}\\s*\\)`;
const ALL3 = (s) => `vec3(?:<f32>)?\\(\\s*${s},\\s*${s},\\s*${s}\\s*\\)`;
const num = (v) => String(v).replace('.', '\\.');
const nodesOf = (root, test) => {
  const out = [];
  root.traverse((n) => { if (test(n)) out.push(n); });
  return out;
};

describe('the programs', () => {
  for (const lang of ['glsl', 'wgsl']) {
    it(`${lang}: the frame is the world screened by the shafts, at the gate's opacity, before the grade`, () => {
      const b = built[`${lang}-composed`];
      expect(b.logged, b.logged.map((l) => l.join(': ')).join('\n')).toEqual([]);
      expect(boundTextures(b, 'fragment')).toContain(shafts.rays.value);
      // postprocessing's SCREEN: mix(dst, dst + src - min(dst * src, 1), opacity), dst the world, src the shafts.
      const screened = new RegExp(`(\\w+) = mix\\(\\s*(\\w+)\\.xyz,\\s*\\(\\s*\\(\\s*\\2\\.xyz \\+ (\\w+)\\.xyz\\s*\\) - min\\(\\s*\\(\\s*\\2\\.xyz \\* \\3\\.xyz\\s*\\),\\s*${ALL3('1\\.0')}\\s*\\)\\s*\\),\\s*${U('shaftsOn')}\\s*\\);`);
      const m = b.fragment.match(screened);
      expect(m, 'no screen blend of the shafts onto the world').not.toBeNull();
      // The grade (HueSaturation's mean) reads the screened colour, not the bare world.
      expect(b.fragment).toMatch(new RegExp(`\\(\\s*\\(\\s*${m[1]}\\.x \\+ ${m[1]}\\.y\\s*\\) \\+ ${m[1]}\\.z\\s*\\) / 3\\.0`));
    });

    it(`${lang}: the light is the sun pass where its depth is no further than the world's`, () => {
      const b = built[`${lang}-light`];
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

    it(`${lang}: the shafts step toward the sun ${'`samples`'} times with GodRaysMaterial's terms`, () => {
      const b = built[`${lang}-rays`];
      expect(b.logged, b.logged.map((l) => l.join(': ')).join('\n')).toEqual([]);
      expect(boundTextures(b, 'fragment')).toEqual([shafts.blur.getTextureNode().value]);
      const f = b.fragment;
      expect(f).toMatch(new RegExp(`\\(\\s*${U('sunUv')} - (\\w+)\\s*\\) \\* vec2(?:<f32>)?\\(\\s*\\(\\s*${num(SUN_SHAFTS.density)} / (?:float|f32)\\(\\s*${U('shaftSamples')}\\s*\\)\\s*\\)\\s*\\)`));
      expect(f).toMatch(new RegExp(`for \\(\\s*(?:int|var) i(?: : i32)? = 0; i < ${U('shaftSamples')}; i \\+\\+\\s*\\)`));
      expect(f).toMatch(new RegExp(`(\\w+) = \\(\\s*\\1 \\+ \\(\\s*\\w+ \\* ${V4(`\\(\\s*(\\w+) \\* ${num(SUN_SHAFTS.weight)}\\s*\\)`)}\\s*\\)\\s*\\);\\s*\\2 = \\(\\s*\\2 \\* ${num(SUN_SHAFTS.decay)}\\s*\\);`));
      expect(f).toMatch(new RegExp(`clamp\\(\\s*\\(\\s*\\w+ \\* ${V4(num(SUN_SHAFTS.exposure))}\\s*\\),\\s*${V4('0\\.0')},\\s*${V4('1\\.0')}\\s*\\)`));
    });
  }

  it('the blur takes the light, and the sun, the light and the shafts are drawn at half the frame\'s size', () => {
    expect(shafts.blur.textureNode).toBe(shafts.light);
    expect([shafts.sunPass.getResolutionScale(), shafts.light.getResolutionScale(), shafts.rays.getResolutionScale()]).toEqual([0.5, 0.5, 0.5]);
  });

  it('GameScene\'s GodRays and these read one set of terms', () => {
    expect(SUN_SHAFTS).toEqual({ density: 0.97, decay: 0.95, weight: 1.1, exposure: 0.88, clampMax: 1 });
  });

  it('with no sun the chain has no shafts and the world is graded as it was', () => {
    const plain = buildNodePostChain(new W.Scene(), new W.PerspectiveCamera(), viewmodel());
    expect(plain.shafts).toBeNull();
    expect(nodesOf(plain.composed, (n) => n instanceof SunPassNode)).toEqual([]);
  });
});

/**
 * HOW FAR THE BLUR SPREADS THE SUN, against GameScene's GodRays. Neither chain can be drawn here, so each is run on one
 * axis of a frame W texels wide: both blurs are separable (a Kawase round's four diagonal taps are the product of two
 * two-tap rows), and a texture read is bilinear and clamped, as both renderers sample. Each target is a row of cells
 * `cell` frame texels wide; a pass fills each cell with the weighted sum of reads of the target before it at the cell's
 * centre plus each tap's offset. The sun is a disc of radius r frame texels, point-sampled at each chain's own light
 * size. The spread a blur adds is the variance of its output less that of its light. Every size, offset and weight is
 * read off the objects the game builds: GodRays' from postprocessing's effect after setSize, the node blur's from its
 * built program and its texel size.
 */
const FRAME_W = 1280;
const read = (cells, cell, x) => {
  const f = x / cell - 0.5;
  const i = Math.floor(f);
  const t = f - i;
  const at = (k) => cells[Math.min(Math.max(k, 0), cells.length - 1)];
  return at(i) * (1 - t) + at(i + 1) * t;
};
const pass = (src, { cell, taps }) => {
  const out = new Float64Array(Math.round(FRAME_W / cell));
  for (let j = 0; j < out.length; j += 1) {
    const c = (j + 0.5) * cell;
    out[j] = taps.reduce((sum, [offset, w]) => sum + w * read(src.cells, src.cell, c + offset), 0);
  }
  return { cells: out, cell };
};
const variance = ({ cells, cell }) => {
  let m0 = 0; let m1 = 0; let m2 = 0;
  cells.forEach((v, i) => { const x = (i + 0.5) * cell; m0 += v; m1 += v * x; m2 += v * x * x; });
  return m2 / m0 - (m1 / m0) ** 2;
};
const sunDisc = (cell, centre, r) => {
  const cells = new Float64Array(Math.round(FRAME_W / cell));
  cells.forEach((_, i) => { cells[i] = Math.abs((i + 0.5) * cell - centre) <= r ? 1 : 0; });
  return { cells, cell };
};
/** The variance a chain of passes adds to a sun disc, averaged over where the disc falls between cells. */
const spreadAdded = (lightCell, passes, r) => {
  let sum = 0;
  const N = 16;
  for (let k = 0; k < N; k += 1) {
    const light = sunDisc(lightCell, FRAME_W / 2 + (k / N) * 4, r);
    sum += variance(passes.reduce(pass, light)) - variance(light);
  }
  return sum / N;
};

/** GameScene's GodRays, as it mounts it (`<GodRays sun={sunMesh} {...SUN_SHAFTS} blur />`), as passes. */
function godRaysBlur() {
  const fx = new GatedGodRaysEffect(new THREE.PerspectiveCamera(), new THREE.Mesh(new THREE.SphereGeometry(13), new THREE.MeshBasicMaterial()), { ...SUN_SHAFTS, blur: true });
  try {
    fx.setSize(FRAME_W, 720);
    const { blurPass } = fx;
    const m = blurPass.blurMaterial;
    const texel = m.uniforms.texelSize.value;
    const scale = m.uniforms.scale.value;
    const cell = FRAME_W / blurPass.resolution.width;
    // convolution.kawase.vert: dUv = (texelSize.xy * kernel + texelSize.zw) * scale, in uv; times W, in frame texels.
    const passes = [...m.kernelSequence].map((k) => {
      const d = (texel.x * k + texel.z) * scale * FRAME_W;
      return { cell, taps: [[-d, 0.5], [d, 0.5]] };
    });
    return { lightCell: FRAME_W / fx.renderTargetLight.width, passes, on: blurPass.enabled };
  } finally {
    fx.dispose();
  }
}

/** The node chain's blur, as passes: its taps and weights read from its built horizontal program. */
async function nodeBlur(Builder) {
  const { light, blur, sunPass } = shafts;
  const m = new W.NodeMaterial();
  m.fragmentNode = shafts.rays.node;
  await buildNodeMesh(Builder, new W.Mesh(new W.PlaneGeometry(2, 2), m), new W.Scene()); // sets the blur's materials up
  const b = await buildNodeMesh(Builder, new W.Mesh(new W.PlaneGeometry(2, 2), blur._hMaterial), new W.Scene());
  expect(b.logged).toEqual([]);
  const f = b.fragment;
  const w = '([0-9.e-]+)';
  const centre = f.match(new RegExp(`= \\(\\s*\\w+ \\* vec4(?:<f32>)?\\(\\s*${w}\\s*\\)\\s*\\);`));
  const pairs = [...f.matchAll(new RegExp(`\\* vec2(?:<f32>)?\\(\\s*${w}\\s*\\)\\s*\\)\\s*\\);[\\s\\S]*?\\* vec4(?:<f32>)?\\(\\s*${w}\\s*\\)`, 'g'))];
  expect(centre, 'no centre tap in the blur').not.toBeNull();
  expect(pairs.length, 'no side taps in the blur').toBeGreaterThan(0);
  // GaussianBlurNode sizes itself to its input when it runs (updateBefore: setSize(map.image.width, ...)); its offsets
  // are counted in texels of its own target, the uniform the program multiplies each tap's index by.
  light.setSize(FRAME_W, 720);
  blur.setSize(light.renderTarget.width, light.renderTarget.height);
  const step = blur._invSize.value.x * FRAME_W;
  const taps = [[0, +centre[1]], ...pairs.flatMap(([, i, wt]) => [[+i * step, +wt], [-i * step, +wt]])];
  expect(taps.reduce((s, [, x]) => s + x, 0)).toBeCloseTo(1, 6);
  return { lightCell: 1 / sunPass.getResolutionScale(), passes: [{ cell: step, taps }] };
}

describe('the blur', () => {
  for (const [lang, Builder] of [['glsl', W.GLSLNodeBuilder], ['wgsl', W.WGSLNodeBuilder]]) {
    it(`${lang}: spreads the sun as far as GameScene's GodRays does, within 5%`, async () => {
      const gl = godRaysBlur();
      expect(gl.on, 'GodRays blurs its light').toBe(true);
      const node = await nodeBlur(Builder);
      for (const r of [3, 8, 20]) {
        const want = spreadAdded(gl.lightCell, gl.passes, r);
        const got = spreadAdded(node.lightCell, node.passes, r);
        const ratio = Math.sqrt(got / want);
        expect(ratio, `sun radius ${r}: GodRays adds a spread of ${Math.sqrt(want).toFixed(2)} frame texels, the node blur ${Math.sqrt(Math.max(got, 0)).toFixed(2)}`)
          .toBeGreaterThan(0.95);
        expect(ratio, `sun radius ${r}: GodRays adds a spread of ${Math.sqrt(want).toFixed(2)} frame texels, the node blur ${Math.sqrt(got).toFixed(2)}`)
          .toBeLessThan(1.05);
      }
    });
  }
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

  it('the sun\'s screen place is in the chain\'s uvs, y down, clamped to [-1, 2] as GodRaysEffect clamps it', () => {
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
    driveSunShafts(c.shafts, TIERS.med, true, camera);
    expect([u.on.value, u.samples.value, c.shafts.sunPass.camera]).toEqual([1, TIERS.med.godRaySamples, camera]);
    expect(u.sunUv.value.toArray().map((v) => +v.toFixed(6))).toEqual([0.75, 0.25]);
    driveSunShafts(c.shafts, TIERS.high, false, camera);
    expect(u.on.value, 'no shafts below the horizon').toBe(0);
    driveSunShafts(c.shafts, TIERS.low, true, camera);
    expect(u.on.value, 'the low tier casts none').toBe(0);    driveSunShafts(c.shafts, TIERS.med, true, camera, 0.35);
    expect(u.on.value, 'the shafts blend at the strength the sun height gives, as the WebGL chain does').toBe(0.35);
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
      useGameStore.setState({ qualityTier: 'med', sunAboveHorizon: true });
      skyFrameRef.current.sunDir[1] = 0.07;
      await h.step();
      expect(pipelines[1].renders).toBe(1);
      expect(rays.gate.value, 'golden hour casts full shafts').toBe(1);
      skyFrameRef.current.sunDir[1] = 0.54;
      await h.step();
      expect(rays.gate.value, "noon blends them at the sun height's strength").toBeCloseTo(SHAFTS_HIGH, 6);
      useGameStore.setState({ sunAboveHorizon: false });
      await h.step();
      expect(rays.gate.value).toBe(0);
    } finally {
      useGameStore.setState({ qualityTier: before.qualityTier, sunAboveHorizon: before.sunAboveHorizon });
      skyFrameRef.current.sunDir[1] = sunY;
      await h.unmount();
    }
    expect(pipelines[1].disposed).toBe(true);
  });
});
