import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import {
  RenderPipeline, PassNode, RTTNode, Node, BlendMode, type MRTNode, type NodeBuilder, type NodeFrame, type Renderer, type TextureNode, type UniformNode,
  type WebGPURenderer,
} from 'three/webgpu';
import type { Float, Vec2, Vec3, Vec4 } from '../types/nodes.ts';
import {
  Fn, Loop, uniform, vec2, vec3, vec4, float, int, uv, distance, smoothstep, max, min, mix, clamp, pow, step, select, nodeObject,
  toneMappingExposure, renderOutput, mrt, output as colourOutput, velocity, diffuseColor, normalViewGeometry, packNormalToRGB,
  unpackRGBToNormal, sample, rtt, texture,
} from 'three/tsl';
import GaussianBlurNode from 'three/examples/jsm/tsl/display/GaussianBlurNode.js';
import { steadyTaau } from './steadyTaau.ts';
import * as THREE from 'three';
import { getViewmodel } from './viewmodel.ts';
import type { Grade } from './colourScript.ts';
import { skyFrameRef } from './mood.ts';
import { BLOOM_THRESHOLD } from './hdrGain.ts';
import { BLOOM_BASE, bloomIntensityNow } from './bloomIntensity.ts';
import { SUN_SHAFTS, shaftStrength } from './sunShafts.ts';
import { inTheDark } from '../world/caves/eyeLight.ts';
import { SEA_LEVEL } from '../world/oceanProfile.ts';
import { TIERS, type Tier } from './quality.ts';
import { colourless, driveColourless } from './colourless.ts';
import { burnt, driveEmber } from './emberLand.ts';
import { driveWave, waved } from './goldWave.ts';
import { GameMethods } from '../GameMethods.ts';
import { gradeNode, toneCurveNode } from './toneCurve.ts';
import { indirectShare } from './skyLightNode.ts';
import { renderScaleFor, shadedShare } from './pixelBudget.ts';
import { Crowd } from './crowd.ts';
import { pointsShare } from './points.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { AmbientLightNode } from './ambientLight.ts';
import { AirLightNode, airThick, roofed } from './airLight.ts';
import { treesOver } from '../world/roofOver.ts';
import { crowns } from './sward/crowns.ts';
import { isHouse, villageToCome } from './firstVillage.ts';
import { onGraphicsBack } from './graphicsBack.ts';
import { allNew, isAllNew } from '../utils/turns.ts';
import { drawWhole } from './afterThrow.ts';
import { stageDraws, untilBuilt, type Passes, type StagedRenderer } from './stagedDraws.ts';
import { realDelta, worldDelta } from '../game/worldClock.ts';
import { lawHere } from '../world/climate.ts';
import { markShadowWorldChanged } from './shadowSchedule.ts';
import { handOver } from './behindNodes.ts';
import { registerTestHook } from '../devtest/testBridge.ts';
import { crisp } from './crisp.ts';
import { OneWalk, settle } from './oneWalk.ts';
import { GlowNode } from './glow.ts';
import { lean, scattered } from './leanColour.ts';

// The post chain, on three's node RenderPipeline, in its order: the hands drawn over the world, a light grade, bloom
// taken from the ungraded frame and added, the tone curve (render/toneCurve.ts), the vignette, then sRGB, with the
// sun's shafts screened onto the frame before the grade once a tier has asked for them.

/** Mounted with the Canvas: nothing but the chain draws to it. Where no frame callback has taken the frame, R3F draws the scene itself: dark, since
 *  only the chain maps its colours to a screen's, and every shader built at once for a picture nobody sees. */
export function ChainDrawsAlone() {
  useFrame(() => {}, 1);
  return null;
}

type Viewmodel = ReturnType<typeof getViewmodel>;
type TierRow = (typeof TIERS)[Tier];
/** A number that opens and shuts a pass: above 0 it draws. */
type Gate = UniformNode<'float', number>;

/** Dark corners. Its smoothstep runs from 0.8 down to offset * 0.799, written the way WGSL
 *  defines smoothstep (edges rising): one minus the rising one. */
export function vignetteNode(color: Vec3, offset: Float, darkness: Float) {
  const d = distance(uv(), vec2(0.5)).mul(darkness.add(offset));
  return color.mul(float(1).sub(smoothstep(offset.mul(0.799), float(0.8), d)));
}

