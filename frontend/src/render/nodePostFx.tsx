import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import {
  RenderPipeline, PassNode, RTTNode, Node, BlendMode, type MRTNode, type NodeBuilder, type NodeFrame, type Renderer, type TextureNode, type UniformNode,
  type WebGPURenderer,
} from 'three/webgpu';
import type { Float, Vec2, Vec3, Vec4 } from '../types/nodes.ts';
import {
  Fn, Loop, uniform, vec2, vec3, vec4, float, int, uv, distance, smoothstep, min, mix, clamp, pow, step, select, nodeObject,
  toneMappingExposure, renderOutput, mrt, output as colourOutput, velocity, diffuseColor, normalViewGeometry, packNormalToRGB,
  unpackRGBToNormal, sample, rtt, texture,
} from 'three/tsl';
import GaussianBlurNode from 'three/examples/jsm/tsl/display/GaussianBlurNode.js';
import { smaa } from 'three/examples/jsm/tsl/display/SMAANode.js';
import { steadyTaau } from './steadyTaau.ts';
import * as THREE from 'three';
import { getViewmodel } from './viewmodel.ts';
import type { Grade } from './colourScript.ts';
import { skyFrameRef } from './mood.ts';
import { BLOOM_THRESHOLD } from './hdrGain.ts';
import { BLOOM_BASE, bloomIntensityNow } from './bloomIntensity.ts';
import { SUN_SHAFTS, shaftStrength } from './sunShafts.ts';
import { inTheDark } from '../world/caves/eyeLight.ts';
import { TIERS, type Tier } from './quality.ts';
import { gradeNode, toneCurveNode } from './toneCurve.ts';
import { indirectShare } from './skyLightNode.ts';
import { renderScaleFor, shadedShare } from './pixelBudget.ts';
import { Crowd } from './crowd.ts';
import { pointsShare } from './points.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { AmbientLightNode } from './ambientLight.ts';
import { stageDraws, untilBuilt, type StagedRenderer } from './stagedDraws.ts';
import { realDelta } from '../game/worldClock.ts';
import { markShadowWorldChanged } from './shadowSchedule.ts';
import { handOver } from './behindNodes.ts';
import { registerTestHook } from '../devtest/testBridge.ts';
import { crisp } from './crisp.ts';
import { GlowNode } from './glow.ts';
import { lean, scattered } from './leanColour.ts';

// The post chain for three's WebGPURenderer (`?renderer=webgpu`; docs/superpowers/plans/
// 2026-12-01-webgpu-renderer-plan.md, step 3). GameScene's PostFX is pmndrs postprocessing, which is WebGL only; this is
// the same chain on three's node RenderPipeline, in its order: the hands drawn over the world, a light grade, bloom
// taken from the ungraded frame and added, SMAA, the tone curve (render/toneCurve.ts), the vignette, then sRGB, with the
// sun's shafts screened onto the frame before the grade once a tier has asked for them. Only the WebGPU path imports this module (render/webgpuRenderer.js), so three's node
// build stays out of the boot bundle.

type Viewmodel = ReturnType<typeof getViewmodel>;
type TierRow = (typeof TIERS)[Tier];
/** A number that opens and shuts a pass: above 0 it draws. */
type Gate = UniformNode<'float', number>;

/** VignetteEffect's default technique. Its smoothstep runs from 0.8 down to offset * 0.799, written the way WGSL
 *  defines smoothstep (edges rising): one minus the rising one. */
export function vignetteNode(color: Vec3, offset: Float, darkness: Float) {
  const d = distance(uv(), vec2(0.5)).mul(darkness.add(offset));
  return color.mul(float(1).sub(smoothstep(offset.mul(0.799), float(0.8), d)));
}

/** The world drawn, then the hands over it in the same target and without a clear, as ViewmodelPass does: the hands'
 *  camera squashes them into the front of the depth range, so they cover the world and write the depth. */
export class WorldAndHandsPassNode extends PassNode {
  declare scene: THREE.Scene;
  viewmodel: Viewmodel;
  /** The bodies drawn a kind at a time. */
  crowd: Crowd;
  /** Of its points, how many are shaded: who is near is told by the picture's size, and not by this. */
  share = 1;
  /** How many times the hands have been drawn over the world: once a frame, or they are drawn twice or not at all. */
  handDraws = 0;
  /** The targets the world's transparent surfaces draw under, once the temporal chain splits them from the opaque
   *  ones (setTransparentMRT); null draws the whole world in one go. */
  transparentMRT: MRTNode | null = null;

