// @vitest-environment jsdom
import { describe, it, expect, beforeAll, vi } from 'vitest';
import React from 'react';
import * as W from 'three/webgpu';
import { mrt, output as colourOutput, velocity, uniform, vec3, vec4 } from 'three/tsl';
import { HueSaturationEffect, BrightnessContrastEffect } from 'postprocessing';

vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
// The component's pipeline records what it is given and asked to do: drawing needs a GPU.
const pipelines = [];
vi.mock('three/webgpu', async (importOriginal) => {
  const actual = await importOriginal();
  class RecordingPipeline {
    constructor(renderer, outputNode) {
      Object.assign(this, { renderer, outputNode, outputColorTransform: true, renders: [], disposed: false });
      pipelines.push(this);
    }
    render() { this.renders.push(this.outputNode); }
    dispose() { this.disposed = true; }
  }
  return { ...actual, RenderPipeline: RecordingPipeline };
});
const { buildNodeMesh, boundTextures } = await import('./_nodeBuild.js');
const {
  buildNodePostChain, disposeChain, brightnessContrastNode, driveNodePost, WorldAndHandsPassNode, AmbientPassNode, AMBIENT_SCALE, driveAmbient, NodePostFX, readNodePostFx, readNodeComposerSize, nodePostBuilds,
  DepthWriterNode, BLOOM_RADIUS, applyRenderScale,
} = await import('../../src/render/nodePostFx.jsx');
const { callTestHook } = await import('../../src/devtest/testBridge.js');
const { BLOOM_BASE, stepBloomIntensity, bloomIntensityNow } = await import('../../src/render/bloomIntensity.js');
const { enterCaptureMode, exitCaptureMode } = await import('../../src/devtest/captureMode.js');
const { useGameStore } = await import('../../src/store/useGameStore');
const { BLOOM_THRESHOLD } = await import('../../src/render/hdrGain.js');
const { TIERS } = await import('../../src/render/quality.js');
const { mountR3F } = await import('./_r3f.jsx');
const { ChainDrawsAlone, NodePostFxSlot, setNodePostFx, nodePostFx } = await import('../../src/render/postFxSlot.jsx');
const { skyFrameRef, MOOD_GRADE } = await import('../../src/render/mood');
const { MoodGradeDriver } = await import('../../src/render/MoodGradeDriver.jsx');
const { EffectComposerContext } = await import('@react-three/postprocessing');

/**
 * THE POST CHAIN UNDER THE WEBGPU RENDERER (docs/superpowers/plans/2026-12-01-webgpu-renderer-plan.md, step 3).
 * GameScene's PostFX is pmndrs postprocessing, WebGL only: under the flag the frame had no grade, no bloom, no SMAA, no
 * vignette, and no hands, which ViewmodelPass draws inside that composer. render/nodePostFx.jsx is the chain on three's
 * node RenderPipeline. No GPU here: the chain's two programs (the composed frame before SMAA, and the output after it)
 * are built by three's GLSL (WebGL 2 backend) and WGSL (WebGPU) node builders and read, and the world pass draws into
 * a renderer that records what it was asked to draw.
 */

const viewmodel = () => ({ hands: new W.Group(), scene: new W.Scene(), camera: new W.PerspectiveCamera() });
const chain = buildNodePostChain(new W.Scene(), new W.PerspectiveCamera(), viewmodel());
const built = {};
beforeAll(async () => {
  for (const [lang, Builder] of [['glsl', W.GLSLNodeBuilder], ['wgsl', W.WGSLNodeBuilder]]) {
    for (const key of ['composed', 'output']) {
      const m = new W.NodeMaterial();
      m.fragmentNode = chain[key];
      built[`${lang}-${key}`] = await buildNodeMesh(Builder, new W.Mesh(new W.PlaneGeometry(2, 2), m), new W.Scene());
    }
  }
});

// A uniform as the program names it: bare in GLSL's blocks, `object.` in WGSL's.
const U = (name) => `(?:object\\.)?${name}`;
const V3 = (s) => `vec3(?:<f32>)?\\(\\s*${s}\\s*\\)`;
const ALL = (s) => `vec3(?:<f32>)?\\(\\s*${s},\\s*${s},\\s*${s}\\s*\\)`;

// `if (u > 0) { k = (above); } else { k = (below); }`, as both builders write a select on a uniform.
const branches = (u, above, below) => new RegExp(
  `if \\(\\s*\\(\\s*${u} > 0\\.0\\s*\\)\\s*\\)\\s*\\{\\s*\\w+ = \\(\\s*${above}\\s*\\);\\s*\\}\\s*else\\s*\\{\\s*\\w+ = \\(\\s*${below}\\s*\\);\\s*\\}`,
);

const nodesOf = (root, test) => {
  const out = [];
  root.traverse((n) => { if (test(n)) out.push(n); });
  return out;
};

