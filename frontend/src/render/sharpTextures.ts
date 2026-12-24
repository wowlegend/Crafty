import type { WebGPURenderer } from 'three/webgpu';

// The world is drawn on fewer points than the screen has, and TAAU puts the picture together from many frames. But a texture is
// read only as finely as those fewer points ask, so what it holds between them is in no frame, and no history can bring it back:
// stone, bark and cloth stay a step too soft. So every read of a texture is taken that step finer, in the shader's text itself,
// and no material has to know of it. Only in the world's own picture, which has several targets: a shadow map and a tree baked for
// far off are drawn once, on all their points, and nothing would smooth them after.

/** Steps down a texture's sizes, below nought is finer: a big screen shades 0.6 of its points along a side, a small one 0.75 (pixelBudget.ts). */
const FINER = Math.log2(0.6);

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
export function installSharpTextures(renderer: WebGPURenderer, steps = FINER) {
  const backend = renderer.backend as unknown as { createNodeBuilder(object: object, renderer: object): Builder }, inWorld = () => renderer.getMRT() !== null;
  const make = backend.createNodeBuilder.bind(backend), bias = steps.toFixed(3), grown = (2 ** steps).toFixed(4);
  backend.createNodeBuilder = (object, r) => {
    const b = make(object, r), plain = b.generateTexture.bind(b), grad = b.generateTextureGrad.bind(b);
    b.generateTexture = (t, name, uv, depth, offset, stage = b.shaderStage) => (
      stage === 'fragment' && inWorld() && !b.isUnfilterable(t) ? b.generateTextureBias(t, name, uv, bias, depth, offset, stage) : plain(t, name, uv, depth, offset, stage));
    b.generateTextureGrad = (t, name, uv, [x, y], depth, offset, stage = b.shaderStage) => grad(t, name, uv, inWorld() ? [`(${x}) * ${grown}`, `(${y}) * ${grown}`] : [x, y], depth, offset, stage);
    return b;
  };
}
