import { describe, it, expect } from 'vitest';
import { sharedVoxelTextures } from '../../src/world/proceduralTextures.js';
import { BLOCK_ID } from '../../src/world/blockIds.js';
import { ORE_GLOW, BLOCK_GLOW, oreGlowTable, nuggetMask, oreGlowTexture, GLOW_LAYERS } from '../../src/world/oreGlow.js';

/**
 * EMISSIVE ORES (plan 2026-09-23-crafty-emissive-ores, Task 1; EXTERNAL-BASELINE-R2 #3).
 *
 * At night an ore's NUGGETS glow in their own colour; the stone between them, every other block, and every day
 * frame stay exactly as they are. The terrain shader's term is `linear(glow map) x table[layer] x night`, and every
 * factor but the night's is built here: the table as plain numbers, and the glow map baked from the REAL tile
 * bytes the terrain samples (linear colour x nugget mask, from level 0) — not from colours typed into this file.
 *
 * THE GLOW MAP IS MIPPED ON ITS OWN. With block mipmaps on, a mask taken from the SAMPLED tile reads a mip texel, the
 * mean of nugget and stone, so at distance the glow moves with each ore's speckle. The case below measures both paths
 * on the real chain: the baked map holds its level-0 mean at every level, and the per-texel path, computed on the same
 * levels, still moves (the instrument sees the defect it guards).
 */
const tex = sharedVoxelTextures();
const SIZE = tex.image.width;
const LAYERS = tex.image.depth;
const texels = (layer) => {
  const out = [];
  const d = tex.image.data;
  for (let i = 0; i < SIZE * SIZE; i++) {
    const o = (layer * SIZE * SIZE + i) * 4;
    out.push([d[o], d[o + 1], d[o + 2]]);
  }
  return out;
};
const isMatrix = ([r, g, b]) => r === g && b - r >= 0 && b - r <= 3; // the ore tiles' stone: c, c, c + 3
describe('the glow table: iron, gold and diamond in rising order, and the lantern', () => {
  const t = oreGlowTable(LAYERS);
  it('is sized from the texture array and zero off the glowing layers — coal included', () => {
    expect(t.length).toBe(LAYERS);
    for (let l = 0; l < LAYERS; l++) {
      if (![BLOCK_ID.iron, BLOCK_ID.gold, BLOCK_ID.diamond, BLOCK_ID.lantern].includes(l)) expect(t[l], `layer ${l}`).toBe(0);
    }
    expect(t[BLOCK_ID.lantern], 'the lantern\'s pane glows past the bloom threshold').toBeGreaterThanOrEqual(1);
    expect(t[BLOCK_ID.coal], 'coal is not luminous').toBe(0);
  });
  it('0 < iron < gold < diamond', () => {
    expect(t[BLOCK_ID.iron]).toBeGreaterThan(0);
    expect(t[BLOCK_ID.gold]).toBeGreaterThan(t[BLOCK_ID.iron]);
    expect(t[BLOCK_ID.diamond]).toBeGreaterThan(t[BLOCK_ID.gold]);
    expect(Object.keys(ORE_GLOW).length).toBe(3);
  });
});

describe('the nugget mask, over the REAL tile bytes', () => {
  for (const name of ['iron', 'gold', 'diamond']) {
    it(`${name}: every stone-matrix texel masks to 0, and the nuggets (>= 5% of the tile) to >= 0.9`, () => {
      const px = texels(BLOCK_ID[name]);
      const matrix = px.filter(isMatrix);
      const nuggets = px.filter((p) => !isMatrix(p));
      expect(matrix.length, 'the tile has a stone matrix to protect').toBeGreaterThan(SIZE * SIZE * 0.3);
      expect(nuggets.length, 'the tile has nuggets to light').toBeGreaterThan(SIZE * SIZE * 0.05);
      for (const p of matrix) expect(nuggetMask(...p), `matrix texel ${p}`).toBe(0);
      const lit = nuggets.filter((p) => nuggetMask(...p) >= 0.9).length;
      expect(lit / nuggets.length, `${name}: ${lit} of ${nuggets.length} nuggets lit`).toBeGreaterThan(0.95);
    });
  }
  it('the lantern: its iron frame masks to 0 on every texel, and its pane, more than half the tile, to >= 0.9', () => {
    const px = texels(BLOCK_ID.lantern);
    const iron = px.filter(isMatrix);
    const pane = px.filter((p) => !isMatrix(p));
    expect(iron.length, 'SETUP: the lantern has a frame').toBeGreaterThan(SIZE * 4 * 3);
    for (const p of iron) expect(nuggetMask(...p), `iron texel ${p}`).toBe(0);
    const lit = pane.filter((p) => nuggetMask(...p) >= 0.9).length;
    expect(lit, `${lit} of ${SIZE * SIZE} texels glow`).toBeGreaterThan(0.5 * SIZE * SIZE);
  });
  it('stone (3) and coal (10) mask to 0 on every texel', () => {
    for (const layer of [BLOCK_ID.stone, BLOCK_ID.coal]) {
      const px = texels(layer);
      expect(px.length).toBe(SIZE * SIZE);
      expect(px.filter((p) => nuggetMask(...p) > 0).length, `layer ${layer}`).toBe(0);
    }
  });
});