describe('the composed frame (before SMAA)', () => {
  for (const lang of ['glsl', 'wgsl']) {
    it(`${lang}: builds with nothing logged, from the world pass and the bloom, and grades as postprocessing 6.39 does`, () => {
      const b = built[`${lang}-composed`];
      expect(b.logged, b.logged.map((l) => l.join(': ')).join('\n')).toEqual([]);
      const textures = boundTextures(b, 'fragment');
      expect(textures, 'the composed frame reads the world pass and the bloom, and nothing else').toHaveLength(2);
      expect(textures).toContain(chain.world.renderTarget.texture);
      const f = b.fragment;
      // HueSaturationEffect at hue 0: each channel pulled off the mean by 1 - 1/(1.001 - s) (or -s), clamped to 1.
      expect(f).toMatch(branches(U('saturation'), `1\\.0 - \\(\\s*1\\.0 / \\(\\s*1\\.001 - ${U('saturation')}\\s*\\)\\s*\\)`, `- ${U('saturation')}`));
      expect(f).toMatch(new RegExp(`min\\(\\s*\\(\\s*(\\w+)\\.xyz \\+ \\(\\s*\\(\\s*${V3('\\(\\s*\\(\\s*\\(\\s*\\1\\.xyz\\.x \\+ \\1\\.xyz\\.y\\s*\\) \\+ \\1\\.xyz\\.z\\s*\\) / 3\\.0\\s*\\)')} - \\1\\.xyz\\s*\\) \\* ${V3('\\w+')}\\s*\\)\\s*\\),\\s*${ALL('1\\.0')}\\s*\\)`));
      // BrightnessContrastEffect: (c + brightness - 0.5) scaled by 1 / (1 - contrast) (or 1 + contrast), plus 0.5, on the
      // sRGB-encoded colour (its inputColorSpace, so its EffectPass encodes before it and decodes after), kept at 0 or
      // over on the way into each curve; then Bloom's
      // composite adds the bloom to the linear result.
      expect(f).toMatch(branches(U('contrast'), `1\\.0 / \\(\\s*1\\.0 - ${U('contrast')}\\s*\\)`, `1\\.0 \\+ ${U('contrast')}`));
      const fnNamed = (body) => f.match(new RegExp(`(\\w+) \\(\\s*(?:vec3 color|color : vec3<f32>)\\s*\\)[^{]*\\{\\s*return ${body}`))?.[1];
      const encode = fnNamed(`mix\\(\\s*\\(\\s*\\(\\s*pow\\(\\s*color,\\s*${V3('0\\.41666')}\\s*\\) \\* ${V3('1\\.055')}`);
      const decode = fnNamed(`mix\\(\\s*pow\\(\\s*\\(\\s*\\(\\s*color \\* ${V3('0\\.9478672986')}\\s*\\) \\+ ${V3('0\\.0521327014')}`);
      expect([encode, decode], 'the sRGB encode and decode are both in the program').toEqual([expect.any(String), expect.any(String)]);
      expect(f).toMatch(new RegExp(`${decode}\\(\\s*max\\(\\s*\\(\\s*\\(\\s*\\(\\s*${encode}\\(\\s*max\\(\\s*min\\([^;]*\\) \\+ ${V3(`\\(\\s*${U('brightness')} - 0\\.5\\s*\\)`)}\\s*\\) \\* ${V3('\\w+')}\\s*\\) \\+ ${ALL('0\\.5')}\\s*\\),\\s*${ALL('0\\.0')}\\s*\\)\\s*\\) \\+ \\w+\\.xyz\\s*\\),\\s*1\\.0\\s*\\)`));
    });
  }

  // The glow of a fire is added to the graded frame, so a dark pixel the grade makes not-a-number stays black inside it.
  it('gives the bloom a number to add to, however dark the grade and the pixel, under either renderer', async () => {
    const grade = MOOD_GRADE.obsidian;
    // Each channel is graded alone here, so the programs run as arithmetic on plain numbers.
    const glsl = {
      vec3: Number, vec4: (v) => v, pow: Math.pow, max: Math.max, min: Math.min,
      mix: (a, b, t) => a * (1 - t) + b * t, lessThanEqual: (a, b) => a <= b,
    };
    const run = (body, scope) => new Function(...Object.keys(scope), body)(...Object.values(scope));

    const m = new W.NodeMaterial();
    const input = (name) => uniform(0).setName(name);
    m.fragmentNode = vec4(brightnessContrastNode(vec3(input('grey')), input('brightness'), input('contrast')), 1);
    const { fragment } = await buildNodeMesh(W.GLSLNodeBuilder, new W.Mesh(new W.PlaneGeometry(2, 2), m), new W.Scene());
    const fns = [...fragment.matchAll(/vec3 (\w+) \( vec3 color \) \{\s*(return [^;]+;)/g)].map(([, name, body]) => `const ${name} = (color) => { ${body} };`).join('\n');
    const main = fragment.slice(fragment.indexOf('void main() {') + 13, fragment.lastIndexOf('}')).replace(/\b(vec3|float) (?=\w+ =)/g, 'let ');
    const vars = [...fragment.matchAll(/^(?:float|vec3) (\w+);$/gm)].map(([, v]) => `let ${v};`).join('');
    const webgpu = (grey, g) => run(`${fns}\n${vars}\nlet fragColor;\n${main}\nreturn fragColor;`, { ...glsl, grey, ...g });

    // What postprocessing's EffectPass does with the live effect: encode, its mainImage, decode (integrateEffect).
    const hue = new HueSaturationEffect(), bc = new BrightnessContrastEffect();
    const composer = { passes: [{ effects: [hue, bc] }] };
    const r = await mountR3F(<EffectComposerContext.Provider value={{ composer }}><MoodGradeDriver /></EffectComposerContext.Provider>);
    await r.step(2);
    await r.unmount();
    const encode = (c) => glsl.mix(c ** 0.41666 * 1.055 - 0.055, c * 12.92, c <= 0.0031308);
    const decode = (c) => glsl.mix((c * 0.9478672986 + 0.0521327014) ** 2.4, c * 0.0773993808, c <= 0.04045);
    const effect = bc.getFragmentShader().replace(/uniform float \w+;/g, '').replace(/void mainImage\([^)]*\)\{/, '').replace(/\}\s*$/, '')
      .replace('vec3 color', 'let color').replace(/\.(rgb|a)\b/g, '');
    const webgl = (grey, g) => decode(run(`let outputColor;${effect};return outputColor;`, { ...glsl, inputColor: encode(grey), ...g }));

    for (const [name, graded] of Object.entries({ webgpu, webgl })) {
      const bright = [0.05, 0.2, 0.6].map((c) => graded(c, grade));
      expect(bright.every((v, i) => v > 0 && (i === 0 || v > bright[i - 1])), `SETUP: ${name} does not grade a lit pixel: ${bright}`).toBe(true);
      for (let c = 0; c <= 0.02; c += 0.001) expect(graded(c, grade), `${name}: a pixel of ${c.toFixed(3)}`).toBeGreaterThanOrEqual(0);
    }
    expect(webgpu(0.3, grade)).toBeCloseTo(webgl(0.3, grade), 5);
  });

  it('bloom is taken from the ungraded world, at the composer\'s threshold, smoothing and base intensity', () => {
    const [bloom] = nodesOf(chain.composed, (n) => n.constructor.name === 'BloomNode');
    expect(bloom).toBe(chain.bloom);
    expect(bloom.inputNode.value ?? bloom.inputNode.node?.value).toBe(chain.world.renderTarget.texture);
    expect([bloom.threshold.value, bloom.smoothWidth.value, bloom.strength.value]).toEqual([BLOOM_THRESHOLD, 0.25, BLOOM_BASE]);
    // three's wide mips haze the whole frame: the outlines lose their ink and the grey card its neutrality.
    expect(bloom.radius.value).toBe(BLOOM_RADIUS);
    expect(BLOOM_RADIUS, 'the bloom hazes the whole frame').toBe(0);
  });
});