/** The world drawn, then the hands over it in the same target and without a clear: the hands'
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
  /** The targets the world's transparent surfaces draw under, once the chain splits them from the opaque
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
    if (auto) settle(world);
    world.matrixWorldAutoUpdate = false;
    // three brings the camera up to date as it draws, which is too late for who is in its view.
    if (this.camera.parent === null) this.camera.updateMatrixWorld();
    this.crowd.gather(this.camera, renderer.getDrawingBufferSize(_size).height * this.getResolutionScale() / Math.sqrt(this.share));
    const onto = renderer.getRenderTarget(), under = renderer.getMRT(), { opaque, transparent } = renderer;
    const walk = renderer.drawingPipeline instanceof OneWalk ? renderer.drawingPipeline : null; // a test's own renderer has none
    walk?.open(world);
    try {
      super.updateBefore(frame);
      walk?.again();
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
      walk?.close();
      world.matrixWorldAutoUpdate = auto;
    }
    const { hands, scene, camera } = this.viewmodel;
    if (hands.children.length === 0) return;
    const target = renderer.getRenderTarget();
    const autoClear = renderer.autoClear;
    const mrtBefore = renderer.getMRT();
    renderer.setRenderTarget(this.renderTarget);
    renderer.autoClear = false;
    // The world's target has a velocity attachment too, and the hands write it as the world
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
 *  the chain treats a depth-writing transparent surface (the sea) as geometry, and one that writes no depth
 *  (fireflies, rain, cloud) as an overlay TAAU cannot follow. */
export class DepthWriterNode extends Node<'float'> {
  constructor() {
    super('float');
  }

  override setup(builder: NodeBuilder) {
    return float(builder.material?.depthWrite === false ? 0 : 1);
  }
}

/** From how much light a glow is all there, in the picture's own measure. */
const GLOWS = 0.2;
const addsLight = (m: { blending?: THREE.Blending; blendDst?: number } | null | undefined) => m?.blending === THREE.AdditiveBlending || (m?.blending === THREE.CustomBlending && m.blendDst === THREE.OneFactor);
/** 0 for an overlay that hardly moves and says so (`userData.still`: the sea of mist), and 1 for every other: what is seen through one keeps its history.
 *  One that only adds light is there as far as it adds any: the dark corners of a glow's square left a square of restless grass round it. */
export class LivelyNode extends Node<'float'> {
  constructor() {
    super('float');
  }

  override setup(builder: NodeBuilder) {
    const { material } = builder;
    if (material?.userData.still) return float(0);
    return addsLight(material) ? clamp(max(max(colourOutput.r, colourOutput.g), colourOutput.b).div(GLOWS), 0, 1).pow(2) : float(1);
  }
}

/** How much of what lies under it a transparent surface hides: all of it where it writes depth, its own alpha where it is laid over (dust, smoke, mist),
 *  nothing where it only adds light. The ground's crevices are not seen through what covers them: a cloud of dust over grass looked like hay. */
export class CoverNode extends Node<'float'> {
  constructor() {
    super('float');
  }

  override setup(builder: NodeBuilder) {
    if (builder.material?.depthWrite !== false) return float(1);
    return addsLight(builder.material) ? float(0) : clamp(colourOutput.a, 0, 1);
  }
}

/** How strongly a pixel an overlay covers takes the current frame over TAAU's history: the overlay's own alpha, times
 *  this, clamped to 1. An overlay writes no depth or velocity, so the history under it is the ground's, and an additive
 *  firefly a few pixels wide sits outside the neighbourhood's variance box: resolved, it kept about a twentieth of its
 *  light, and the real-GPU frames lost the fireflies, the rain and the clouds. */
export const REACTIVE_GAIN = 2;

/** The targets the world's transparent surfaces draw under. Its colour blends as the material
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
    velocity: vec4(0, 0, 0, colourOutput.a.mul(float(1).sub(geo)).mul(new LivelyNode())),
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

/** The world's velocity: the motion in x and y, and the reactive mask's 0 in the alpha that
 *  every opaque surface (and the hands) clears to. */
const velocityTarget = () => vec4(velocity, float(0), float(0));

