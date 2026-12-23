import type { WebGPURenderer } from 'three/webgpu';
import { pointsShare } from './points.ts';

// The world is drawn on fewer points than the screen has, and TAAU puts the picture together from many frames. But a texture is
// read only as finely as those fewer points ask, so what it holds between them is in no frame, and no history can bring it back:
// stone, bark and cloth stay a step too soft. So every read of a texture is taken that step finer, in the shader's text itself,
// and no material has to know of it. Fewer points still, and the step is wider.

/** How many points the world has for one of the screen's along a side, at the size most play at (pixelBudget.ts). */
const USUAL = 0.74;
/** Steps down a texture's sizes; below nought is finer. */
export const finer = (share = pointsShare() ?? 1) => Math.log2(USUAL * Math.sqrt(share));

type Snippet = string | null;
/** What of three's WGSL builder is touched. */
interface Builder {
  shaderStage: string;
  isUnfilterable(t: object): boolean;
  generateTexture(t: object, name: string, uv: string, depth: Snippet, offset: Snippet, stage?: string): Snippet;
  generateTextureBias(t: object, name: string, uv: string, bias: string, depth: Snippet, offset: Snippet, stage?: string): Snippet;
  generateTextureGrad(t: object, name: string, uv: string, grad: [string, string], depth: Snippet, offset: Snippet, stage?: string): Snippet;
}

/** Make three's WebGPU backend write its texture reads finer by `steps`. */
export function installSharpTextures(renderer: WebGPURenderer, steps = finer()) {
  const backend = renderer.backend as unknown as { createNodeBuilder(object: object, renderer: object): Builder };
  const make = backend.createNodeBuilder.bind(backend), bias = steps.toFixed(3), grown = (2 ** steps).toFixed(4);
  backend.createNodeBuilder = (object, r) => {
    const b = make(object, r), plain = b.generateTexture.bind(b), grad = b.generateTextureGrad.bind(b);
    b.generateTexture = (t, name, uv, depth, offset, stage = b.shaderStage) => (
      stage === 'fragment' && !b.isUnfilterable(t) ? b.generateTextureBias(t, name, uv, bias, depth, offset, stage) : plain(t, name, uv, depth, offset, stage));
    b.generateTextureGrad = (t, name, uv, [x, y], depth, offset, stage = b.shaderStage) => grad(t, name, uv, [`(${x}) * ${grown}`, `(${y}) * ${grown}`], depth, offset, stage);
    return b;
  };
}