describe('the output (after SMAA)', () => {
  for (const lang of ['glsl', 'wgsl']) {
    it(`${lang}: builds with nothing logged, tone maps the anti-aliased frame with Neutral, then vignettes, then sRGB`, () => {
      const b = built[`${lang}-output`];
      expect(b.logged, b.logged.map((l) => l.join(': ')).join('\n')).toEqual([]);
      const [aa] = nodesOf(chain.output, (n) => n.constructor.name === 'SMAANode');
      expect(boundTextures(b, 'fragment'), 'the output reads only the anti-aliased frame').toEqual([aa.getTextureNode().value]);
      // VignetteEffect, default technique: color *= smoothstep(0.8, offset * 0.799, d * (darkness + offset)), written
      // with its edges rising, on the tone-mapped colour.
      expect(b.fragment).toMatch(new RegExp(`\\w+\\(\\s*\\w+\\.xyz,[^;]*\\)\\.xyz \\* ${V3(`\\(\\s*1\\.0 - smoothstep\\(\\s*\\(\\s*${U('vignetteOffset')} \\* 0\\.799\\s*\\),\\s*0\\.8,\\s*\\(\\s*distance\\(\\s*\\w+,\\s*vec2(?:<f32>)?\\(\\s*0\\.5,\\s*0\\.5\\s*\\)\\s*\\) \\* \\(\\s*${U('vignetteDarkness')} \\+ ${U('vignetteOffset')}\\s*\\)\\s*\\)\\s*\\)\\s*\\)`)}`));
    });
  }

  it('is SMAA over the composed frame, Neutral tone mapping, and the output transform to sRGB with no second tone map', () => {
    const [aa] = nodesOf(chain.output, (n) => n.constructor.name === 'SMAANode');
    expect(nodesOf(aa.textureNode, () => true)).toContain(chain.composed);
    const maps = nodesOf(chain.output, (n) => n.isToneMappingNode || n.constructor.name === 'ToneMappingNode');
    expect(maps.map((n) => n.getToneMapping())).toEqual([W.NeutralToneMapping]);
    const [out] = nodesOf(chain.output, (n) => n.isRenderOutputNode || n.constructor.name === 'RenderOutputNode');
    expect([out.getToneMapping(), out.outputColorSpace]).toEqual([W.NoToneMapping, W.SRGBColorSpace]);
  });
});