// The sun, its blur and the shafts are drawn at half the frame's size.
const SHAFT_SCALE = 0.5;
// three's gaussian spreads by (3 + 2 sigma) / 3 texels of its own target, and its resolutionScale is of its input, so it runs at the light's size
// (scale 1); this sigma spreads the sun by 2.5 of the frame's texels.
const SHAFT_BLUR_SIGMA = 0.5;

interface Draws { updateBefore(frame: NodeFrame): boolean | undefined }
/** A node whose render work runs only while `gate` is above 0: no shafts at night, nor while the sun is out of the picture. */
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
 *  world's: the shafts' light. It draws a stand-in that shares the sun's geometry and material, placed where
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

/** A screen blend at `opacity`: dst + src - min(dst * src, 1), mixed over dst. */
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

/** The sun's shafts: the sun where nothing nearer stands, blurred, cast toward the viewer. `on` is its gate. */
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
  return { sunPass, light, blur, rays, uniforms: u, /** This tier casts them at this hour, whichever way the eye looks. */ casts: false, /** How much of them is laid on: none until their five programs are there (showShafts). */ shown: 0 };
}

type Shafts = ReturnType<typeof buildSunShafts>;

const _sunAt = new THREE.Vector3();
const clampUv = (v: number) => Math.min(Math.max(v, -1), 2);

/** Where the sun stands on screen, in the chain's uvs (y runs down, as three lays out its quad: getScreenPosition),
 *  clamped to [-1, 2]. */
export function sunScreenUv(sun: THREE.Mesh, camera: THREE.Camera, out: THREE.Vector2) {
  sun.updateWorldMatrix(true, false);
  _sunAt.setFromMatrixPosition(sun.matrixWorld).project(camera);
  return out.set(clampUv((_sunAt.x + 1) / 2), clampUv(1 - (_sunAt.y + 1) / 2));
}

const _view = new THREE.Matrix4(), _frustum = new THREE.Frustum(), _face = new THREE.Sphere();
/** The sun's face is taken this much larger than it is, so that the passes run from before the first of its points is in the picture. */
const FACE = 1.15;
function inPicture(sun: THREE.Mesh, camera: THREE.Camera) {
  if (sun.geometry.boundingSphere === null) sun.geometry.computeBoundingSphere();
  sun.updateWorldMatrix(true, false);
  _face.copy(sun.geometry.boundingSphere!).applyMatrix4(sun.matrixWorld).radius *= FACE;
  return _frustum.setFromProjectionMatrix(_view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth).intersectsSphere(_face);
}

/** One frame of the shafts: on when the tier casts them, the sun is up and its face is in the picture, at the tier's samples, blending at `strength`
 *  (sunShafts.ts shaftStrength). They are cast from the face as the camera draws it: out of the picture it is black, and five passes with sixty reads a point laid
 *  black over the frame in two ways of three that a player can turn. Nothing steps as it comes in: its first points are next to no light. `anyway` draws them
 *  wherever it is, for their programs to be built. */
