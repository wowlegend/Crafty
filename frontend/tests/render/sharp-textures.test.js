import { describe, expect, it } from 'vitest';
import { finer, installSharpTextures } from '../../src/render/sharpTextures.ts';

const builder = (stage) => ({
  shaderStage: stage,
  isUnfilterable: (t) => !!t.raw,
  generateTexture: (t, name, uv) => (t.raw ? `load(${name}, ${uv})` : `sample(${name}, ${uv})`),
  generateTextureBias: (t, name, uv, bias) => `bias(${name}, ${uv}, ${bias})`,
  generateTextureGrad: (t, name, uv, [x, y]) => `grad(${name}, ${uv}, ${x}, ${y})`,
});
const made = (stage, steps) => {
  const renderer = { backend: { createNodeBuilder: () => builder(stage) } };
  installSharpTextures(renderer, steps);
  return renderer.backend.createNodeBuilder({}, renderer);
};

describe('textures read a step finer than the points ask', () => {
  it('is finer the fewer points are shaded', () => {
    expect(finer(1)).toBeCloseTo(-0.434, 2);
    expect(finer(0.5)).toBeCloseTo(finer(1) - 0.5, 5);
  });
  it('writes the step into a surface\'s reads, by the point or by its slope', () => {
    const b = made('fragment', -1);
    expect(b.generateTexture({}, 'bark', 'uv', null, null)).toBe('bias(bark, uv, -1.000)');
    expect(b.generateTextureGrad({}, 'bark', 'uv', ['dx', 'dy'], null, null)).toBe('grad(bark, uv, (dx) * 0.5000, (dy) * 0.5000)');
  });
  it('leaves a read that no filter serves, and one outside a surface, as it was', () => {
    expect(made('fragment', -1).generateTexture({ raw: true }, 'depth', 'uv', null, null)).toBe('load(depth, uv)');
    expect(made('vertex', -1).generateTexture({}, 'map', 'uv', null, null)).toBe('sample(map, uv)');
  });
});