// Temporal AA (WebGPU itself only): three's TAAU (temporal upscaling) resolves the world's frame against its history, from the world's own
// depth and velocity, before anything reads it; SMAA after the grade goes, since a second edge filter would blur it.
// The ambient pass's bounce target is 11-11-10 float, which a WebGPU adapter offers as an optional feature.
const RG11 = 'rg11b10ufloat-renderable';
const temporalChain = buildNodePostChain(new W.Scene(), new W.PerspectiveCamera(), viewmodel(), null, { temporal: true });
describe('the temporal chain', () => {
  for (const lang of ['glsl', 'wgsl']) {
    it(`${lang}: builds with nothing logged`, async () => {
      for (const key of ['composed', 'output']) {
        const m = new W.NodeMaterial();
        m.fragmentNode = temporalChain[key];
        const b = await buildNodeMesh(lang === 'glsl' ? W.GLSLNodeBuilder : W.WGSLNodeBuilder, new W.Mesh(new W.PlaneGeometry(2, 2), m), new W.Scene(), undefined, { features: [RG11] });
        expect(b.logged, b.logged.map((l) => l.join(': ')).join('\n')).toEqual([]);
        if (key === 'composed') {
          // The grade and the bloom read the resolved frame, and the current one where the reactive mask says an overlay
          // was drawn (the world's own colour target is the current frame).
          const textures = boundTextures(b, 'fragment');
          expect(textures, 'the grade does not read the resolved frame').toContain(temporalChain.temporal.getTextureNode().value);
          expect(textures, 'the grade does not read the reactive mask').toContain(temporalChain.world.getTexture('velocity'));
        }
      }
    });
  }

  it('resolves the world over time from its depth and velocity, writes velocity from the world pass, and drops SMAA', () => {
    // traverse visits a node once per reader (the grade and the bloom both read the resolved frame).
    const [aa, ...more] = new Set(nodesOf(temporalChain.output, (n) => n.constructor.name === 'TAAUNode'));
    expect(more).toEqual([]);
    expect(aa).toBe(temporalChain.temporal);
    expect(nodesOf(temporalChain.output, (n) => n.constructor.name === 'SMAANode'), 'SMAA would blur the resolved frame again').toEqual([]);
    const { world } = temporalChain;
    expect(Object.keys(world.getMRT().outputNodes).sort()).toEqual(['diffuseColor', 'normal', 'output', 'velocity']);
    const texOf = (n) => n?.value ?? n?.node?.value;
    // TAAU resolves the frame after the ambient light is laid on it, so the ambient pass's noise is resolved too.
    expect(nodesOf(aa.beautyNode, () => true), 'TAAU does not resolve the ambient-lit frame').toContain(temporalChain.ambient.frame);
    expect(texOf(aa.depthNode)).toBe(world.getTexture('depth'));
    expect(texOf(aa.velocityNode)).toBe(world.getTexture('velocity'));
  });

  // Fireflies, rain and cloud write no depth, so TRAA reprojects the ground's history under them and its variance box
  // clips a few-pixel light away: the real-GPU WebGPU frames lost all three once TRAA was on. The world pass draws its
  // transparent surfaces after its opaque ones, under targets that leave the ground's velocity, albedo and normal for an
  // overlay and mark it in a reactive mask, where the chain shows the current frame.
  it('draws the transparent surfaces after the opaque ones, under targets that mark overlays and keep the ground\'s', () => {
    const { world } = temporalChain;
    expect(world.transparent, 'the world pass still draws its transparents in the same draw as the opaque ones').toBe(false);
    const t = world.transparentMRT;
    expect(Object.keys(t.outputNodes).sort(), 'a target beyond the world pass\'s own: WebGPU guarantees 32 bytes a pixel').toEqual(Object.keys(world.getMRT().outputNodes).sort());
    expect(t.getBlendMode('output').blending, 'the colour no longer blends as the material says').toBe(W.MaterialBlending);
    for (const name of ['diffuseColor', 'normal']) {
      expect(t.getBlendMode(name).blending, `${name} is overwritten by an overlay`).toBe(W.NormalBlending);
    }
    // Velocity: the ground's motion kept in the colour, the overlay's mask max-blended into the alpha.
    const v = t.getBlendMode('velocity');
    expect([v.blending, v.blendSrc, v.blendDst, v.blendEquation], 'an overlay overwrites the ground\'s motion').toEqual([W.CustomBlending, W.ZeroFactor, W.OneFactor, W.AddEquation]);
    expect([v.blendSrcAlpha, v.blendDstAlpha, v.blendEquationAlpha], 'the reactive mask does not keep the strongest overlay').toEqual([W.OneFactor, W.OneFactor, W.MaxEquation]);
    const weight = (depthWrite) => new DepthWriterNode().setup({ material: { depthWrite } }).value;
    expect([weight(false), weight(true)], 'an overlay is weighed as geometry, or the sea as an overlay').toEqual([0, 1]);
  });

  for (const lang of ['glsl', 'wgsl']) {
    it(`${lang}: a firefly and the sea build under the transparent targets with nothing logged`, async () => {
      const { world } = temporalChain;
      world.setSize(4, 4);
      for (const depthWrite of [false, true]) {
        const m = new W.MeshBasicNodeMaterial({ transparent: true, depthWrite, blending: depthWrite ? W.NormalBlending : W.AdditiveBlending });
        const b = await buildNodeMesh(lang === 'glsl' ? W.GLSLNodeBuilder : W.WGSLNodeBuilder, new W.Mesh(new W.PlaneGeometry(1, 1), m), new W.Scene(), undefined, { features: [RG11], target: world.renderTarget, mrt: world.transparentMRT });
        expect(b.logged, b.logged.map((l) => l.join(': ')).join('\n')).toEqual([]);
      }
    });
  }

  // Upscaling: the world, its ambient-lit frame and the ambient pass are drawn at the render scale, and TAAU rebuilds the
  // frame at the canvas's size, so the jitter it lays on the camera is one INPUT pixel of the scaled frame.
  it('draws the world, the frame TAAU reads and the ambient pass at the render scale, and back to 1', () => {
    const [aa] = nodesOf(temporalChain.output, (n) => n.constructor.name === 'TAAUNode');
    const input = aa.beautyNode;
    expect(input.isRTTNode, 'TAAU sizes its jitter from a render target: the ambient-lit frame needs one of its own').toBe(true);
    try {
      applyRenderScale(temporalChain, 0.7);
      expect(temporalChain.world.getResolutionScale()).toBe(0.7);
      expect(input.getResolutionScale(), 'TAAU\'s input is not at the world\'s size').toBe(0.7);
      expect(temporalChain.ambient.pass.resolutionScale).toBeCloseTo(AMBIENT_SCALE * 0.7, 9);
      temporalChain.world.setSize(1000, 500);
      expect([temporalChain.world.renderTarget.width, temporalChain.world.renderTarget.height]).toEqual([700, 350]);
    } finally {
      applyRenderScale(temporalChain, 1);
    }
    expect([temporalChain.world.getResolutionScale(), input.getResolutionScale(), temporalChain.ambient.pass.resolutionScale]).toEqual([1, 1, AMBIENT_SCALE]);
    // Without the ambient pass TAAU reads the world pass's own target, which the world's scale already sizes.
    const plain = buildNodePostChain(new W.Scene(), new W.PerspectiveCamera(), viewmodel(), null, { temporal: true, ambient: false });
    applyRenderScale(plain, 0.6);
    expect(plain.temporal.beautyNode.passNode ?? plain.temporal.beautyNode.value, 'TAAU does not read the world pass').toBeTruthy();
    expect(plain.world.getResolutionScale()).toBe(0.6);
    // A chain without temporal AA has nothing to rebuild a scaled frame: it stays at the canvas's size.
    applyRenderScale(chain, 0.6);
    expect(chain.world.getResolutionScale(), 'the WebGL 2 backend\'s chain shaded below the canvas with no upscaler').toBe(1);
  });

  it('is off by default: the default chain keeps SMAA and has no velocity target', () => {
    expect(chain.temporal).toBeNull();
    expect(chain.ambient, 'the ambient pass on a chain with no temporal AA to resolve its noise').toBeNull();
    expect(nodesOf(chain.output, (n) => n.constructor.name === 'TAAUNode')).toEqual([]);
    expect(chain.world.getMRT()).toBeNull();
  });
});

