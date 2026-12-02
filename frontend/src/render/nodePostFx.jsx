import { useEffect, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { RenderPipeline, PassNode } from 'three/webgpu';
import {
  uniform, vec2, vec3, vec4, float, uv, distance, smoothstep, min, select, toneMapping, toneMappingExposure, renderOutput,
} from 'three/tsl';
import { bloom } from 'three/examples/jsm/tsl/display/BloomNode.js';
import { smaa } from 'three/examples/jsm/tsl/display/SMAANode.js';
import * as THREE from 'three';
import { getViewmodel } from './viewmodel.js';
import { skyFrameRef } from './mood';
import { BLOOM_THRESHOLD } from './hdrGain.js';
import { BLOOM_BASE, bloomIntensityNow } from './BloomSpikeDriver.jsx';

// The post chain for three's WebGPURenderer (`?renderer=webgpu`; docs/superpowers/plans/
// 2026-12-01-webgpu-renderer-plan.md, step 3). GameScene's PostFX is pmndrs postprocessing, which is WebGL only; this is
// the same chain on three's node RenderPipeline, in its order: the hands drawn over the world, the colour grade, bloom
// taken from the ungraded frame and added, SMAA, Neutral tone mapping, the vignette, then sRGB. Each grade is
// postprocessing 6.39's shader written as nodes, term for term. The sun's shafts are not in it yet. Only the WebGPU
// path imports this module (render/webgpuRenderer.js), so three's node build stays out of the boot bundle.

/** HueSaturationEffect at hue 0 (its hue matrix is then the identity): pulls each channel off the mean, clamped to 1. */
export function hueSaturationNode(color, saturation) {
  const average = color.r.add(color.g).add(color.b).div(3);
  const diff = vec3(average).sub(color);
  const k = select(saturation.greaterThan(0), float(1).sub(float(1).div(float(1.001).sub(saturation))), saturation.negate());
  return min(color.add(diff.mul(k)), vec3(1));
}

/** BrightnessContrastEffect. */
export function brightnessContrastNode(color, brightness, contrast) {
  const k = select(contrast.greaterThan(0), float(1).div(float(1).sub(contrast)), float(1).add(contrast));
  return color.add(vec3(brightness.sub(0.5))).mul(k).add(vec3(0.5));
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
  }

  updateBefore(frame) {
    super.updateBefore(frame);
    const { hands, scene, camera } = this.viewmodel;
    if (hands.children.length === 0) return;
    const { renderer } = frame;
    const target = renderer.getRenderTarget();
    const autoClear = renderer.autoClear;
    renderer.setRenderTarget(this.renderTarget);
    renderer.autoClear = false;
    try {
      renderer.render(scene, camera);
    } finally {
      renderer.setRenderTarget(target);
      renderer.autoClear = autoClear;
    }
  }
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

/** PURE apart from the nodes it makes. The chain's output node and the nodes the drivers write. */
export function buildNodePostChain(scene, camera, viewmodel = getViewmodel()) {
  const u = makeNodePostUniforms();
  const world = new WorldAndHandsPassNode(scene, camera, viewmodel);
  const frame = world.getTextureNode('output');
  const graded = brightnessContrastNode(hueSaturationNode(frame.rgb, u.saturation), u.brightness, u.contrast);
  // pmndrs' Bloom reads the pass's input, the frame before the grade, and its composite adds onto the graded colour.
  const glow = bloom(frame, BLOOM_BASE, 0, BLOOM_THRESHOLD);
  glow.smoothWidth.value = 0.25;
  const composed = vec4(graded.add(glow.rgb), 1);
  const mapped = toneMapping(THREE.NeutralToneMapping, toneMappingExposure, smaa(composed).rgb).rgb;
  const output = renderOutput(vec4(vignetteNode(mapped, u.vignetteOffset, u.vignetteDarkness), 1), THREE.NoToneMapping, THREE.SRGBColorSpace);
  return { output, composed, world, bloom: glow, uniforms: u };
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

/** GameScene mounts this in place of PostFX under the WebGPU renderer; it renders the frame (priority 1). */
export function NodePostFX() {
  const get = useThree((s) => s.get);
  const [chain] = useState(() => {
    const { gl, scene, camera } = get();
    const c = buildNodePostChain(scene, camera);
    const pipeline = new RenderPipeline(gl, c.output);
    pipeline.outputColorTransform = false;
    return { ...c, pipeline };
  });
  useEffect(() => () => chain.pipeline.dispose(), [chain]);
  useFrame((state) => {
    // The scene's camera as R3F's own render reads it, each frame.
    chain.world.camera = state.camera;
    driveNodePost(chain, skyFrameRef.current.grade, bloomIntensityNow);
    chain.pipeline.render();
  }, 1);
  return null;
}