  constructor(scene: THREE.Scene, camera: THREE.Camera, viewmodel: Viewmodel) {
    super(PassNode.COLOR, scene, camera);
    this.viewmodel = viewmodel;
    this.crowd = new Crowd(scene);
  }

  /** Draw the world's opaque surfaces under the pass's own targets, then its transparent ones under `targets`, into
   *  the same target and against the same depth. Null puts the single draw back. */
  setTransparentMRT(targets: MRTNode | null) {
    this.transparentMRT = targets;
    this.transparent = targets === null;
    return this;
  }

  override updateBefore(frame: NodeFrame): undefined {
    const renderer = frame.renderer!;
    // three works out where everything in a scene stands at the start of every render of it, and this frame renders the
    // world's twice and each shadow map from it. Nothing moves in between, so once is enough.
    const { scene: world } = this;
    const auto = world.matrixWorldAutoUpdate;
    if (auto) world.updateMatrixWorld();
    world.matrixWorldAutoUpdate = false;
    // three brings the camera up to date as it draws, which is too late for who is in its view.
    if (this.camera.parent === null) this.camera.updateMatrixWorld();
    this.crowd.gather(this.camera, renderer.getDrawingBufferSize(_size).height * this.getResolutionScale() / Math.sqrt(this.share));
    const onto = renderer.getRenderTarget(), under = renderer.getMRT(), { opaque, transparent } = renderer;
    try {
      super.updateBefore(frame);
      if (this.transparentMRT !== null) this.drawTransparents(renderer);
    } catch (e) {
      // A draw that throws (a texture whose picture is not here yet) leaves three on the world's four targets, and every
      // later frame's last pass, which writes one colour, would go into them and never to the screen. It leaves three drawing
      // nothing transparent too, the sword's trail and a held orb with it.
      renderer.setRenderTarget(onto);
      renderer.setMRT(under);
      Object.assign(renderer, { opaque, transparent });
      throw e;
    } finally {
      world.matrixWorldAutoUpdate = auto;
    }
    const { hands, scene, camera } = this.viewmodel;
    if (hands.children.length === 0) return;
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

  override dispose() {
    this.crowd.dispose();
    super.dispose();
  }

  /** The world's transparent surfaces, drawn after its opaque ones under the pass's transparent targets. */
  drawTransparents(renderer: Renderer) {
    const was = {
      target: renderer.getRenderTarget(), mrt: renderer.getMRT(), autoClear: renderer.autoClear,
      opaque: renderer.opaque, transparent: renderer.transparent,
      background: this.scene.background, backgroundNode: this.scene.backgroundNode,
    };
    // three r187's Background.update clears colour and depth for a scene whose background is a Color even with autoClear
    // off, which would wipe the opaque world this draw lands on; the sky was already drawn by the opaque one.
    this.scene.background = null;
    this.scene.backgroundNode = null;
    const drawn = handOver(renderer as WebGPURenderer, this.renderTarget);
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
  }
}

/** 1 for a material that writes depth and 0 for one that does not, read from the material each program is built for:
 *  the temporal chain treats a depth-writing transparent surface (the sea) as geometry, and one that writes no depth
 *  (fireflies, rain, cloud) as an overlay TAAU cannot follow. */
export class DepthWriterNode extends Node<'float'> {
  constructor() {
    super('float');
  }

  override setup(builder: NodeBuilder) {
    return float(builder.material?.depthWrite === false ? 0 : 1);
  }
}

/** How much of what lies under it a transparent surface hides: all of it where it writes depth, its own alpha where it is laid over (dust, smoke, mist),
 *  nothing where it only adds light. The ground's crevices are not seen through what covers them: a cloud of dust over grass looked like hay. */
export class CoverNode extends Node<'float'> {
  constructor() {
    super('float');
  }