// Soft ambient light (three r187's SSGI) on the temporal chain: AO darkens the frame and one bounce tints it by the
// surface's albedo, at half size, gated by the tier like the shafts.
describe('the ambient pass', () => {
  const { ambient, world } = temporalChain;

  it('is left out where asked (an adapter that cannot render its bounce target): TAAU alone, velocity alone beside the colour', () => {
    const c = buildNodePostChain(new W.Scene(), new W.PerspectiveCamera(), viewmodel(), null, { temporal: true, ambient: false });
    expect(c.ambient).toBeNull();
    expect(c.temporal).not.toBeNull();
    expect(Object.keys(c.world.getMRT().outputNodes).sort()).toEqual(['output', 'velocity']);
  });

  it('reads the world\'s albedo and packed normal at eight bits a channel, and its own depth', () => {
    expect([world.getTexture('diffuseColor').type, world.getTexture('normal').type]).toEqual([W.UnsignedByteType, W.UnsignedByteType]);
    expect(ambient.pass).toBeInstanceOf(AmbientPassNode);
    expect(ambient.pass.depthNode.value).toBe(world.getTexture('depth'));
    expect(ambient.pass.resolutionScale).toBe(AMBIENT_SCALE);
    expect(AMBIENT_SCALE).toBeLessThan(1);
  });

  for (const lang of ['glsl', 'wgsl']) {
    it(`${lang}: the ambient-lit frame builds with nothing logged, from the world, its albedo and both of the pass's outputs`, async () => {
      const m = new W.NodeMaterial();
      m.fragmentNode = ambient.frame;
      const b = await buildNodeMesh(lang === 'glsl' ? W.GLSLNodeBuilder : W.WGSLNodeBuilder, new W.Mesh(new W.PlaneGeometry(2, 2), m), new W.Scene(), undefined, { features: [RG11] });
      expect(b.logged, b.logged.map((l) => l.join(': ')).join('\n')).toEqual([]);
      const textures = boundTextures(b, 'fragment');
      const [ao, gi] = ambient.pass._ssgiRenderTarget.textures;
      for (const t of [world.getTexture('output'), world.getTexture('diffuseColor'), ao, gi]) expect(textures).toContain(t);
    });
  }

  it('wgsl: the pass\'s own program builds with nothing logged', async () => {
    const b = await buildNodeMesh(W.WGSLNodeBuilder, new W.Mesh(new W.PlaneGeometry(2, 2), ambient.pass._material), new W.Scene(), undefined, { features: [RG11] });
    expect(b.logged, b.logged.map((l) => l.join(': ')).join('\n')).toEqual([]);
    expect(b.fragment.length).toBeGreaterThan(0);
  });

  it('draws only while its tier asks for it', () => {
    const drawn = [];
    const spy = vi.spyOn(Object.getPrototypeOf(AmbientPassNode.prototype), 'updateBefore').mockImplementation((f) => { drawn.push(f); });
    try {
      const frame = { renderer: recordingRenderer() };
      ambient.on.value = 0;
      ambient.pass.updateBefore(frame);
      expect(drawn, 'a gated pass drew').toEqual([]);
      ambient.on.value = 1;
      ambient.pass.updateBefore(frame);
      expect(drawn).toEqual([frame]);
    } finally {
      spy.mockRestore();
      ambient.on.value = 0;
    }
  });

  it('is on at the high tier only, and follows the camera the frame is drawn from', () => {
    const cam = new W.PerspectiveCamera(50, 1, 0.3, 900);
    const seen = Object.entries(TIERS).map(([name, q]) => { driveAmbient(ambient, q, cam); return [name, ambient.on.value]; });
    expect(Object.fromEntries(seen)).toEqual({ low: 0, med: 0, high: 1 });
    const p = ambient.pass;
    expect([p._cameraProjectionMatrix.value, p._cameraProjectionMatrixInverse.value, p._cameraNear.object, p._cameraFar.object, p._camera])
      .toEqual([cam.projectionMatrix, cam.projectionMatrixInverse, cam, cam, cam]);
    ambient.on.value = 0;
  });
});

/** A renderer that records each draw: what was drawn, into which target, and whether it cleared first. */
function recordingRenderer() {
  let target = null;
  const r = {
    draws: [], autoClear: true, autoClearColor: true, autoClearDepth: true, autoClearStencil: true,
    transparent: true, opaque: true, lighting: null, contextNode: null, mrt: null,
    getOutputRenderTarget: () => null,
    getDrawingBufferSize: (v) => v.set(640, 360),
    getRenderTarget: () => target,
    setRenderTarget: (t) => { target = t; },
    getMRT: () => r.mrt,
    setMRT: (m) => { r.mrt = m; },
    render: (scene, camera) => r.draws.push({ scene, camera, target, autoClear: r.autoClear }),
  };
  return r;
}