export function driveSunShafts(shafts: Shafts, q: Pick<TierRow, 'godRays' | 'godRaySamples'>, camera: THREE.Camera, strength = 1, anyway = false) {
  const u = shafts.uniforms;
  shafts.casts = q.godRays && strength > 0;
  camera.updateWorldMatrix(true, false); // three does it as it draws the world, which is too late to say what is in its view
  u.on.value = shafts.casts && (anyway || inPicture(shafts.sunPass.sun, camera)) ? strength : 0;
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

/** A beam is soft: a little over a third of the soft light's points hold it. */
const AIR_SCALE = 0.6;
/** Where nothing else is worked out at half the size, the light on the air is, and is laid over the finished picture (airLight.ts). */
const AIR_ALONE = 0.5;
/** How bright air with the light on it is, a share of that light. */
const AIR_LIT = 0.3;
/** And by moonlight so much of that: as thick as by day it lay on a dark rock thirty metres off like milk. */
const MOONLIT = 0.45;
/** The light on the air (airLight.ts), its gate and its colour. */
function airOf(world: WorldAndHandsPassNode, camera: THREE.PerspectiveCamera, still: boolean) {
  const on = uniform(0).setName('airOn'), colour = uniform(new THREE.Color());
  return { on, colour: colour as unknown as Vec3 & { value: THREE.Color }, pass: new AirLightNode(world.getTextureNode('depth') as TextureNode, camera, on, still) };
}
/** One frame of it: how thick the air is, by the hour and by what stands round the eye (airThick). */
export function driveAir({ on, colour, pass }: ReturnType<typeof airOf>, thick: number, camera: THREE.Camera, shafts = 0, seconds = 1) {
  const { keyColor, keyIntensity, keyDir, keyIsMoon } = skyFrameRef.current;
  on.value = thick > 0.02 ? thick : 0;
  colour.value.copy(keyColor).multiplyScalar(keyIntensity * AIR_LIT);
  pass.follow(camera as THREE.PerspectiveCamera, keyDir, colour.value, keyIsMoon, shafts, seconds);
  if (keyIsMoon) colour.value.multiplyScalar(MOONLIT); // (its beams keep theirs)
}

/** The chain's live values. */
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
 *  shafts are screened onto the frame before the grade. The frame is anti-aliased and upscaled over time (three's TAAU: a
 *  jittered camera, the world's velocity and depth, a clamped history, resolved at the canvas's size from a world drawn at
 *  applyRenderScale's) before anything reads it: edges, foliage and far terrain do not crawl as the view moves, and the
 *  canvas can draw sharper than the world is shaded. */
export function buildNodePostChain(
  scene: THREE.Scene, camera: THREE.PerspectiveCamera, viewmodel: Viewmodel = getViewmodel(), sun: THREE.Mesh | null = null,
  { ambient: withAmbient = true }: { ambient?: boolean } = {},
) {
  const u = makeNodePostUniforms();
  const world = new WorldAndHandsPassNode(scene, camera, viewmodel);
  let beauty: Vec4 = world.getTextureNode('output') as Node as Vec4;
  let ambient: { pass: AmbientLightNode; on: Gate; frame: Vec4; input: RTTNode } | null = null;
  const air = airOf(world, camera, !withAmbient);
  if (!withAmbient) world.setMRT(mrt({ output: colourOutput, velocity: velocityTarget() }));
  else {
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
    beauty = vec4(air.pass.on(select(on.greaterThan(0), lit, beauty.rgb), air.colour), 1);
    // TAAU jitters the camera by a pixel of its input's render target, so the ambient-lit frame gets a target of its
    // own, scaled with the world pass (applyRenderScale), where convertToTexture's would follow the canvas.
    ambient = { pass, on, frame: beauty, input: rtt(vec4(scattered(beauty.rgb), 1), null, null, { depthBuffer: false }) };
    lean(ambient.input.value); // nothing is blended into this one, as smoke and spells are into the world's
    beauty = texture(ambient.input.value) as Node as Vec4; // drawn by the time anything below reads it: TAAU asks for it
  }
  const crispness = uniform(0);
  world.setTransparentMRT(transparentTargets());
  const resolved = steadyTaau(ambient ? ambient.input : beauty, world.getTextureNode('depth'), world.getTextureNode('velocity'), camera);
  // Where an overlay was drawn, the current frame; elsewhere the resolved one.
  const reactive = min(world.getTextureNode('velocity').a.mul(REACTIVE_GAIN), 1);
  const frame = vec4(mix(resolved.getTextureNode().rgb, beauty.rgb, reactive), 1);
  const drawn: Vec3 = mix(crisp(resolved.getTextureNode(), crispness), beauty.rgb, reactive), clear: Vec3 = ambient ? drawn : air.pass.on(drawn, air.colour);
  const shafts = sun ? buildSunShafts(world, sun, camera) : null;
  const deep = world.getTextureNode('depth').r, lit = waved(burnt(colourless(shafts ? screenBlendNode(clear, shafts.rays.rgb, shafts.uniforms.on) : clear, deep), deep), deep);
  const graded = gradeNode(lit, u.saturation, u.contrast);
  // The bloom reads the world as it was drawn, the frame before the grade, and its composite adds onto the graded colour.
  const glow = new GlowNode(frame, BLOOM_BASE, BLOOM_THRESHOLD);
  const composed = vec4(graded.add((glow as unknown as Vec4).rgb.mul(glow.shown)), 1);
  const mapped = toneCurveNode(composed.rgb.mul(toneMappingExposure as Node as Float));
  const output = renderOutput(vec4(vignetteNode(mapped, u.vignetteOffset, u.vignetteDarkness), 1), THREE.NoToneMapping, THREE.SRGBColorSpace);
  return { output, composed, world, bloom: glow, shafts, uniforms: u, temporal: resolved, ambient, air, crispness };
}

export type PostChain = ReturnType<typeof buildNodePostChain>;

/** How much crisper for each part of the size that is rebuilt (crisp.ts). */
const CRISP = 0.75;

/** The share of the canvas's size the world is shaded at (render/pixelBudget.js renderScaleFor), and with it the
 *  ambient-lit frame and the ambient pass, so TAAU rebuilds the frame at the canvas's size from fewer shaded pixels. */
export function applyRenderScale({ world, ambient, air }: Pick<PostChain, 'world' | 'ambient' | 'air'>, scale: number) {
  if (world.getResolutionScale() !== scale) world.setResolutionScale(scale);
  air.pass.resolutionScale = (ambient ? AMBIENT_SCALE * AIR_SCALE : AIR_ALONE) * scale;
  if (!ambient) return;
  if (ambient.input.getResolutionScale() !== scale) ambient.input.setResolutionScale(scale);
  ambient.pass.resolutionScale = AMBIENT_SCALE * scale;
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

/** How many chains this page has built, and how many with the sun's shafts: for the play tests. */
export const nodePostBuilds = { bloom: 0, godRays: 0 };

/** PURE. What the play tests read of the chain, beside three's own counts. The hands are drawn inside the world's pass, and `handDraws` counts those draws. */
export function readNodePostFx(chain: PostChain | null, gl: { info: { memory: { textures: number; programs?: number } } }, builds = nodePostBuilds) {
  const mem = gl?.info?.memory;
  return {
    builds: { ...builds },
    godRays: chain?.shafts ? chain.shafts.casts : null,
    bloomThreshold: chain ? chain.bloom.threshold.value : null,
    handDraws: chain?.world ? chain.world.handDraws : null,
    textures: mem ? mem.textures : null,
    programs: mem && Number.isFinite(mem.programs) ? mem.programs : null,
  };
}

/** PURE. The sizes it draws at: its input is the world pass's target, which three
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
export function disposeChain({ pipeline, world, temporal, ambient, air, bloom: glow, shafts }: PostChain & { pipeline: RenderPipeline }) {
  const nodes: ({ dispose(): void } | null | undefined)[] = [temporal, ambient?.input, ambient?.pass, air.pass, glow, shafts?.rays, shafts?.blur, shafts?.light, shafts?.sunPass, world];
  for (const node of nodes) node?.dispose();
  // Of everything that stood in the world, and in the hands, three keeps a record for every chain that drew it, some 15 KB each, until the thing itself goes.
  const { _objects: { _renderObjects: records } = { _renderObjects: [] } } = (pipeline.renderer ?? {}) as { _objects?: { _renderObjects: Iterable<{ context: { mrt: object | null }; dispose(): void }> } }; // the tests' stand-ins have none
  for (const record of [...records]) if (record.context.mrt !== null && (record.context.mrt === world.getMRT() || record.context.mrt === world.transparentMRT)) record.dispose();
  pipeline.dispose();
}

/** GameScene mounts this once, with the sun mesh and whether a
 *  tier has yet asked for its shafts, or for the ambient light. The chain is built again, once each, when a tier first
 *  does: on that step the tier's lights rebuild the world's shaders anyway. */
export function NodePostFX({ sunMesh = null, withGodRays = false, withAmbient = false, budgetDpr = null }: { sunMesh?: THREE.Mesh | null; withGodRays?: boolean; withAmbient?: boolean; budgetDpr?: number | null }) {
  if (withGodRays && !sunMesh) return null; // the sun mounts with the world; a chain made before it would be made again
  const sun = withGodRays ? sunMesh : null;
  return <NodePostChain key={`${sun ? sun.uuid : 'no-shafts'}${withAmbient ? '-ambient' : ''}`} sun={sun} withAmbient={withAmbient} budgetDpr={budgetDpr} />;
}

/** What the first picture waits for, by name: the land and what is over and under it, the houses at home, and the player's hands,
 *  though not the block in one: that is two programs of its own. All else joins in the frames after
 *  it. Asked for with the rest, on a cold card these stood in line behind the grass and every lantern: twice the wait. */
const FIRST = new Set(['sky', 'sunlight', 'land', 'water', 'far-land', 'far-land-edge', 'far-trees', 'forest', 'viewmodel']);
function comesFirst(object: object) {
  if (isHouse(object)) return true;
  for (let o: THREE.Object3D | null = object as THREE.Object3D; o; o = o.parent) if (FIRST.has(o.name)) return true; else if (o.name === 'held-block') return false;
  return false;
}
/** Milliseconds a frame behind the title may build for, and how often one is drawn all the same. */
const WARM_MS = 10, UNSEEN_MS = 500;
/** Frames after the land stands before what is seen from there is asked for: the player is put on it, and the camera follows. */
const STANDS = 3;

/** The materials of the chain's own full-screen passes, some of them made as their pass is first drawn. TAAU's seed is left out: it is drawn once, when the size changes. */
function quadMaterials({ temporal, ambient, air, bloom: glow, shafts, world, pipeline }: PostChain & { pipeline: RenderPipeline }) {
  const found = new Set<object>();
  for (const node of [temporal, ambient?.input, ambient?.pass, air.pass, glow, shafts?.rays, shafts?.blur, shafts?.light, shafts?.sunPass, world, pipeline]) {
    for (const held of Object.values(node ?? {}).flat() as ({ isMaterial?: boolean; isQuadMesh?: boolean; material?: THREE.Material; name?: string } | null | undefined)[]) {
      const material = held?.isMaterial ? held : held?.isQuadMesh ? held.material : null;
      if (material && material.name !== 'TAAU.seed') found.add(material);
    }
  }
  return found;
}

const scheduler = (globalThis as { scheduler?: { postTask?(run: () => void, how: { priority: 'background' }): Promise<void> } }).scheduler;
const whenNothingWaits = (run: () => void) => { if (scheduler?.postTask) void scheduler.postTask(run, { priority: 'background' }); else setTimeout(run, 0); };

type StagedChain = PostChain & { pipeline: RenderPipeline; stage: ReturnType<typeof stageDraws> | null; built: (() => boolean) | null; gone: boolean; again: boolean; warmed: boolean; stood: number; /** It has drawn a frame of play on this card. */ drew: boolean };
/** A card that took a lost one's place builds all there is before the picture is shown again (game/contextRecovery.ts). */
const comesBack = () => useGameStore.getState().graphicsReturning && isAllNew();
const everything = () => true;
/** Builds some of what the picture waits for, and goes on between frames until nothing does. */
function warm(chain: StagedChain, gl: WebGPURenderer) {
  const { stage, built, pipeline } = chain;
  if (chain.gone || !stage || !built || (gl as unknown as { _isDeviceLost?: boolean })._isDeviceLost) return;
  let quads = quadMaterials(chain);
  const first = !useGameStore.getState().worldDrawn;
  chain.bloom.held = first;
  stage.warm(WARM_MS, { has: (m) => quads.has(m) || (quads = quadMaterials(chain)).has(m) }, first ? comesFirst : comesBack() ? everything : undefined);
  drawWhole(pipeline, chain.world.scene);
  chain.warmed = true;
  const left = stage.waiting().size > 0;
  markShadowWorldChanged(); // a shadow map draws nothing it is not due to, and this frame's drew nothing at all
  if (!useGameStore.getState().worldDrawn && chain.stood > STANDS && built() && !villageToCome()) { useGameStore.setState({ worldDrawn: true }); stage.play(late(chain)); return; }
  if (!left) allNew(false);
  if (!left || chain.again) return;
  chain.again = true;
  // Behind all else that waits for the page: what the picture is made of comes in many short steps, and each stood behind one of these.
  whenNothingWaits(() => {
    chain.again = false;
    const { worldDrawn, atTitle } = useGameStore.getState();
    if (worldDrawn && !atTitle && !comesBack()) return;
    (gl as unknown as { _nodes: { nodeFrame: { update(): void } } })._nodes.nodeFrame.update(); // a pass draws once for each of these
    warm(chain, gl);
  });
}

/** Seconds the glow takes to come in. The first picture does not wait for its six programs, a quarter of what it used to. */
const GLOW_IN = 0.6;
/** Seconds the sun's shafts take to come in, once their five programs are there. In one frame, as it first shone, those held the page for more than a second. */
const SHAFTS_IN = 0.6;
/** What is laid on of them until then: nothing anyone sees, and enough for their passes to run and ask for their programs. */
const SPECK = 1e-3;
/** The materials of the shafts' passes. The blur's are made as it is first drawn. */
const shaftQuads = ({ light, blur, rays }: Shafts) => {
  type Held = { _quadMesh?: THREE.Mesh; _hMaterial?: object; _vMaterial?: object };
  const { _hMaterial: across, _vMaterial: down } = blur as Held;
  return [(light as Held)._quadMesh?.material, across, down, (rays as Held)._quadMesh?.material] as unknown[];
};
/** The passes that may still come late, the glow's and the shafts': once one shows, a frame without it would be a blink. */
function late({ bloom: { shown, materials }, shafts }: StagedChain): Passes | undefined {
  const glows = shown.value < 1, shines = !!shafts && shafts.shown < 1; // wherever the sun is: it may rise before the next frame
  return glows || shines ? { has: (m) => (glows && (materials as object[]).includes(m)) || (shines && shaftQuads(shafts).includes(m)) } : undefined;
}
/** After a frame of play, before the next begins: more of the glow, once all its passes are built. */
function showGlow(chain: StagedChain, delta: number) {
  const { shown, materials } = chain.bloom;
  if (shown.value >= 1) return;
  const waiting = chain.stage!.waiting();
  if (!materials.some((m) => waiting.has(m))) shown.value = Math.min(1, shown.value + delta / GLOW_IN);
}

/** Which of what the card is still to build are the shafts' own. */
const shaftsWait = ({ shafts, stage }: StagedChain) => { const own = [...shaftQuads(shafts!), shafts!.sunPass.stand] as unknown[], all = [...stage!.waiting()]; return { own: all.filter((one) => own.includes(one)).length, all: all.length }; };
/** Whether their programs may be asked for: after all that stands in the world, the people first of all, and never in a chain's first frame of play, which builds at once whatever it meets. */
function shaftsTurn(chain: StagedChain, covered: boolean) {
  if (!useGameStore.getState().worldDrawn || (!covered && !chain.drew)) return false;
  const { own, all } = shaftsWait(chain);
  return own === all;
}
/** After a frame that asked for them: more of them, once they are all built. */
function showShafts(chain: StagedChain, delta: number) {
  const { shafts } = chain;
  if (shafts && shafts.shown < 1 && shafts.uniforms.on.value > 0 && shaftsWait(chain).own === 0) shafts.shown = Math.min(1, shafts.shown + delta / SHAFTS_IN);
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
    const gl = canvas as unknown as WebGPURenderer;
    // The ambient pass writes its bounce to an 11-11-10 float target, which an adapter has to offer as renderable.
    const c = buildNodePostChain(scene, camera as THREE.PerspectiveCamera, getViewmodel(), sun, {
      ambient: withAmbient && gl.hasFeature('rg11b10ufloat-renderable'),
    });
    nodePostBuilds.bloom += 1;
    if (c.shafts) nodePostBuilds.godRays += 1;
    const pipeline = new RenderPipeline(gl, c.output);
    pipeline.outputColorTransform = false;
    // A chain that takes over in play builds all its passes in its first frame.
    if (useGameStore.getState().worldDrawn && !useGameStore.getState().atTitle) c.bloom.shown.value = 1;
    const three = canvas as unknown as Partial<StagedRenderer>; // the tests' stand-ins have nothing to build ahead
    const stage = three._renderObjectDirect ? stageDraws(three as StagedRenderer, [scene, c.world.viewmodel.scene, ...(c.shafts ? [c.shafts.sunPass.scene] : [])]) : null;
    return { ...c, pipeline, stage, built: stage && untilBuilt(stage.waiting), gone: false, again: false, warmed: false, stood: 0, drew: false };
  });
  const tier = useGameStore((s) => s.qualityTier);
  // What the picture waits for is asked anew: another chain has targets of its own, another tier other lights.
  useLayoutEffect(() => {
    chain.built = chain.stage && untilBuilt(chain.stage.waiting);
    if (!useGameStore.getState().gameStarted) useGameStore.setState({ worldDrawn: !chain.stage });
  }, [chain, tier]);
  useEffect(() => onGraphicsBack(() => { chain.drew = false; if (chain.shafts) chain.shafts.shown = 0; }), [chain]);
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
    chain.temporal.camera = state.camera;
    // The world is shaded at the tier's pixel budget whatever the canvas draws (GameScene's upscaled dpr).
    const full = budget.current ? renderScaleFor(budget.current, state.viewport.dpr) : 1, { width, height } = state.gl.domElement;
    const share = pointsShare() ?? shadedShare(width * height * full * full) * useGameStore.getState().pointsEased, scale = full * Math.sqrt(share);
    applyRenderScale(chain, scale);
    chain.world.share = share;
    chain.crispness.value = (1 - scale) * CRISP;
    driveNodePost(chain, skyFrameRef.current.grade, bloomIntensityNow);
    const st = useGameStore.getState();
    driveColourless(!st.atTitle && lawHere() === 'ash' ? 1 : 0, state.camera, st.playerRigidBodyRef?.current?.translation() ?? null, worldDelta(delta), st.litShrines);
    driveWave(state.camera, worldDelta(delta), st.atTitle || !st.worldDrawn ? null : st.hearthLit !== false && (st.hearthFlame ?? 1) > 0, st.litShrines, st.playerPosition, () => { const at = st.playerPosition; if (at) GameMethods.scatter?.gilds(at.x, at.y, at.z); });
    driveEmber(!st.atTitle && lawHere() === 'ember' ? 1 : 0, state.camera, worldDelta(delta), skyFrameRef.current.keyColor);
    const off = window.__craftyPasses; // scripts/perf/play-perf.mjs and the speed test, to price one pass
    const tier = TIERS[st.qualityTier];
    const q = off ? { ...tier, ambient: tier.ambient && !off.has('ambient'), godRays: tier.godRays && !off.has('shafts') } : tier;
    if (chain.ambient) driveAmbient(chain.ambient, q, state.camera);
    const hidden = st.submerged && state.camera.position.y < SEA_LEVEL ? 1 : inTheDark(); // under water its own light hangs in it, and the shore's trees throw none down there
    driveAir(chain.air, off?.has('air') ? 0 : airThick(skyFrameRef.current, crowns.count, hidden), state.camera, roofed(skyFrameRef.current, treesOver(state.camera.position.x, state.camera.position.y, state.camera.position.z), hidden), realDelta(delta));
    const back = comesBack();
    if (chain.shafts) {
      const { shafts } = chain;
      if (!chain.stage) shafts.shown = 1;
      driveSunShafts(shafts, q, state.camera, shaftStrength(skyFrameRef.current.sunDir[1]) * (1 - inTheDark()) * Math.max(shafts.shown, SPECK), shafts.shown < 1);
      if (shafts.shown === 0 && shafts.uniforms.on.value > 0 && !shaftsTurn(chain, st.atTitle || back)) shafts.uniforms.on.value = 0;
    }
    chain.bloom.updateBeforeType = off?.has('glow') ? 'none' : 'frame';
    if (!chain.stage) { allNew(false); chain.bloom.shown.value = 1; drawWhole(chain.pipeline, chain.world.scene); return; }
    if (st.worldDrawn && !st.atTitle && !back) {
      if (chain.warmed) chain.stage.play(late(chain));
      chain.warmed = chain.bloom.held = false;
      drawWhole(chain.pipeline, chain.world.scene);
      chain.drew = true;
      showGlow(chain, realDelta(delta));
      showShafts(chain, realDelta(delta));
      chain.stage.play(late(chain)); // from the second frame on: a new chain's first shows the whole world or nothing
      return;
    }
    // What is seen is asked for once the player stands where the save left them.
    chain.stood = st.isSpawnChunkLoaded && !st.resumeSpawn ? chain.stood + 1 : 0;
    // Nobody sees this frame. One drawn whole now and then sends the card what has changed since, so the first of play need not.
    const now = performance.now();
    if (!back && st.worldDrawn && chain.stage.waiting().size === 0 && now - whole.current > UNSEEN_MS) { whole.current = now; chain.bloom.held = false; chain.stage.play(late(chain)); drawWhole(chain.pipeline, chain.world.scene); showGlow(chain, GLOW_IN); showShafts(chain, SHAFTS_IN); chain.warmed = false; }
    else warm(chain, get().gl as unknown as WebGPURenderer);
  }, 1);
  return null;
}