  override setup(builder: NodeBuilder) {
    const { depthWrite, blending, blendDst } = builder.material ?? {};
    if (depthWrite !== false) return float(1);
    return blending === THREE.AdditiveBlending || (blending === THREE.CustomBlending && blendDst === THREE.OneFactor) ? float(0) : clamp(colourOutput.a, 0, 1);
  }
}

/** How strongly a pixel an overlay covers takes the current frame over TAAU's history: the overlay's own alpha, times
 *  this, clamped to 1. An overlay writes no depth or velocity, so the history under it is the ground's, and an additive
 *  firefly a few pixels wide sits outside the neighbourhood's variance box: resolved, it kept about a twentieth of its
 *  light, and the real-GPU frames lost the fireflies, the rain and the clouds. */
export const REACTIVE_GAIN = 2;

/** The targets the world's transparent surfaces draw under on the temporal chain. Its colour blends as the material
 *  says. Its normal blends by the surface's depth-writer weight, so an overlay leaves the ground's under it for the ambient
 *  pass and the sea writes its own; its albedo, and with it the share the ambient pass may darken, by how much it covers. The velocity target keeps the ground's motion in its colour, which
 *  is all TAAU reads, and carries the reactive mask in its alpha: the overlay's alpha, max-blended, where the chain
 *  shows the current frame (FSR's reactive mask). The mask rides in that alpha, not a target of its own, because a
 *  fifth target would cost 40 bytes a pixel where WebGPU guarantees 32 (maxColorAttachmentBytesPerSample; rgba8unorm
 *  counts 8). */
export function transparentTargets() {
  const geo = new DepthWriterNode();
  const targets = mrt({
    output: colourOutput,
    diffuseColor: vec4(diffuseColor.rgb, new CoverNode()),
    normal: vec4(packNormalToRGB(normalViewGeometry), geo),
    velocity: vec4(0, 0, 0, colourOutput.a.mul(float(1).sub(geo))),
  });
  targets.setBlendMode('normal', new BlendMode(THREE.NormalBlending));
  // The albedo's alpha is the ground's share of sky light, which the sea over it takes away: open water has no crevices.
  const coverShare = new BlendMode(THREE.CustomBlending);
  coverShare.blendSrc = THREE.SrcAlphaFactor;
  coverShare.blendDst = THREE.OneMinusSrcAlphaFactor;
  coverShare.blendEquation = THREE.AddEquation;
  coverShare.blendSrcAlpha = THREE.ZeroFactor;
  coverShare.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
  coverShare.blendEquationAlpha = THREE.AddEquation;
  targets.setBlendMode('diffuseColor', coverShare);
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

// GodRaysEffect's resolution scale: the sun, its blur and the shafts are drawn at half the frame's size.
const SHAFT_SCALE = 0.5;
// GodRays' blur (postprocessing 6.39.6) is a KawaseBlurPass at KernelSize.SMALL, kernels {0, 1, 1}, drawn at the shafts'
// size with taps (k + 0.5) texels of the FULL frame out, since GodRaysEffect.setSize hands it the frame's size. It
// spreads the sun by 2.5 frame texels. three r187's gaussian spreads by (3 + 2 sigma) / 3 texels of its own target, and
// its resolutionScale is of its input, so it runs at the light's size (scale 1) and this sigma lands within 2% of the
// Kawase pass. node-sun-shafts-gates measures both chains.
const SHAFT_BLUR_SIGMA = 0.5;

interface Draws { updateBefore(frame: NodeFrame): boolean | undefined }
/** A node whose render work runs only while `gate` is above 0, as GatedGodRaysEffect skips its passes at night. */
const gated = <B extends new (...args: any[]) => Draws>(Base: B) => class extends Base {
  gate!: Gate;
  override updateBefore(frame: NodeFrame): boolean | undefined {
    return this.gate.value > 0 ? super.updateBefore(frame) : undefined;
  }
};
const GatedRTT = gated(RTTNode);
const GatedBlur = gated(GaussianBlurNode);

const _clear = new THREE.Color(), _size = new THREE.Vector2();

/** The sun alone, drawn from the world's camera onto black, with its own depth, which the light tests against the
 *  world's: GodRaysEffect's light pass. It draws a stand-in that shares the sun's geometry and material, placed where
 *  the sun stands this frame, so the sun itself never leaves the world's scene. */
export class SunPassNode extends PassNode {
  sun: THREE.Mesh;
  gate: Gate;
  stand: THREE.Mesh;

  constructor(sun: THREE.Mesh, camera: THREE.Camera, gate: Gate) {
    super(PassNode.COLOR, new THREE.Scene(), camera);
    this.sun = sun;
    this.gate = gate;
    this.stand = new THREE.Mesh(sun.geometry, sun.material);
    this.stand.matrixAutoUpdate = false;
    this.stand.frustumCulled = false;
    this.scene.add(this.stand);
    this.setResolutionScale(SHAFT_SCALE);
  }

  override updateBefore(frame: NodeFrame): undefined {
    if (this.gate.value <= 0) return;
    const { sun, stand } = this;
    sun.updateWorldMatrix(true, false);
    stand.matrix.copy(sun.matrixWorld);
    stand.visible = sun.visible;
    const renderer = frame.renderer!;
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
export function screenBlendNode(dst: Vec3, src: Vec3, opacity: Float) {
  return mix(dst, dst.add(src).sub(min(dst.mul(src), vec3(1))), opacity);
}

/** GodRaysMaterial: `samples` steps from each texel toward the sun, each `decay` times the last, summed and clamped. */
export function sunShaftsNode(map: TextureNode, sunUv: Vec2, samples: UniformNode<'int', number>) {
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
export function buildSunShafts(world: WorldAndHandsPassNode, sun: THREE.Mesh, camera: THREE.Camera) {
  const u = {
    on: uniform(0).setName('shaftsOn'),
    samples: uniform(60, 'int').setName('shaftSamples'),
    sunUv: uniform(new THREE.Vector2(0.5, 0.5)).setName('sunUv'),
  };
  const sunPass = new SunPassNode(sun, camera, u.on);
  const shown = sunPass.getTextureNode('output').rgb.mul(step(sunPass.getTextureNode('depth').r, world.getTextureNode('depth').r));
  const light = new GatedRTT(nodeObject(vec4(shown, 1)), null, null, { resolutionScale: SHAFT_SCALE, depthBuffer: false });
  light.gate = u.on;
  const blur = new GatedBlur(light, null, SHAFT_BLUR_SIGMA, { resolutionScale: 1 });
  blur.gate = u.on;
  const rays = new GatedRTT(nodeObject(sunShaftsNode(blur.getTextureNode(), u.sunUv, u.samples)), null, null, { resolutionScale: SHAFT_SCALE, depthBuffer: false });
  rays.gate = u.on;
  return { sunPass, light, blur, rays, uniforms: u };
}

const _sunAt = new THREE.Vector3();
const clampUv = (v: number) => Math.min(Math.max(v, -1), 2);

/** Where the sun stands on screen, in the chain's uvs (y runs down, as three lays out its quad: getScreenPosition),
 *  clamped to [-1, 2] as GodRaysEffect clamps it. */
export function sunScreenUv(sun: THREE.Mesh, camera: THREE.Camera, out: THREE.Vector2) {
  sun.updateWorldMatrix(true, false);
  _sunAt.setFromMatrixPosition(sun.matrixWorld).project(camera);
  return out.set(clampUv((_sunAt.x + 1) / 2), clampUv(1 - (_sunAt.y + 1) / 2));
}

/** One frame of PostTierDriver for the shafts: on when the tier casts them and the sun is up, at the tier's samples,
 *  blending at `strength` (sunShafts.js shaftStrength), as GameScene's GodRays blends at its opacity. */
export function driveSunShafts(shafts: ReturnType<typeof buildSunShafts>, q: Pick<TierRow, 'godRays' | 'godRaySamples'>, sunAboveHorizon: boolean, camera: THREE.Camera, strength = 1) {
  const u = shafts.uniforms;
  u.on.value = q.godRays && sunAboveHorizon ? strength : 0;
  if (q.godRaySamples > 0) u.samples.value = q.godRaySamples;
  shafts.sunPass.camera = camera;
  if (u.on.value > 0) sunScreenUv(shafts.sunPass.sun, camera, u.sunUv.value);
}

/** The share of the frame's size the soft ambient light (ambientLight.ts) is worked out at. The temporal AA that follows takes its noise away. */
export const AMBIENT_SCALE = 0.5;
/** One frame of the tier for the ambient pass: on where the tier asks for it, from this frame's camera. */
export function driveAmbient(ambient: { on: Gate; pass: Pick<AmbientLightNode, 'follow'> }, q: Pick<TierRow, 'ambient'>, camera: THREE.Camera) {
  ambient.on.value = q.ambient ? 1 : 0;
  ambient.pass.follow(camera as THREE.PerspectiveCamera);
}

/** The chain's live values: what GameScene's PostFX drivers write onto pmndrs' effects. */
export function makeNodePostUniforms() {
  return {
    saturation: uniform(0.3).setName('saturation'),
    contrast: uniform(0.06).setName('contrast'),
    // How deep the ambient pass's occlusion goes, and how much of its bounce is laid on.
    occlusion: uniform(1).setName('occlusion'),
    bounce: uniform(1).setName('bounce'),
    vignetteOffset: uniform(0.45).setName('vignetteOffset'),
    vignetteDarkness: uniform(0.28).setName('vignetteDarkness'),
  };
}

/** PURE apart from the nodes it makes. The chain's output node and the nodes the drivers write. With `sun`, the sun's
 *  shafts are screened onto the frame before the grade, where GameScene's GodRays sits. With `temporal`, the frame is
 *  anti-aliased and upscaled over time (three's TAAU: a jittered camera, the world's velocity and depth, a clamped
 *  history, resolved at the canvas's size from a world drawn at applyRenderScale's) before anything reads it, in place of
 *  SMAA after the grade: edges, foliage and far terrain stop crawling as the view moves, which a one-frame filter cannot
 *  do, and the canvas can draw sharper than the world is shaded. */
export function buildNodePostChain(
  scene: THREE.Scene, camera: THREE.PerspectiveCamera, viewmodel: Viewmodel = getViewmodel(), sun: THREE.Mesh | null = null,
  { temporal = false, ambient: withAmbient = temporal }: { temporal?: boolean; ambient?: boolean } = {},
) {
  const u = makeNodePostUniforms();
  const world = new WorldAndHandsPassNode(scene, camera, viewmodel);
  let beauty: Vec4 = world.getTextureNode('output') as Node as Vec4;
  let ambient: { pass: AmbientLightNode; on: Gate; frame: Vec4; input: RTTNode } | null = null;
  if (temporal && !withAmbient) world.setMRT(mrt({ output: colourOutput, velocity: velocityTarget() }));
  if (temporal && withAmbient) {
    world.setMRT(mrt({ output: colourOutput, diffuseColor: vec4(diffuseColor.rgb, indirectShare), normal: packNormalToRGB(normalViewGeometry), velocity: velocityTarget() }));
    // Eight bits a channel are enough for an albedo and a packed normal, and halve what the pass reads.
    world.getTexture('diffuseColor').type = THREE.UnsignedByteType;
    world.getTexture('normal').type = THREE.UnsignedByteType;
    const normal = world.getTextureNode('normal');
    const on = uniform(0).setName('ambientOn');
    const pass = new AmbientLightNode(beauty, world.getTextureNode('depth'), sample((at) => unpackRGBToNormal(normal.sample(at))), camera, on);
    // The occlusion takes light only from what the sky gave (render/skyLightNode.ts indirectShare, in the albedo's alpha):
    // the sun is not dimmed by a crevice it shines straight into. The bounce is tinted by the surface it lands on.
    const surface = world.getTextureNode('diffuseColor');
    const open = mix(float(1), pow(pass.getAONode().r, u.occlusion), surface.a);
    const lit = beauty.rgb.mul(open).add(surface.rgb.mul(pass.getGINode().rgb).mul(u.bounce));
    beauty = vec4(select(on.greaterThan(0), lit, beauty.rgb), 1);
    // TAAU jitters the camera by a pixel of its input's render target, so the ambient-lit frame gets a target of its
    // own, scaled with the world pass (applyRenderScale), where convertToTexture's would follow the canvas.
    ambient = { pass, on, frame: beauty, input: rtt(vec4(scattered(beauty.rgb), 1), null, null, { depthBuffer: false }) };
    lean(ambient.input.value); // nothing is blended into this one, as smoke and spells are into the world's
    beauty = texture(ambient.input.value) as Node as Vec4; // drawn by the time anything below reads it: TAAU asks for it
  }
  let resolved = null;
  let frame = beauty, clear: Vec3 = beauty.rgb;
  const crispness = temporal ? uniform(0) : null;
  if (temporal) {
    world.setTransparentMRT(transparentTargets());
    resolved = steadyTaau(ambient ? ambient.input : beauty, world.getTextureNode('depth'), world.getTextureNode('velocity'), camera);
    // Where an overlay was drawn, the current frame; elsewhere the resolved one.
    const reactive = min(world.getTextureNode('velocity').a.mul(REACTIVE_GAIN), 1);
    frame = vec4(mix(resolved.getTextureNode().rgb, beauty.rgb, reactive), 1);
    clear = crispness ? mix(crisp(resolved.getTextureNode(), crispness), beauty.rgb, reactive) : frame.rgb;
  }
  const shafts = sun ? buildSunShafts(world, sun, camera) : null;
  const lit = shafts ? screenBlendNode(clear, shafts.rays.rgb, shafts.uniforms.on) : clear;
  const graded = gradeNode(lit, u.saturation, u.contrast);
  // pmndrs' Bloom reads the pass's input, the frame before the grade, and its composite adds onto the graded colour.
  const glow = new GlowNode(frame, BLOOM_BASE, BLOOM_THRESHOLD);
  const composed = vec4(graded.add((glow as unknown as Vec4).rgb.mul(glow.shown)), 1);
  const mapped = toneCurveNode((resolved ? composed : smaa(composed) as Node as Vec4).rgb.mul(toneMappingExposure as Node as Float));
  const output = renderOutput(vec4(vignetteNode(mapped, u.vignetteOffset, u.vignetteDarkness), 1), THREE.NoToneMapping, THREE.SRGBColorSpace);
  return { output, composed, world, bloom: glow, shafts, uniforms: u, temporal: resolved, ambient, crispness };
}

export type PostChain = ReturnType<typeof buildNodePostChain>;

/** How much crisper for each part of the size that is rebuilt (crisp.ts). */
const CRISP = 0.75;

/** The share of the canvas's size the world is shaded at (render/pixelBudget.js renderScaleFor), and with it the
 *  ambient-lit frame and the ambient pass, so TAAU rebuilds the frame at the canvas's size from fewer shaded pixels.
 *  Only a chain with TAAU can rebuild it: any other stays whole. */
export function applyRenderScale(chain: Pick<PostChain, 'temporal' | 'world' | 'ambient'>, scale: number) {
  const s = chain.temporal ? scale : 1;
  if (chain.world.getResolutionScale() !== s) chain.world.setResolutionScale(s);
  if (!chain.ambient) return;
  if (chain.ambient.input.getResolutionScale() !== s) chain.ambient.input.setResolutionScale(s);
  chain.ambient.pass.resolutionScale = AMBIENT_SCALE * s;
}

/** PURE. One frame of the drivers: the grade from the published sky frame, and the bloom's intensity, which is given
 *  last frame's and returns this frame's. */
export function driveNodePost(chain: Pick<PostChain, 'uniforms' | 'bloom'>, grade: Grade, bloomIntensity: (last: number) => number) {
  const u = chain.uniforms;
  u.saturation.value = grade.saturation;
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
export function readNodePostFx(chain: PostChain | null, gl: { info: { memory: { textures: number; programs?: number } } }, builds = nodePostBuilds) {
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
export function readNodeComposerSize(chain: PostChain | null, gl: Pick<THREE.WebGLRenderer, 'domElement' | 'getPixelRatio'>, win: Pick<Window, 'innerWidth' | 'innerHeight' | 'devicePixelRatio'>) {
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
export function disposeChain({ pipeline, world, temporal, ambient, bloom: glow, shafts }: PostChain & { pipeline: RenderPipeline }) {
  const nodes: ({ dispose(): void } | null | undefined)[] = [temporal, ambient?.input, ambient?.pass, glow, shafts?.rays, shafts?.blur, shafts?.light, shafts?.sunPass, world];
  for (const node of nodes) node?.dispose();
  pipeline.dispose();
}

/** GameScene mounts this in place of PostFX under the WebGPU renderer, with PostFX's props: the sun mesh, and whether a
 *  tier has yet asked for its shafts, or for the ambient light. The chain is built again, once each, when a tier first
 *  does: on that step the tier's lights rebuild the world's shaders anyway. */
export function NodePostFX({ sunMesh = null, withGodRays = false, withAmbient = false, budgetDpr = null }: { sunMesh?: THREE.Mesh | null; withGodRays?: boolean; withAmbient?: boolean; budgetDpr?: number | null }) {
  if (withGodRays && !sunMesh) return null; // the sun mounts with the world; a chain made before it would be made again
  const sun = withGodRays ? sunMesh : null;
  return <NodePostChain key={`${sun ? sun.uuid : 'no-shafts'}${withAmbient ? '-ambient' : ''}`} sun={sun} withAmbient={withAmbient} budgetDpr={budgetDpr} />;
}

/** What the first picture waits for, by name: the land and what is over and under it, and the player's hands,
 *  though not the block in one: that is two programs of its own. All else joins in the frames after
 *  it. Asked for with the rest, on a cold card these stood in line behind the grass and every lantern: twice the wait. */
const FIRST = new Set(['sky', 'sunlight', 'land', 'water', 'far-land', 'far-land-edge', 'far-trees', 'forest', 'viewmodel']);
function comesFirst(object: object) {
  for (let o: THREE.Object3D | null = object as THREE.Object3D; o; o = o.parent) if (FIRST.has(o.name)) return true; else if (o.name === 'held-block') return false;
  return false;
}
/** Milliseconds a frame behind the title may build for, and how often one is drawn all the same. */
const WARM_MS = 10, UNSEEN_MS = 500;
/** Frames after the land stands before what is seen from there is asked for: the player is put on it, and the camera follows. */
const STANDS = 3;

/** The materials of the chain's own full-screen passes, some of them made as their pass is first drawn. TAAU's seed is left out: it is drawn once, when the size changes. */
function quadMaterials({ temporal, ambient, bloom: glow, shafts, world, pipeline }: PostChain & { pipeline: RenderPipeline }) {
  const found = new Set<object>();
  for (const node of [temporal, ambient?.input, ambient?.pass, glow, shafts?.rays, shafts?.blur, shafts?.light, shafts?.sunPass, world, pipeline]) {
    for (const held of Object.values(node ?? {}).flat() as ({ isMaterial?: boolean; isQuadMesh?: boolean; material?: THREE.Material; name?: string } | null | undefined)[]) {
      const material = held?.isMaterial ? held : held?.isQuadMesh ? held.material : null;
      if (material && material.name !== 'TAAU.seed') found.add(material);
    }
  }
  return found;
}

type StagedChain = PostChain & { pipeline: RenderPipeline; stage: ReturnType<typeof stageDraws> | null; built: (() => boolean) | null; gone: boolean; again: boolean; warmed: boolean; stood: number };
/** Builds some of what the picture waits for, and goes on between frames until nothing does. */
function warm(chain: StagedChain, gl: WebGPURenderer) {
  const { stage, built, pipeline } = chain;
  if (chain.gone || !stage || !built) return;
  let quads = quadMaterials(chain);
  const first = !useGameStore.getState().worldDrawn;
  chain.bloom.held = first;
  stage.warm(WARM_MS, { has: (m) => quads.has(m) || (quads = quadMaterials(chain)).has(m) }, first ? comesFirst : undefined);
  pipeline.render();
  chain.warmed = true;
  const left = stage.waiting().size > 0;
  markShadowWorldChanged(); // a shadow map draws nothing it is not due to, and this frame's drew nothing at all
  if (!useGameStore.getState().worldDrawn && chain.stood > STANDS && built()) { useGameStore.setState({ worldDrawn: true }); stage.play(late(chain)); return; }
  if (!left || chain.again) return;
  chain.again = true;
  setTimeout(() => {
    chain.again = false;
    const { worldDrawn, titleCovering } = useGameStore.getState();
    if (worldDrawn && !titleCovering) return;
    (gl as unknown as { _nodes: { nodeFrame: { update(): void } } })._nodes.nodeFrame.update(); // a pass draws once for each of these
    warm(chain, gl);
  }, 0);
}

/** Seconds the glow takes to come in. The first picture does not wait for its six programs, a quarter of what it used to. */
const GLOW_IN = 0.6;
/** Its passes, while they may still come late: once it shows, a frame without it would be a blink. */
const late = ({ bloom: { shown, materials } }: StagedChain) => (shown.value < 1 ? new Set<object>(materials) : undefined);
/** After a frame of play, before the next begins: more of the glow, once all its passes are built. */
function showGlow(chain: StagedChain, delta: number) {
  const { shown, materials } = chain.bloom;
  if (shown.value >= 1) return;
  const waiting = chain.stage!.waiting();
  if (!materials.some((m) => waiting.has(m))) shown.value = Math.min(1, shown.value + delta / GLOW_IN);
}

/** The chain, built once per mount; it renders the frame (priority 1). */
function NodePostChain({ sun, withAmbient, budgetDpr }: { sun: THREE.Mesh | null; withAmbient: boolean; budgetDpr: number | null }) {
  const get = useThree((s) => s.get);
  // Read by the frame loop through a ref, never as React state (Game-Loop Isolation).
  const budget = useRef(budgetDpr);
  budget.current = budgetDpr;
  const whole = useRef(-Infinity);
  const [chain] = useState(() => {
    const { gl: canvas, scene, camera } = get();
    // This chain mounts only where R3F's canvas holds three's WebGPURenderer.
    const gl = canvas as unknown as WebGPURenderer;
    // Temporal AA only where WebGPU itself draws: on three's WebGL 2 backend (the `?renderer=webgpu` flag on a browser
    // with no adapter, and CI's software GL at a frame a second) the history would trail whole seconds behind the view.
    // The ambient pass writes its bounce to an 11-11-10 float target, which an adapter has to offer as renderable.
    const temporal = (gl.backend as { isWebGPUBackend?: boolean } | undefined)?.isWebGPUBackend === true;
    const c = buildNodePostChain(scene, camera as THREE.PerspectiveCamera, getViewmodel(), sun, {
      temporal, ambient: withAmbient && temporal && gl.hasFeature('rg11b10ufloat-renderable'),
    });
    nodePostBuilds.bloom += 1;
    if (c.shafts) nodePostBuilds.godRays += 1;
    const pipeline = new RenderPipeline(gl, c.output);
    pipeline.outputColorTransform = false;
    // A chain that takes over in play builds all its passes in its first frame.
    if (useGameStore.getState().worldDrawn && !useGameStore.getState().titleCovering) c.bloom.shown.value = 1;
    const three = canvas as unknown as Partial<StagedRenderer>; // the tests' stand-ins have nothing to build ahead
    const stage = three._renderObjectDirect ? stageDraws(three as StagedRenderer, [scene, c.world.viewmodel.scene]) : null;
    return { ...c, pipeline, stage, built: stage && untilBuilt(stage.waiting), gone: false, again: false, warmed: false, stood: 0 };
  });
  const tier = useGameStore((s) => s.qualityTier);
  // What the picture waits for is asked anew: another chain has targets of its own, another tier other lights.
  useLayoutEffect(() => {
    chain.built = chain.stage && untilBuilt(chain.stage.waiting);
    if (!useGameStore.getState().gameStarted) useGameStore.setState({ worldDrawn: !chain.stage });
  }, [chain, tier]);
  useEffect(() => { chain.gone = false; return () => { chain.gone = true; disposeChain(chain); }; }, [chain]);
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    // DEV-only: the specs' reads (tests/e2e/quality-tiers, gl-churn, smoke), from this chain.
    registerTestHook('readPostFx', () => readNodePostFx(chain, get().gl));
    registerTestHook('readComposerSize', () => readNodeComposerSize(chain, get().gl, window));
  }, [chain, get]);
  useFrame((state, delta) => {
    // The scene's camera as R3F's own render reads it, each frame.
    chain.world.camera = state.camera;
    if (chain.temporal) chain.temporal.camera = state.camera;
    // The world is shaded at the tier's pixel budget whatever the canvas draws (GameScene's upscaled dpr).
    const full = budget.current ? renderScaleFor(budget.current, state.viewport.dpr) : 1, { width, height } = state.gl.domElement;
    const share = pointsShare() ?? shadedShare(width * height * full * full) * useGameStore.getState().pointsEased, scale = full * Math.sqrt(share);
    applyRenderScale(chain, scale);
    chain.world.share = share;
    if (chain.crispness) chain.crispness.value = (1 - scale) * CRISP;
    driveNodePost(chain, skyFrameRef.current.grade, bloomIntensityNow);
    const st = useGameStore.getState();
    const off = window.__craftyPasses; // scripts/perf/play-perf.mjs and the speed test, to price one pass
    const tier = TIERS[st.qualityTier];
    const q = off ? { ...tier, ambient: tier.ambient && !off.has('ambient'), godRays: tier.godRays && !off.has('shafts') } : tier;
    if (chain.ambient) driveAmbient(chain.ambient, q, state.camera);
    if (chain.shafts) {
      driveSunShafts(chain.shafts, q, st.sunAboveHorizon, state.camera, shaftStrength(skyFrameRef.current.sunDir[1]) * (1 - inTheDark()));
    }
    chain.bloom.updateBeforeType = off?.has('glow') ? 'none' : 'frame';
    if (!chain.stage) { chain.bloom.shown.value = 1; chain.pipeline.render(); return; }
    if (st.worldDrawn && !st.titleCovering) {
      if (chain.warmed) chain.stage.play(late(chain));
      chain.warmed = chain.bloom.held = false;
      chain.pipeline.render();
      showGlow(chain, realDelta(delta));
      chain.stage.play(late(chain)); // from the second frame on: a new chain's first shows the whole world or nothing
      return;
    }
    // What is seen is asked for once the player stands where the save left them.
    chain.stood = st.isSpawnChunkLoaded && !st.resumeSpawn ? chain.stood + 1 : 0;
    // Nobody sees this frame. One drawn whole now and then sends the card what has changed since, so the first of play need not.
    const now = performance.now();
    if (st.worldDrawn && chain.stage.waiting().size === 0 && now - whole.current > UNSEEN_MS) { whole.current = now; chain.bloom.held = false; chain.stage.play(late(chain)); chain.pipeline.render(); showGlow(chain, GLOW_IN); chain.warmed = false; }
    else warm(chain, get().gl as unknown as WebGPURenderer);
  }, 1);
  return null;
}