describe('the world and the hands', () => {
  it('draws the world, then the hands into the same target without clearing it, and leaves the renderer as it was', () => {
    const vm = viewmodel();
    vm.hands.add(new W.Object3D());
    const world = new W.Scene();
    const camera = new W.PerspectiveCamera();
    const pass = new WorldAndHandsPassNode(world, camera, vm);
    const r = recordingRenderer();
    const screen = { name: 'screen' };
    r.setRenderTarget(screen);
    pass.updateBefore({ renderer: r });
    expect(r.draws.map((d) => [d.scene, d.camera, d.target])).toEqual([[world, camera, pass.renderTarget], [vm.scene, vm.camera, pass.renderTarget]]);
    expect(r.draws[1].autoClear, 'the hands would wipe the world').toBe(false);
    expect([r.getRenderTarget(), r.autoClear]).toEqual([screen, true]);
    expect(pass.handDraws, 'the hands\' draw was not counted').toBe(1);
  });

  it('draws the hands under the world pass\'s own targets (velocity too, under the temporal chain), and puts back the renderer\'s', () => {
    const vm = viewmodel();
    vm.hands.add(new W.Object3D());
    const pass = new WorldAndHandsPassNode(new W.Scene(), new W.PerspectiveCamera(), vm);
    const targets = mrt({ output: colourOutput, velocity });
    pass.setMRT(targets);
    const r = recordingRenderer();
    const before = { name: 'the renderer\'s own' };
    r.setMRT(before);
    const seen = [];
    const render = r.render;
    r.render = (...a) => { seen.push(r.getMRT()); render(...a); };
    pass.updateBefore({ renderer: r });
    expect(seen.at(-1), 'the hands drew without a velocity target: TAAU would read garbage under them').toBe(targets);
    expect(r.getMRT()).toBe(before);
  });

  it('under transparent targets, draws the transparents second, into the world\'s target without a clear, and puts back the renderer\'s', () => {
    const vm = viewmodel();
    vm.hands.add(new W.Object3D());
    const pass = new WorldAndHandsPassNode(new W.Scene(), new W.PerspectiveCamera(), vm);
    const targets = mrt({ output: colourOutput, velocity });
    const overlay = mrt({ output: colourOutput });
    pass.setMRT(targets);
    pass.setTransparentMRT(overlay);
    const r = recordingRenderer();
    const seen = [];
    const render = r.render;
    r.render = (...a) => { seen.push({ mrt: r.getMRT(), opaque: r.opaque, transparent: r.transparent, target: r.getRenderTarget(), autoClear: r.autoClear }); render(...a); };
    r.opaque = true;
    r.transparent = true;
    pass.updateBefore({ renderer: r });
    expect(seen.map((d) => [d.opaque, d.transparent]), 'world opaque, world transparent, hands').toEqual([[true, false], [false, true], [true, true]]);
    expect(seen[1].mrt).toBe(overlay);
    expect([seen[1].target, seen[1].autoClear], 'the transparents drew elsewhere, or wiped the world').toEqual([pass.renderTarget, false]);
    expect([r.opaque, r.transparent]).toEqual([true, true]);
    pass.setTransparentMRT(null);
    expect(pass.transparent, 'taking the transparent targets away left the world without its transparents').toBe(true);
  });

  it('under a colour sky, the transparents\' draw keeps the opaque world: three clears nothing, colour or depth', async () => {
    // three r187's Background.update forces a clear of colour and depth for a scene whose background is a Color, even
    // with autoClear off; the world's fog-coloured sky is one, and the real-GPU frames showed the world wiped to it.
    const { default: Background } = await import('three/src/renderers/common/Background.js');
    const vm = viewmodel();
    const world = new W.Scene();
    const sky = new W.Color(0.5, 0.6, 0.7);
    world.background = sky;
    const pass = new WorldAndHandsPassNode(world, new W.PerspectiveCamera(), vm);
    pass.setMRT(mrt({ output: colourOutput, velocity }));
    pass.setTransparentMRT(mrt({ output: colourOutput }));
    const r = recordingRenderer();
    r.getClearDepth = () => 1;
    r.getClearStencil = () => 0;
    r.backend = { isWebGLBackend: false };
    r.xr = { getEnvironmentBlendMode: () => 'opaque' };
    r._clearColor = Object.assign(new W.Color(0, 0, 0), { a: 0 });
    const background = new Background(r, { getBackgroundNode: (s) => s.backgroundNode ?? null });
    const clears = [];
    const render = r.render;
    r.render = (scene, camera) => {
      const ctx = { clearColorValue: { r: 0, g: 0, b: 0, a: 0 } };
      background.update(scene, {}, ctx);
      clears.push([ctx.clearColor, ctx.clearDepth]);
      render(scene, camera);
    };
    pass.updateBefore({ renderer: r });
    expect(clears[1], 'the transparents\' draw cleared the opaque world to the sky').toEqual([false, false]);
    expect(world.background, 'the sky was not put back').toBe(sky);
  });

  it('with no hands mounted, draws the world alone', () => {
    const vm = viewmodel();
    const pass = new WorldAndHandsPassNode(new W.Scene(), new W.PerspectiveCamera(), vm);
    const r = recordingRenderer();
    pass.updateBefore({ renderer: r });
    expect(r.draws).toHaveLength(1);
    expect(pass.handDraws, 'a frame with no hands counted a hands\' draw').toBe(0);
  });
});