describe('the glow map: baked from level 0, mipped on its own', () => {
  const glow = oreGlowTexture(tex);
  const dec = (v) => Math.pow(v / 255, 2.2);
  const lum = (d, o) => 0.2126 * dec(d[o]) + 0.7152 * dec(d[o + 1]) + 0.0722 * dec(d[o + 2]);
  // The mean glow of one ore at one level: through the baked map (new), and the old shader's way, the mask taken from
  // the SAMPLED block-texture level (old). Glow layer g holds block layer GLOW_LAYERS.first + g.
  const meanGlow = (layer, k) => {
    const g = glow.mipmaps[k], b = tex.mipmaps[k], n = g.width, gl = layer - GLOW_LAYERS.first;
    let fresh = 0, old = 0;
    for (let i = 0; i < n * n; i++) {
      const o = (layer * n * n + i) * 4;
      fresh += lum(g.data, (gl * n * n + i) * 4);
      old += lum(b.data, o) * nuggetMask(b.data[o], b.data[o + 1], b.data[o + 2]);
    }
    return { fresh: fresh / (n * n), old: old / (n * n) };
  };

  it('holds the run from the first glowing layer to the last, sampled like the block array with a level for each of its levels', () => {
    const glowing = Object.keys(BLOCK_GLOW).map((name) => BLOCK_ID[name]);
    expect(GLOW_LAYERS.first).toBe(Math.min(...glowing));
    expect(GLOW_LAYERS.first + GLOW_LAYERS.count - 1).toBe(Math.max(...glowing));
    expect(glowing, 'SETUP: the lantern is not in the run').toContain(BLOCK_ID.lantern);
    expect([glow.image.width, glow.image.height, glow.image.depth]).toEqual([SIZE, SIZE, GLOW_LAYERS.count]);
    expect(glow.mipmaps.length).toBe(tex.mipmaps.length);
    expect(glow.mipmaps[0].data, 'the uploaded level 0 is not the map checked below').toBe(glow.image.data);
    expect(glow.mipmaps.length).toBeGreaterThanOrEqual(6);
    for (const k of ['minFilter', 'magFilter', 'wrapS', 'wrapT']) expect(glow[k], k).toBe(tex[k]);
  });

  it('level 0 is the tile\'s linear colour times its nugget mask, texel by texel, and black on a layer that does not glow', () => {
    const d = glow.image.data, src = tex.image.data;
    const glows = oreGlowTable(LAYERS);
    let checked = 0, black = 0;
    for (let g = 0; g < GLOW_LAYERS.count; g++) {
      const l = GLOW_LAYERS.first + g;
      if (!(glows[l] > 0)) black++;
      for (let i = 0; i < SIZE * SIZE; i++) {
        const o = (l * SIZE * SIZE + i) * 4, w = (g * SIZE * SIZE + i) * 4;
        const m = glows[l] > 0 ? nuggetMask(src[o], src[o + 1], src[o + 2]) : 0;
        for (let c = 0; c < 3; c++) {
          expect(Math.abs(dec(d[w + c]) - dec(src[o + c]) * m), `layer ${l} texel ${i} channel ${c}`).toBeLessThan(0.006);
        }
        checked++;
      }
    }
    expect(checked).toBe(GLOW_LAYERS.count * SIZE * SIZE);
    expect(black, 'SETUP: the run holds no layer that does not glow (cobblestone and glass lie between diamond and the lantern)').toBe(2);
  });

  it('every level keeps each ore\'s level-0 mean glow, where the old per-texel mask moves by 20% or more at some level', () => {
    let levels = 0;
    for (const name of Object.keys(ORE_GLOW)) {
      const l = BLOCK_ID[name], base = meanGlow(l, 0).fresh;
      expect(base, `${name} has no glow at level 0`).toBeGreaterThan(0.05);
      let oldMoved = 0;
      for (let k = 1; k < glow.mipmaps.length; k++) {
        const { fresh, old } = meanGlow(l, k);
        expect(Math.abs(fresh / base - 1), `${name} at level ${k}: mean glow ${fresh.toFixed(4)} vs level 0 ${base.toFixed(4)}`)
          .toBeLessThan(0.02);
        oldMoved = Math.max(oldMoved, Math.abs(old / base - 1));
        levels++;
      }
      // Clustered nuggets keep much of their colour in a mip texel, so masking the block array's own mip (the `old`
      // path, which the glow map replaces) loses only part of the glow; 20% at some level, ten times the bound above,
      // is still a defect this case can see.
      expect(oldMoved, `${name}: the old path held at every level, so this case cannot see the defect`).toBeGreaterThan(0.2);
    }
    expect(levels).toBe(3 * (glow.mipmaps.length - 1));
  });
});

