// The painted tiles that a player's blocks wear: a tile for every block and each face the right one, no seam where tiles
// meet, one colour near and far, and at night the nuggets glow and the stone never does.
import { describe, it, expect } from 'vitest';
import { ANISOTROPY, createProceduralVoxelTextures, fitFilteringToRenderer, sharedVoxelTextures } from '../../src/world/proceduralTextures.ts';
import { GLOW_LAYERS, nuggetMask, oreGlowTable, oreGlowTexture } from '../../src/world/oreGlow.ts';
import { biomeTintMask } from '../../src/world/terrainTint.ts';
import { BLOCK_ID } from '../../src/world/blockIds.ts';
import { FACE_ROLE, FACE_VARIANTS, LIP_TEXELS, TEXTURE_LAYER_COUNT, faceLayerTable, variantLayer } from '../../src/world/materialGrammar.ts';

const tex = sharedVoxelTextures();
const SIZE = tex.image.width, ALL = SIZE * SIZE;
const LAYER = { ...BLOCK_ID, ...Object.fromEntries(FACE_VARIANTS.map((v) => [v.name, variantLayer(v.name)])) };
const PAINTED = Object.keys(LAYER).filter((n) => n !== 'air' && n !== 'water');
const decode = (v) => Math.pow(v / 255, 2.2);
const lum = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const bytes = (t, layer, x, y, n = SIZE) => { const o = ((layer * n + y) * n + x) * 4; return [t[o], t[o + 1], t[o + 2]]; };
const linear = (name, x, y) => bytes(tex.image.data, LAYER[name], x, y).map(decode);
const every = Array.from({ length: ALL }, (_, i) => [i % SIZE, Math.floor(i / SIZE)]);
const texels = (name) => every.map(([x, y]) => bytes(tex.image.data, LAYER[name], x, y));
/** The mean linear colour of a tile's rows. */
const mean = (name, from = 0, to = SIZE - 1) => {
  const at = every.filter(([, y]) => y >= from && y <= to).map(([x, y]) => linear(name, x, y));
  return [0, 1, 2].map((c) => at.reduce((a, t) => a + t[c], 0) / at.length);
};
const isStone = ([r, g, b]) => r === g && b - r >= 0 && b - r <= 3;