describe('the drivers', () => {
  it('a frame takes the published grade and steps the bloom from last frame\'s, as GameScene\'s drivers write pmndrs\' effects', () => {
    const c = buildNodePostChain(new W.Scene(), new W.PerspectiveCamera(), viewmodel());
    const seen = [];
    driveNodePost(c, { saturation: 0.12, brightness: -0.03, contrast: 0.2 }, (last) => { seen.push(last); return 2.4; });
    const u = c.uniforms;
    expect([u.saturation.value, u.brightness.value, u.contrast.value]).toEqual([0.12, -0.03, 0.2]);
    expect([seen, c.bloom.strength.value]).toEqual([[BLOOM_BASE], 2.4]);
    driveNodePost(c, { saturation: 0, brightness: 0, contrast: 0 }, (last) => { seen.push(last); return last; });
    expect(seen).toEqual([BLOOM_BASE, 2.4]);
  });

  it('the spike peaks, eases to the base across its window, then settles', () => {
    expect(stepBloomIntensity(BLOOM_BASE, 80)).toBeCloseTo(2.4, 9);
    expect(stepBloomIntensity(BLOOM_BASE, 40)).toBeCloseTo((BLOOM_BASE + 2.4) / 2, 9);
    expect(stepBloomIntensity(2.4, 0)).toBeCloseTo(2.4 + (BLOOM_BASE - 2.4) * 0.25, 9);
    expect(stepBloomIntensity(BLOOM_BASE + 0.005, 0)).toBe(BLOOM_BASE);
  });

  it('the store\'s spike drives it, and capture never spikes', () => {
    const before = useGameStore.getState().bloomSpikeUntil;
    try {
      useGameStore.setState({ bloomSpikeUntil: performance.now() + 60 });
      expect(bloomIntensityNow(BLOOM_BASE)).toBeGreaterThan(BLOOM_BASE);
      enterCaptureMode();
      expect(bloomIntensityNow(2.4)).toBe(BLOOM_BASE);
    } finally {
      exitCaptureMode();
      useGameStore.setState({ bloomSpikeUntil: before });
    }
  });
});

describe('the slot', () => {
  it('GameScene\'s slot mounts nothing until the WebGPU renderer installs the chain', async () => {
    const before = nodePostFx();
    const Chain = () => <group name="node-post" />;
    const mount = async () => {
      const h = await mountR3F(<NodePostFxSlot />);
      const found = !!h.three().scene.getObjectByName('node-post');
      await h.unmount();
      return found;
    };
    expect(await mount()).toBe(false);
    setNodePostFx(Chain);
    try {
      expect(await mount()).toBe(true);
    } finally {
      setNodePostFx(before);
    }
  });
});

describe('the component', () => {
  it('draws the frame through the chain, after this frame\'s grade, in place of R3F\'s own render, and frees it when it goes', async () => {
    pipelines.length = 0;
    const h = await mountR3F(<NodePostFX />);
    const [p, ...more] = pipelines;
    expect(more).toEqual([]);
    expect(p.renderer).toBe(h.three().gl);
    expect(p.outputColorTransform, 'the renderer would tone map and encode a second time').toBe(false);
    const grade = skyFrameRef.current.grade;
    const saved = { ...grade };
    try {
      Object.assign(grade, { saturation: 0.21, brightness: 0.04, contrast: 0.1 });
      await h.step(2);
      expect(p.renders).toHaveLength(2);
      const [world] = nodesOf(p.outputNode, (n) => n instanceof WorldAndHandsPassNode);
      expect(world.camera).toBe(h.three().camera);
      expect(nodesOf(p.outputNode, (n) => n.constructor.name === 'TAAUNode'), 'temporal AA on a renderer WebGPU does not draw for').toEqual([]);
      const swapped = new W.PerspectiveCamera();
      h.three().set({ camera: swapped });
      await h.step();
      expect(world.camera, 'a camera made default after the chain was built is not drawn from').toBe(swapped);
      expect(world.scene).toBe(h.three().scene);
      const [sat] = nodesOf(p.outputNode, (n) => n.name === 'saturation');
      expect(sat.value).toBe(0.21);
      // R3F skips its own render while a frame callback holds a priority above 0.
      expect(h.three().internal.priority).toBeGreaterThan(0);
    } finally {
      Object.assign(grade, saved);
    }
    await h.unmount();
    expect(p.disposed).toBe(true);
  });

  // Until the chain is up, and while it waits for a shader behind the title, nothing may draw in its place, and the title's painting stays.
  it('is the only thing that draws, and says when the world has a picture', async () => {
    pipelines.length = 0;
    const held = () => useGameStore.getState().pictureHeld;
    const h = await mountR3F(<ChainDrawsAlone />);
    const own = vi.spyOn(h.three().gl, 'render');
    await h.step(3);
    expect([own.mock.calls.length, held()], 'the scene went to the canvas with no chain').toEqual([0, true]);
    h.render(<><ChainDrawsAlone /><NodePostFX withGodRays sunMesh={null} /></>);
    await h.step(2);
    expect([pipelines.length, own.mock.calls.length, held()], 'the sun is not up yet').toEqual([0, 0, true]);
    const sun = new W.Mesh(new W.SphereGeometry(1), new W.MeshBasicNodeMaterial());
    h.render(<><ChainDrawsAlone /><NodePostFX withGodRays sunMesh={sun} /></>);
    await h.step(3);
    expect(pipelines[0].renders.length).toBeGreaterThan(0);
    expect([pipelines.length, own.mock.calls.length, held()]).toEqual([1, 0, false]);
    await h.unmount();
  });

  it('writes the world\'s albedo and normal only once a tier shows the ambient light', async () => {
    pipelines.length = 0;
    const h = await mountR3F(<ChainDrawsAlone />);
    Object.assign(h.three().gl, { backend: { isWebGPUBackend: true }, hasFeature: () => true });
    const targets = async (props) => {
      h.render(<NodePostFX {...props} />);
      await h.step();
      const [world] = nodesOf(pipelines.at(-1).outputNode, (n) => n instanceof WorldAndHandsPassNode);
      return world.renderTarget.textures.map((t) => t.name).sort();
    };
    expect(await targets({ withAmbient: false })).toEqual(['output', 'velocity']);
    expect(await targets({ withAmbient: true })).toEqual(['diffuseColor', 'normal', 'output', 'velocity']);
    expect(pipelines.map((p) => p.disposed)).toEqual([true, false]);
    await h.unmount();
  });
});

