import { useEffect, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { RenderPipeline, PassNode, RTTNode, Node, BlendMode } from 'three/webgpu';
import {
  Fn, Loop, uniform, vec2, vec3, vec4, float, int, uv, distance, smoothstep, min, max, mix, clamp, step, select, nodeObject,
  toneMapping, toneMappingExposure, renderOutput, sRGBTransferOETF, sRGBTransferEOTF, mrt, output as colourOutput, velocity, diffuseColor, normalViewGeometry, packNormalToRGB,
  unpackRGBToNormal, sample, rtt,
} from 'three/tsl';
import { bloom } from 'three/examples/jsm/tsl/display/BloomNode.js';
import GaussianBlurNode from 'three/examples/jsm/tsl/display/GaussianBlurNode.js';
import { smaa } from 'three/examples/jsm/tsl/display/SMAANode.js';
import { taau } from 'three/examples/jsm/tsl/display/TAAUNode.js';
import SSGINode from 'three/examples/jsm/tsl/display/SSGINode.js';
import * as THREE from 'three';
import { getViewmodel } from './viewmodel.js';
import { skyFrameRef } from './mood';
import { BLOOM_THRESHOLD } from './hdrGain.js';
import { BLOOM_BASE, bloomIntensityNow } from './bloomIntensity.js';
import { SUN_SHAFTS, shaftStrength } from './sunShafts.js';
import { TIERS } from './quality.js';
import { renderScaleFor } from './pixelBudget.js';
import { useGameStore } from '../store/useGameStore';
import { compileWorld, createWarmGate } from './warmWorld.js';
import { stageDraws } from './stagedDraws.ts';
import { handOver } from './behindNodes.ts';
import { registerTestHook } from '../devtest/testBridge.js';

// The post chain for three's WebGPURenderer (`?renderer=webgpu`; docs/superpowers/plans/
// 2026-12-01-webgpu-renderer-plan.md, step 3). GameScene's PostFX is pmndrs postprocessing, which is WebGL only; this is
// the same chain on three's node RenderPipeline, in its order: the hands drawn over the world, the colour grade, bloom
// taken from the ungraded frame and added, SMAA, Neutral tone mapping, the vignette, then sRGB, with the sun's shafts
// screened onto the frame before the grade once a tier has asked for them. Each grade is postprocessing 6.39's shader
// written as nodes, term for term. Only the WebGPU path imports this module (render/webgpuRenderer.js), so three's node
// build stays out of the boot bundle.

/** HueSaturationEffect at hue 0 (its hue matrix is then the identity): pulls each channel off the mean, clamped to 1. */
export function hueSaturationNode(color, saturation) {
  const average = color.r.add(color.g).add(color.b).div(3);
  const diff = vec3(average).sub(color);
  const k = select(saturation.greaterThan(0), float(1).sub(float(1).div(float(1.001).sub(saturation))), saturation.negate());
  return min(color.add(diff.mul(k)), vec3(1));
}

/** BrightnessContrastEffect, on the sRGB-encoded colour: postprocessing 6.39.6 gives that effect an sRGB inputColorSpace,
 *  so its EffectPass encodes the linear frame before it and decodes it after (EffectPass's integrateEffect). Applied to
 *  the linear frame instead, its brightness lifts black to about 0.064 linear, and the ink outlines go grey. A dark grade
 *  or a strong saturation takes a channel under 0, where both sRGB curves are not a number and the bloom added after them
 *  is lost: black there is 0 (MoodGradeDriver.jsx does the same for the WebGL chain). */
export function brightnessContrastNode(color, brightness, contrast) {
  const k = select(contrast.greaterThan(0), float(1).div(float(1).sub(contrast)), float(1).add(contrast));
  const encoded = sRGBTransferOETF(max(color, vec3(0)));
  return sRGBTransferEOTF(max(encoded.add(vec3(brightness.sub(0.5))).mul(k).add(vec3(0.5)), vec3(0)));
}

/** VignetteEffect's default technique. Its smoothstep runs from 0.8 down to offset * 0.799, written the way WGSL
 *  defines smoothstep (edges rising): one minus the rising one. */
export function vignetteNode(color, offset, darkness) {
  const d = distance(uv(), vec2(0.5)).mul(darkness.add(offset));
  return color.mul(float(1).sub(smoothstep(offset.mul(0.799), float(0.8), d)));
}

/** The world drawn, then the hands over it in the same target and without a clear, as ViewmodelPass does: the hands'
 *  camera squashes them into the front of the depth range, so they cover the world and write the depth. */
export class WorldAndHandsPassNode extends PassNode {
  constructor(scene, camera, viewmodel) {
    super(PassNode.COLOR, scene, camera);
    this.viewmodel = viewmodel;
    // How many times the hands have been drawn over the world: once a frame, or they are drawn twice or not at all.
    this.handDraws = 0;
    // The targets the world's transparent surfaces draw under, once the temporal chain splits them from the opaque
    // ones (setTransparentMRT); null draws the whole world in one go.
    this.transparentMRT = null;
  }

  /** Draw the world's opaque surfaces under the pass's own targets, then its transparent ones under `targets`, into
   *  the same target and against the same depth. Null puts the single draw back. */
  setTransparentMRT(targets) {
    this.transparentMRT = targets;
    this.transparent = targets === null;
    return this;
  }

  updateBefore(frame) {
    // three works out where everything in a scene stands at the start of every render of it, and this frame renders the
    // world's twice and each shadow map from it. Nothing moves in between, so once is enough.
    const { scene: world } = this;
    const auto = world.matrixWorldAutoUpdate;
    if (auto) world.updateMatrixWorld();
    world.matrixWorldAutoUpdate = false;
    try {
      super.updateBefore(frame);
      if (this.transparentMRT !== null) this.drawTransparents(frame.renderer);
    } finally {
      world.matrixWorldAutoUpdate = auto;
    }
    const { hands, scene, camera } = this.viewmodel;
    if (hands.children.length === 0) return;
    const { renderer } = frame;
    const target = renderer.getRenderTarget();
    const autoClear = renderer.autoClear;
    const mrtBefore = renderer.getMRT();
    renderer.setRenderTarget(this.renderTarget);
    renderer.autoClear = false;
    // Under the temporal chain the world's target has a velocity attachment too, and the hands write it as the world
    // does (their camera follows the view, so they read as still and are never smeared by the history).
    renderer.setMRT(this.getMRT());
    try {
      renderer.render(scene, camera);
      this.handDraws += 1;
    } finally {
      renderer.setMRT(mrtBefore);
      renderer.setRenderTarget(target);
      renderer.autoClear = autoClear;
    }
  }
}

/** The world's transparent surfaces, drawn after its opaque ones under the pass's transparent targets. */
WorldAndHandsPassNode.prototype.drawTransparents = function drawTransparents(renderer) {
  const was = {
    target: renderer.getRenderTarget(), mrt: renderer.getMRT(), autoClear: renderer.autoClear,
    opaque: renderer.opaque, transparent: renderer.transparent,
    background: this.scene.background, backgroundNode: this.scene.backgroundNode,
  };
  // three r187's Background.update clears colour and depth for a scene whose background is a Color even with autoClear
  // off, which would wipe the opaque world this draw lands on; the sky was already drawn by the opaque one.
  this.scene.background = null;
  this.scene.backgroundNode = null;
  const drawn = handOver(renderer, this.renderTarget);
  renderer.setRenderTarget(this.renderTarget);
  renderer.setMRT(this.transparentMRT);
  renderer.autoClear = false;
  renderer.opaque = false;
  renderer.transparent = true;
  try {
    renderer.render(this.scene, this.camera);
  } finally {
    drawn();
    this.scene.background = was.background;
    this.scene.backgroundNode = was.backgroundNode;
    renderer.opaque = was.opaque;
    renderer.transparent = was.transparent;
    renderer.setMRT(was.mrt);
    renderer.setRenderTarget(was.target);
    renderer.autoClear = was.autoClear;
  }
};

/** 1 for a material that writes depth and 0 for one that does not, read from the material each program is built for:
 *  the temporal chain treats a depth-writing transparent surface (the sea) as geometry, and one that writes no depth
 *  (fireflies, rain, cloud) as an overlay TAAU cannot follow. */
export class DepthWriterNode extends Node {
  constructor() {
    super('float');
  }

  setup(builder) {
    return float(builder.material?.depthWrite === false ? 0 : 1);
  }
}

/** How strongly a pixel an overlay covers takes the current frame over TAAU's history: the overlay's own alpha, times
 *  this, clamped to 1. An overlay writes no depth or velocity, so the history under it is the ground's, and an additive
 *  firefly a few pixels wide sits outside the neighbourhood's variance box: resolved, it kept about a twentieth of its
 *  light, and the real-GPU frames lost the fireflies, the rain and the clouds. */
export const REACTIVE_GAIN = 2;

/** The targets the world's transparent surfaces draw under on the temporal chain. Its colour blends as the material
 *  says. Its albedo and normal blend by the surface's depth-writer weight, so an overlay leaves the ground's under it
 *  for the ambient pass and the sea writes its own. The velocity target keeps the ground's motion in its colour, which
 *  is all TAAU reads, and carries the reactive mask in its alpha: the overlay's alpha, max-blended, where the chain
 *  shows the current frame (FSR's reactive mask). The mask rides in that alpha, not a target of its own, because a
 *  fifth target would cost 40 bytes a pixel where WebGPU guarantees 32 (maxColorAttachmentBytesPerSample; rgba8unorm
 *  counts 8). */
export function transparentTargets() {
  const geo = new DepthWriterNode();
  const targets = mrt({
    output: colourOutput,
    diffuseColor: vec4(diffuseColor.rgb, geo),
    normal: vec4(packNormalToRGB(normalViewGeometry), geo),
    velocity: vec4(0, 0, 0, colourOutput.a.mul(float(1).sub(geo))),
  });
  for (const name of ['diffuseColor', 'normal']) targets.setBlendMode(name, new BlendMode(THREE.NormalBlending));
  const keepMotionMaxMask = new BlendMode(THREE.CustomBlending);
  keepMotionMaxMask.blendSrc = THREE.ZeroFactor;
  keepMotionMaxMask.blendDst = THREE.OneFactor;
  keepMotionMaxMask.blendEquation = THREE.AddEquation;
  keepMotionMaxMask.blendSrcAlpha = THREE.OneFactor;
  keepMotionMaxMask.blendDstAlpha = THREE.OneFactor;
  keepMotionMaxMask.blendEquationAlpha = THREE.MaxEquation;
  targets.setBlendMode('velocity', keepMotionMaxMask);
  return targets;
}

/** The world's velocity under the temporal chain: the motion in x and y, and the reactive mask's 0 in the alpha that
 *  every opaque surface (and the hands) clears to. */
const velocityTarget = () => vec4(velocity, float(0), float(0));

// How far the bloom spreads. three r187's BloomNode lerps its five mips' weights from tight (0) to wide (1), and unlike
// pmndrs' mipmap blur its wide end lays a haze over the whole frame: at 0.85 it lifted the characters' near-black
// outline off the ink threshold and tinted the grey card past 0.03 of chroma (feedback-grammar and light-script under
// WebGPU). The firefly's halo comes from its staying in the frame under TAAU (the reactive mask), not from the spread.
export const BLOOM_RADIUS = 0;

// GodRaysEffect's resolution scale: the sun, its blur and the shafts are drawn at half the frame's size.
const SHAFT_SCALE = 0.5;
// GodRays' blur (postprocessing 6.39.6) is a KawaseBlurPass at KernelSize.SMALL, kernels {0, 1, 1}, drawn at the shafts'
// size with taps (k + 0.5) texels of the FULL frame out, since GodRaysEffect.setSize hands it the frame's size. It
// spreads the sun by 2.5 frame texels. three r187's gaussian spreads by (3 + 2 sigma) / 3 texels of its own target, and
// its resolutionScale is of its input, so it runs at the light's size (scale 1) and this sigma lands within 2% of the
// Kawase pass. node-sun-shafts-gates measures both chains.
const SHAFT_BLUR_SIGMA = 0.5;

/** A node whose render work runs only while `gate` is above 0, as GatedGodRaysEffect skips its passes at night. */
const gated = (Base) => class extends Base {
  updateBefore(frame) {
    if (this.gate.value > 0) return super.updateBefore(frame);
    return undefined;
  }
};
const GatedRTT = gated(RTTNode);
const GatedBlur = gated(GaussianBlurNode);

const _clear = new THREE.Color();

/** The sun alone, drawn from the world's camera onto black, with its own depth, which the light tests against the
 *  world's: GodRaysEffect's light pass. It draws a stand-in that shares the sun's geometry and material, placed where
 *  the sun stands this frame, so the sun itself never leaves the world's scene. */
export class SunPassNode extends PassNode {
  constructor(sun, camera, gate) {
    super(PassNode.COLOR, new THREE.Scene(), camera);
    this.sun = sun;
    this.gate = gate;
    this.stand = new THREE.Mesh(sun.geometry, sun.material);
    this.stand.matrixAutoUpdate = false;
    this.stand.frustumCulled = false;
    this.scene.add(this.stand);
    this.setResolutionScale(SHAFT_SCALE);
  }

  updateBefore(frame) {
    if (this.gate.value <= 0) return;
    const { sun, stand } = this;
    sun.updateWorldMatrix(true, false);
    stand.matrix.copy(sun.matrixWorld);
    stand.visible = sun.visible;
    const { renderer } = frame;
    renderer.getClearColor(_clear);
    const alpha = renderer.getClearAlpha();
    renderer.setClearColor(0x000000, 0);
    try {
      super.updateBefore(frame);
    } finally {
      renderer.setClearColor(_clear, alpha);
    }
  }
}

/** postprocessing's SCREEN blend at `opacity`: dst + src - min(dst * src, 1), mixed over dst. */
export function screenBlendNode(dst, src, opacity) {
  return mix(dst, dst.add(src).sub(min(dst.mul(src), vec3(1))), opacity);
}

/** GodRaysMaterial: `samples` steps from each texel toward the sun, each `decay` times the last, summed and clamped. */
export function sunShaftsNode(map, sunUv, samples) {
  return Fn(() => {
    const coord = uv().toVar();
    const delta = sunUv.sub(coord).mul(float(SUN_SHAFTS.density).div(samples.toFloat())).toConst();
    const fall = float(1).toVar();
    const sum = vec4(0).toVar();
    Loop({ start: int(0), end: samples, type: 'int', condition: '<' }, () => {
      coord.addAssign(delta);
      sum.addAssign(map.sample(coord).mul(fall.mul(SUN_SHAFTS.weight)));
      fall.mulAssign(SUN_SHAFTS.decay);
    });
    return clamp(sum.mul(SUN_SHAFTS.exposure), 0, SUN_SHAFTS.clampMax);
  })();
}

/** GodRaysEffect as nodes: the sun where nothing nearer stands, blurred, cast toward the viewer. `on` is its gate. */
export function buildSunShafts(world, sun, camera) {
  const u = {
    on: uniform(0).setName('shaftsOn'),
    samples: uniform(60, 'int').setName('shaftSamples'),
    sunUv: uniform(new THREE.Vector2(0.5, 0.5)).setName('sunUv'),
  };
  const sunPass = new SunPassNode(sun, camera, u.on);
  const shown = sunPass.getTextureNode('output').rgb.mul(step(sunPass.getTextureNode('depth').r, world.getTextureNode('depth').r));
  const light = new GatedRTT(nodeObject(vec4(shown, 1)), null, null, { resolutionScale: SHAFT_SCALE });
  light.gate = u.on;
  const blur = new GatedBlur(light, null, SHAFT_BLUR_SIGMA, { resolutionScale: 1 });
  blur.gate = u.on;
  const rays = new GatedRTT(nodeObject(sunShaftsNode(blur.getTextureNode(), u.sunUv, u.samples)), null, null, { resolutionScale: SHAFT_SCALE });
  rays.gate = u.on;
  return { sunPass, light, blur, rays, uniforms: u };
}

const _sunAt = new THREE.Vector3();
const clampUv = (v) => Math.min(Math.max(v, -1), 2);

/** Where the sun stands on screen, in the chain's uvs (y runs down, as three lays out its quad: getScreenPosition),
 *  clamped to [-1, 2] as GodRaysEffect clamps it. */
export function sunScreenUv(sun, camera, out) {
  sun.updateWorldMatrix(true, false);
  _sunAt.setFromMatrixPosition(sun.matrixWorld).project(camera);
  return out.set(clampUv((_sunAt.x + 1) / 2), clampUv(1 - (_sunAt.y + 1) / 2));
}

/** One frame of PostTierDriver for the shafts: on when the tier casts them and the sun is up, at the tier's samples,
 *  blending at `strength` (sunShafts.js shaftStrength), as GameScene's GodRays blends at its opacity. */
export function driveSunShafts(shafts, q, sunAboveHorizon, camera, strength = 1) {
  const u = shafts.uniforms;
  u.on.value = q.godRays && sunAboveHorizon ? strength : 0;
  if (q.godRaySamples > 0) u.samples.value = q.godRaySamples;
  shafts.sunPass.camera = camera;
  if (u.on.value > 0) sunScreenUv(shafts.sunPass.sun, camera, u.sunUv.value);
}

/** Soft ambient light: three r187's SSGI (ambient occlusion and one bounce of light from the screen), at half the
 *  frame's size, its noise resolved by the temporal AA that follows it. `on` is its gate: off, it draws nothing and the
 *  frame passes through, as the shafts' gate does, so a step down and up again costs no rebuild. */
export const AMBIENT_SCALE = 0.5;
export class AmbientPassNode extends SSGINode {
  constructor(beauty, depth, normal, camera, on) {
    super(beauty, depth, normal, camera);
    this.on = on;
    this.resolutionScale = AMBIENT_SCALE;
    // The low preset three gives for SSGI under temporal filtering.
    this.sliceCount.value = 1;
    this.stepCount.value = 12;
  }

  updateBefore(frame) {
    if (this.on.value > 0) super.updateBefore(frame);
  }

  /** SSGINode binds its camera's projection and clip planes when it is made; R3F's default camera can change after. */
  follow(camera) {
    if (this._camera === camera) return;
    this._camera = camera;
    this._cameraProjectionMatrix.value = camera.projectionMatrix;
    this._cameraProjectionMatrixInverse.value = camera.projectionMatrixInverse;
    this._cameraNear.object = camera;
    this._cameraFar.object = camera;
  }
}
/** One frame of the tier for the ambient pass: on where the tier asks for it, from this frame's camera. */
export function driveAmbient(ambient, q, camera) {
  ambient.on.value = q.ambient ? 1 : 0;
  ambient.pass.follow(camera);
}

/** The chain's live values: what GameScene's PostFX drivers write onto pmndrs' effects. */
export function makeNodePostUniforms() {
  return {
    saturation: uniform(0.3).setName('saturation'),
    brightness: uniform(0.09).setName('brightness'),
    contrast: uniform(0.06).setName('contrast'),
    vignetteOffset: uniform(0.45).setName('vignetteOffset'),
    vignetteDarkness: uniform(0.35).setName('vignetteDarkness'),
  };
}

/** PURE apart from the nodes it makes. The chain's output node and the nodes the drivers write. With `sun`, the sun's
 *  shafts are screened onto the frame before the grade, where GameScene's GodRays sits. With `temporal`, the frame is
 *  anti-aliased and upscaled over time (three's TAAU: a jittered camera, the world's velocity and depth, a clamped
 *  history, resolved at the canvas's size from a world drawn at applyRenderScale's) before anything reads it, in place of
 *  SMAA after the grade: edges, foliage and far terrain stop crawling as the view moves, which a one-frame filter cannot
 *  do, and the canvas can draw sharper than the world is shaded. */
export function buildNodePostChain(scene, camera, viewmodel = getViewmodel(), sun = null, { temporal = false, ambient: withAmbient = temporal } = {}) {
  const u = makeNodePostUniforms();
  const world = new WorldAndHandsPassNode(scene, camera, viewmodel);
  let beauty = world.getTextureNode('output');
  let ambient = null;
  if (temporal && !withAmbient) world.setMRT(mrt({ output: colourOutput, velocity: velocityTarget() }));
  if (temporal && withAmbient) {
    world.setMRT(mrt({ output: colourOutput, diffuseColor, normal: packNormalToRGB(normalViewGeometry), velocity: velocityTarget() }));
    // Eight bits a channel are enough for an albedo and a packed normal, and halve what the pass reads.
    world.getTexture('diffuseColor').type = THREE.UnsignedByteType;
    world.getTexture('normal').type = THREE.UnsignedByteType;
    const normal = world.getTextureNode('normal');
    const on = uniform(0).setName('ambientOn');
    const pass = new AmbientPassNode(beauty, world.getTextureNode('depth'), sample((at) => unpackRGBToNormal(normal.sample(at))), camera, on);
    // three's SSGI example's composite: the frame darkened by the occlusion, plus the bounce tinted by the surface.
    const lit = beauty.rgb.mul(mix(float(1), pass.getAONode().r, beauty.a)).add(world.getTextureNode('diffuseColor').rgb.mul(pass.getGINode().rgb));
    beauty = vec4(select(on.greaterThan(0), lit, beauty.rgb), beauty.a);
    ambient = { pass, on, frame: beauty };
  }
  let resolved = null;
  let frame = beauty;
  if (temporal) {
    world.setTransparentMRT(transparentTargets());
    // TAAU jitters the camera by a pixel of its input's render target, so the ambient-lit frame gets a target of its
    // own, scaled with the world pass (applyRenderScale), where convertToTexture's would follow the canvas.
    const input = ambient ? rtt(beauty, null, null, { type: THREE.HalfFloatType }) : beauty;
    if (ambient) ambient.input = input;
    resolved = taau(input, world.getTextureNode('depth'), world.getTextureNode('velocity'), camera);
    // Where an overlay was drawn, the current frame; elsewhere the resolved one.
    const reactive = min(world.getTextureNode('velocity').a.mul(REACTIVE_GAIN), 1);
    frame = vec4(mix(resolved.getTextureNode().rgb, beauty.rgb, reactive), 1);
  }
  const shafts = sun ? buildSunShafts(world, sun, camera) : null;
  const lit = shafts ? screenBlendNode(frame.rgb, shafts.rays.rgb, shafts.uniforms.on) : frame.rgb;
  const graded = brightnessContrastNode(hueSaturationNode(lit, u.saturation), u.brightness, u.contrast);
  // pmndrs' Bloom reads the pass's input, the frame before the grade, and its composite adds onto the graded colour.
  const glow = bloom(frame, BLOOM_BASE, BLOOM_RADIUS, BLOOM_THRESHOLD);
  glow.smoothWidth.value = 0.25;
  const composed = vec4(graded.add(glow.rgb), 1);
  const mapped = toneMapping(THREE.NeutralToneMapping, toneMappingExposure, (resolved ? composed : smaa(composed)).rgb).rgb;
  const output = renderOutput(vec4(vignetteNode(mapped, u.vignetteOffset, u.vignetteDarkness), 1), THREE.NoToneMapping, THREE.SRGBColorSpace);
  return { output, composed, world, bloom: glow, shafts, uniforms: u, temporal: resolved, ambient };
}

/** The share of the canvas's size the world is shaded at (render/pixelBudget.js renderScaleFor), and with it the
 *  ambient-lit frame and the ambient pass, so TAAU rebuilds the frame at the canvas's size from fewer shaded pixels.
 *  Only a chain with TAAU can rebuild it: any other stays whole. */
export function applyRenderScale(chain, scale) {
  const s = chain.temporal ? scale : 1;
  if (chain.world.getResolutionScale() !== s) chain.world.setResolutionScale(s);
  if (!chain.ambient) return;
  if (chain.ambient.input.getResolutionScale() !== s) chain.ambient.input.setResolutionScale(s);
  chain.ambient.pass.resolutionScale = AMBIENT_SCALE * s;
}

/** PURE. One frame of the drivers: the grade from the published sky frame, and the bloom's intensity, which is given
 *  last frame's and returns this frame's. */
export function driveNodePost(chain, grade, bloomIntensity) {
  const u = chain.uniforms;
  u.saturation.value = grade.saturation;
  u.brightness.value = grade.brightness;
  u.contrast.value = grade.contrast;
  const s = chain.bloom.strength;
  s.value = bloomIntensity(s.value);
}

/** How many chains this page has built, and how many with the sun's shafts: render/postFx.jsx postFxBuilds' counterpart,
 *  read by the post-fx e2e as its bloom and godRays constructions. */
export const nodePostBuilds = { bloom: 0, godRays: 0 };

/**
 * PURE. render/postFx.jsx readPostFx's read, from the node chain: what the chain has and the WebGL chain's read names
 * alike, and null where the node chain has no such thing. It has no pass list (the hands are drawn inside the world's
 * pass, and `handDraws` counts those draws) and no tier toggle on the bloom's mip blur, so `passes` and `bloomMipmap`
 * are null. Programs and textures are
 * three's own counts, which the WebGPU renderer keeps under info.memory.
 */
export function readNodePostFx(chain, gl, builds = nodePostBuilds) {
  const mem = gl?.info?.memory;
  return {
    builds: { ...builds },
    godRays: chain?.shafts ? chain.shafts.uniforms.on.value > 0 : null,
    bloomMipmap: null,
    bloomThreshold: chain ? chain.bloom.threshold.value : null,
    passes: null,
    handDraws: chain?.world ? chain.world.handDraws : null,
    textures: mem ? mem.textures : null,
    programs: mem && Number.isFinite(mem.programs) ? mem.programs : null,
  };
}

/** PURE. render/postFx.jsx readComposerSize's read, from the node chain: its input is the world pass's target, which three
 *  sizes to the renderer's drawing buffer before each draw (PassNode.updateBefore). */
export function readNodeComposerSize(chain, gl, win) {
  const rt = chain?.world?.renderTarget;
  return {
    input: rt ? [rt.width, rt.height] : null,
    canvas: [gl.domElement.width, gl.domElement.height],
    pixelRatio: gl.getPixelRatio(),
    css: [win.innerWidth, win.innerHeight],
    devicePixelRatio: win.devicePixelRatio,
  };
}

/** Frees a chain and all it draws into: three's RenderPipeline.dispose frees its own quad's material and no more, and the
 *  renderer keeps the last world's target alive for the page's life. The sun's mesh and the hands are not the chain's. */
export function disposeChain({ pipeline, world, temporal, ambient, bloom: glow, shafts }) {
  const nodes = [temporal, ambient?.input, ambient?.pass, glow, shafts?.rays, shafts?.blur, shafts?.light, shafts?.sunPass, world];
  for (const node of nodes) node?.dispose();
  pipeline.dispose();
}

/** GameScene mounts this in place of PostFX under the WebGPU renderer, with PostFX's props: the sun mesh, and whether a
 *  tier has yet asked for its shafts, or for the ambient light. The chain is built again, once each, when a tier first
 *  does: on that step the tier's lights rebuild the world's shaders anyway. */
export function NodePostFX({ sunMesh = null, withGodRays = false, withAmbient = false, budgetDpr = null }) {
  if (withGodRays && !sunMesh) return null; // the sun mounts with the world; a chain made before it would be made again
  const sun = withGodRays ? sunMesh : null;
  return <NodePostChain key={`${sun ? sun.uuid : 'no-shafts'}${withAmbient ? '-ambient' : ''}`} sun={sun} withAmbient={withAmbient} budgetDpr={budgetDpr} />;
}

/** The chain, built once per mount; it renders the frame (priority 1). */
function NodePostChain({ sun, withAmbient, budgetDpr }) {
  const get = useThree((s) => s.get);
  // Read by the frame loop through a ref, never as React state (Game-Loop Isolation).
  const budget = useRef(budgetDpr);
  budget.current = budgetDpr;
  const [chain] = useState(() => {
    const { gl, scene, camera } = get();
    // Temporal AA only where WebGPU itself draws: on three's WebGL 2 backend (the `?renderer=webgpu` flag on a browser
    // with no adapter, and CI's software GL at a frame a second) the history would trail whole seconds behind the view.
    // The ambient pass writes its bounce to an 11-11-10 float target, which an adapter has to offer as renderable.
    const temporal = gl.backend?.isWebGPUBackend === true;
    const c = buildNodePostChain(scene, camera, getViewmodel(), sun, {
      temporal, ambient: withAmbient && temporal && gl.hasFeature('rg11b10ufloat-renderable'),
    });
    nodePostBuilds.bloom += 1;
    if (c.shafts) nodePostBuilds.godRays += 1;
    const pipeline = new RenderPipeline(gl, c.output);
    pipeline.outputColorTransform = false;
    // A renderer with no compileAsync (the tests' stand-ins) has nothing to build ahead.
    const warm = gl.compileAsync ? createWarmGate(scene, () => compileWorld(gl, c.world)) : null;
    const three = /** @type {any} */ (gl);
    const stage = three._renderObjectDirect ? stageDraws(three, [scene, c.world.viewmodel.scene]) : null;
    return { ...c, pipeline, warm, stage };
  });
  useEffect(() => () => disposeChain(chain), [chain]);
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    // DEV-only: the specs' reads (tests/e2e/quality-tiers, gl-churn, smoke), from this chain.
    registerTestHook('readPostFx', () => readNodePostFx(chain, get().gl));
    registerTestHook('readComposerSize', () => readNodeComposerSize(chain, get().gl, window));
  }, [chain, get]);
  useFrame((state) => {
    // The scene's camera as R3F's own render reads it, each frame.
    chain.world.camera = state.camera;
    if (chain.temporal) chain.temporal.camera = state.camera;
    // The world is shaded at the tier's pixel budget whatever the canvas draws (GameScene's upscaled dpr).
    applyRenderScale(chain, budget.current ? renderScaleFor(budget.current, state.viewport.dpr) : 1);
    driveNodePost(chain, skyFrameRef.current.grade, bloomIntensityNow);
    const st = useGameStore.getState();
    const off = window.__craftyPasses; // scripts/perf/play-perf.mjs, to price one pass
    const tier = TIERS[st.qualityTier] || TIERS.low;
    const q = off ? { ...tier, ambient: tier.ambient && !off.has('ambient'), godRays: tier.godRays && !off.has('shafts') } : tier;
    if (chain.ambient) driveAmbient(chain.ambient, q, state.camera);
    if (chain.shafts) {
      driveSunShafts(chain.shafts, q, st.sunAboveHorizon, state.camera, shaftStrength(skyFrameRef.current.sunDir[1]));
    }
    const held = chain.warm?.hold(st.titleCovering) ?? false;
    if (st.pictureHeld !== held) useGameStore.setState({ pictureHeld: held });
    if (held) return;
    chain.pipeline.render();
    chain.stage?.(); // from the second frame on: the first shows the whole world or nothing
  }, 1);
  return null;
}