describe('the painted tiles', () => {
  it('every block and face has a tile of its own that varies', () => {
    expect(tex.image.depth).toBe(TEXTURE_LAYER_COUNT);
    for (const name of PAINTED) expect(new Set(texels(name).map(String)).size, name).toBeGreaterThanOrEqual(10);
  });

  it('no seam: what lies side by side runs on across the edge of its tile', () => {
    const framed = ['wood', 'glass', 'lantern'], lipped = ['grass_side', 'snow_side'];
    for (const name of PAINTED.filter((n) => !framed.includes(n))) {
      const l = (x, y) => lum(linear(name, x, y));
      let across = 0, seamU = 0, up = 0, seamV = 0;
      for (let a = 0; a < SIZE; a++) {
        for (let b = 0; b < SIZE - 1; b++) { across += Math.abs(l(b, a) - l(b + 1, a)) / (SIZE - 1); up += Math.abs(l(a, b) - l(a, b + 1)) / (SIZE - 1); }
        seamU += Math.abs(l(SIZE - 1, a) - l(0, a)); seamV += Math.abs(l(a, SIZE - 1) - l(a, 0));
      }
      const room = 0.02 * SIZE * lum(mean(name));
      expect(seamU, `${name}, side by side`).toBeLessThanOrEqual(1.5 * across + room);
      if (!lipped.includes(name)) expect(seamV, `${name}, stacked`).toBeLessThanOrEqual(1.5 * up + room);
    }
    for (const name of framed) expect(new Set(every.filter(([x, y]) => x % (SIZE - 1) === 0 || y % (SIZE - 1) === 0).map(([x, y]) => String(linear(name, x, y)))).size, `${name}'s frame`).toBe(1);
  });

  it('a turf block is grass above, dirt below and a lip of grass over dirt at its sides; snow lies on stone; a trunk is bark', () => {
    const { top, side, bottom } = FACE_ROLE;
    const faces = (b) => [top, side, bottom].map((role) => faceLayerTable[BLOCK_ID[b] * 3 + role]);
    expect(faces('grass')).toEqual([LAYER.grass, LAYER.grass_side, LAYER.dirt]);
    expect(faces('snow')).toEqual([LAYER.snow, LAYER.snow_side, LAYER.stone]);
    expect(faces('wood')).toEqual([LAYER.wood, LAYER.wood_side, LAYER.wood]);
    expect(faces('stone')).toEqual([LAYER.stone, LAYER.stone, LAYER.stone]);
    const off = (got, name) => Math.hypot(...mean(name).map((v, c) => v - got[c]));
    for (const [name, lip, body] of [['grass_side', 'grass', 'dirt'], ['snow_side', 'snow', 'stone']]) {
      const above = mean(name, SIZE - LIP_TEXELS), below = mean(name, 0, SIZE - LIP_TEXELS - 10); // the lip's wavy edge and its shadow lie between
      expect(off(above, lip), `${name}'s lip`).toBeLessThan(0.3 * off(above, body));
      expect(off(below, body), `${name}'s body`).toBeLessThan(0.3 * off(below, lip));
    }
  });

  it('the biome tints the natural ground and leaves alone, by the tile a face shows', () => {
    const mask = biomeTintMask(TEXTURE_LAYER_COUNT);
    expect(Object.keys(LAYER).filter((n) => mask[LAYER[n]]).sort()).toEqual(['dirt', 'grass', 'grass_side', 'leaves', 'sand', 'snow', 'snow_side']);
  });

  it('far off a tile keeps its colour: every level is the mean, in linear light, of the texels it covers', () => {
    for (const name of PAINTED) {
      const want = mean(name);
      tex.mipmaps.forEach(({ data, width: n }, level) => {
        const got = [0, 0, 0];
        for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) bytes(data, LAYER[name], x, y, n).forEach((v, c) => { got[c] += decode(v) / (n * n); });
        got.forEach((v, c) => expect(Math.abs(v - want[c]), `${name}, level ${level}`).toBeLessThan(0.005));
      });
    }
    expect(tex.mipmaps.at(-1).width).toBe(1);
  });

  it('only a software renderer goes without anisotropic filtering', () => {
    const own = createProceduralVoxelTextures();
    for (const gpu of ['ANGLE (Apple, ANGLE Metal Renderer: Apple M3 Max, Unspecified Version)', 'Mali-G78', 'WebGPU', 'unknown']) expect(fitFilteringToRenderer(own, gpu), gpu).toBe(ANISOTROPY);
    for (const none of ['ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)', 'llvmpipe (LLVM 17.0.6, 256 bits)', 'ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11 vs_5_0 ps_5_0, D3D11)']) expect(fitFilteringToRenderer(own, none), none).toBe(1);
  });
});

describe('the glow at night', () => {
  const table = oreGlowTable(TEXTURE_LAYER_COUNT), glow = oreGlowTexture(tex);

  it('iron glints, gold shines, diamond more, the lantern most, and nothing else glows', () => {
    expect(Object.keys(LAYER).filter((n) => table[LAYER[n]] > 0).sort((a, b) => table[LAYER[a]] - table[LAYER[b]])).toEqual(['iron', 'gold', 'diamond', 'lantern']);
  });

  it('lights the nuggets and the pane, never the stone or the iron round them', () => {
    for (const [name, share] of [['iron', 0.05], ['gold', 0.05], ['diamond', 0.05], ['lantern', 0.5]]) {
      const all = texels(name), stone = all.filter(isStone), lit = all.filter((t) => !isStone(t));
      expect(stone.length / ALL, `${name}: stone`).toBeGreaterThan(0.15);
      expect(lit.length / ALL, `${name}: lit`).toBeGreaterThan(share);
      expect(Math.max(...stone.map((t) => nuggetMask(...t))), `${name}: stone that glows`).toBe(0);
      expect(lit.filter((t) => nuggetMask(...t) >= 0.9).length / lit.length, `${name}: nuggets that glow`).toBeGreaterThan(0.95);
    }
  });

  it('is as bright far off as near', () => {
    for (const name of ['iron', 'gold', 'diamond', 'lantern']) {
      const at = glow.mipmaps.map(({ data, width: n }) => {
        let sum = 0;
        for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) sum += lum(bytes(data, LAYER[name] - GLOW_LAYERS.first, x, y, n).map(decode));
        return sum / (n * n);
      });
      expect(at[0], name).toBeGreaterThan(0.05);
      at.forEach((v, level) => expect(Math.abs(v / at[0] - 1), `${name}, level ${level}`).toBeLessThan(0.03));
    }
  });
});