// The post-fx e2e (post-fx-once, light-pool) reads readPostFx; under the WebGPU renderer pmndrs' composer is not mounted,
// so the node chain answers it, with three's counts from where the WebGPU renderer keeps them.
describe('the e2e read', () => {
  it('reports the chain\'s builds, its shafts\' gate, its bloom threshold and three\'s counts, and null for what it has not', () => {
    const gl = { info: { memory: { textures: 7, programs: 3 } } };
    expect(readNodePostFx(chain, gl, { bloom: 2, godRays: 0 })).toEqual({
      builds: { bloom: 2, godRays: 0 }, godRays: null, bloomMipmap: null, bloomThreshold: BLOOM_THRESHOLD, passes: null,
      handDraws: chain.world.handDraws, textures: 7, programs: 3,
    });
    const lit = { ...chain, shafts: { uniforms: { on: { value: 1 } } } };
    expect(readNodePostFx(lit, gl).godRays).toBe(true);
    lit.shafts.uniforms.on.value = 0;
    expect(readNodePostFx(lit, gl).godRays).toBe(false);
    expect(readNodePostFx(chain, { info: { memory: { textures: 1 } } }).programs, 'a renderer with no program count reads as null, not as a number').toBe(null);
  });

  it('reads the world pass\'s target as the composer\'s input, beside the canvas and the ratio, as composer-dpr reads them', () => {
    const gl = { domElement: { width: 1280, height: 800 }, getPixelRatio: () => 1.25 };
    const win = { innerWidth: 1024, innerHeight: 640, devicePixelRatio: 2 };
    const world = { renderTarget: { width: 1280, height: 800 } };
    expect(readNodeComposerSize({ world }, gl, win)).toEqual({
      input: [1280, 800], canvas: [1280, 800], pixelRatio: 1.25, css: [1024, 640], devicePixelRatio: 2,
    });
    expect(readNodeComposerSize({ world: {} }, gl, win).input).toBe(null);
  });

  it('the world pass sizes its target to the renderer\'s drawing buffer before it draws', () => {
    const pass = chain.world;
    const renderer = {
      getDrawingBufferSize: (v) => v.set(600, 450),
      getRenderTarget: () => null, setRenderTarget() {}, getMRT: () => null, setMRT() {}, render() {},
      autoClear: true, getClearColor: (c) => c, getClearAlpha: () => 1, setClearColor() {}, setClearAlpha() {},
      getOutputRenderTarget: () => null, setOutputRenderTarget() {},
    };
    try { pass.updateBefore({ renderer }); } catch { /* the stub renderer cannot draw; the sizing comes first */ }
    expect([pass.renderTarget.width, pass.renderTarget.height]).toEqual([600, 450]);
  });

  it('a chain that is replaced leaves nothing it drew into on the GPU', () => {
    const sun = new W.Mesh(new W.SphereGeometry(1), new W.MeshBasicNodeMaterial());
    const c = buildNodePostChain(new W.Scene(), new W.PerspectiveCamera(), viewmodel(), sun, { temporal: true });
    const freed = [], held = {
      world: c.world.renderTarget, history: c.temporal._historyRenderTarget, resolve: c.temporal._resolveRenderTarget,
      'ambient light': c.ambient.pass._ssgiRenderTarget, 'lit frame': c.ambient.input.renderTarget,
      bloom: c.bloom._renderTargetBright, sun: c.shafts.sunPass.renderTarget, light: c.shafts.light.renderTarget, rays: c.shafts.rays.renderTarget,
    };
    for (const [name, target] of Object.entries(held)) target.addEventListener('dispose', () => freed.push(name));
    for (const [name, own] of [['the sun\'s shape', sun.geometry], ['the sun\'s material', sun.material]]) own.addEventListener('dispose', () => freed.push(name));
    const pipeline = { disposed: 0, dispose() { this.disposed++; } };
    disposeChain({ ...c, pipeline });
    expect(freed.sort()).toEqual(Object.keys(held).sort());
    expect(pipeline.disposed).toBe(1);
  });

  it('a mounted chain counts its build and answers readPostFx and readComposerSize', async () => {
    const before = { ...nodePostBuilds };
    const h = await mountR3F(<NodePostFX />);
    try {
      expect(nodePostBuilds).toEqual({ bloom: before.bloom + 1, godRays: before.godRays });
      const r = callTestHook('readPostFx');
      expect(r, 'the node chain did not register readPostFx').toBeTruthy();
      expect(r.builds).toEqual(nodePostBuilds);
      expect(r.bloomThreshold).toBe(BLOOM_THRESHOLD);
      expect(callTestHook('readComposerSize'), 'the node chain did not register readComposerSize').toBeTruthy();
    } finally {
      await h.unmount();
    }
  });
});
