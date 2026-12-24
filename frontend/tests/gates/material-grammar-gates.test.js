import { describe, it, expect } from 'vitest';
import { sharedVoxelTextures, ORE_TILES, LAYER_TILING } from '../../src/world/proceduralTextures.js';
import { NUGGET_CHROMA } from '../../src/world/oreGlow.js';
import { BLOCK_ID } from '../../src/world/blockIds.js';
import {
  FACE_ROLE, FACE_VARIANTS, BLOCK_LAYER_COUNT, TEXTURE_LAYER_COUNT, buildGrammar, faceLayer, variantLayer,
} from '../../src/world/materialGrammar.js';
import { layerStats, chromaOf } from '../world/_textureStats.js';
import BEFORE from '../world/material-before-2026-10-28.json';

/**
 * THE PAINTED GRAMMAR (DECISIONS 2026-12-13, the look's V1), on the texture array the game renders with: each
 * sampled layer is painted, with continuous colour, not a few flat tones and not per-texel static; tiles that should
 * wrap do; and each layer keeps the linear mean colour it had before the 2026-10-28 repaint, so the biome tint and the light rig keep their inputs.
 *
 * The reference means are a fixture frozen from the generator before that repaint
 * (scripts/visual/freeze-material-before.mjs, which refuses to overwrite it); nothing here regenerates them.
 *
 * THE FACE GRAMMAR: which layer a block's top, sides and underside show, and the bark on a trunk's sides.
 *
 * NOT CHECKED HERE: whether a layer looks good. Variation, seams and means hold structure and value; pictures judge the look.
 */
const tex = sharedVoxelTextures();
// The painted layers the frozen reference holds (a block added since has no "before" to keep).
const SAMPLED = Object.keys(BEFORE).map(Number).filter((L) => LAYER_TILING[L] !== 'unused');
const VARIANTS = FACE_VARIANTS.map((v) => variantLayer(v.name));
// Every layer the terrain can sample, read off the tiling table, so a new block is held to the grammar unasked.
const PAINTED = LAYER_TILING.flatMap((t, L) => (t === 'unused' ? [] : [L]));
const SIZE = tex.image.width;
const texels = (layer) => {
  const d = tex.image.data, out = [];
  for (let i = 0; i < SIZE * SIZE; i++) {
    const o = (layer * SIZE * SIZE + i) * 4;
    out.push([d[o], d[o + 1], d[o + 2]]);
  }
  return out;
};
const dec = (v) => Math.pow(v / 255, 2.2);
const lumOf = ([r, g, b]) => 0.2126 * dec(r) + 0.7152 * dec(g) + 0.0722 * dec(b);
const chroma = ([r, g, b]) => (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
/** The stone the ore glow must never light, written c, c, c + 3 (world/proceduralTextures.js GREY). */
const isMatrix = ([r, g, b]) => r === g && b - r >= 0 && b - r <= 3;
const isOre = (layer) => ORE_TILES.some((o) => o.layer === layer);

describe('the painted grammar on the array the terrain samples', () => {
  it('painted, not posterized: every painted layer holds at least 10 distinct colours (the tone grammar held 2 to 6)', () => {
    let checked = 0;
    for (const L of PAINTED) {
      const s = layerStats(tex, L);
      expect(s.distinct, `layer ${L} holds ${s.distinct} colours`).toBeGreaterThanOrEqual(10);
      checked++;
    }
    expect(checked).toBe(PAINTED.length);
  });

  it('painted, not static: a texel differs from its neighbour at most 0.7 as much as from one four texels away', () => {
    let checked = 0;
    for (const L of PAINTED) {
      const s = layerStats(tex, L);
      expect(s.stepRatio, `layer ${L}: neighbour step ${s.stepRatio.toFixed(3)} of the four-texel step`).toBeLessThanOrEqual(0.7);
      expect(s.stepRatio, `layer ${L}: SETUP: the layer does not vary`).toBeGreaterThan(0);
      checked++;
    }
    expect(checked).toBe(PAINTED.length);
  });

  it('continuous tiles wrap; framed tiles have a one-tone border', () => {
    let periodic = 0, framed = 0;
    for (const L of PAINTED) {
      const s = layerStats(tex, L);
      const interiorU = s.stepU, interiorV = s.stepV;
      if (LAYER_TILING[L] === 'periodic') {
        expect(s.wrapStepU, `layer ${L}: the u seam steps ${s.wrapStepU.toFixed(3)}, the interior ${interiorU.toFixed(3)}`)
          .toBeLessThanOrEqual(1.5 * interiorU + 0.02);
        expect(s.wrapStepV, `layer ${L}: the v seam steps ${s.wrapStepV.toFixed(3)}, the interior ${interiorV.toFixed(3)}`)
          .toBeLessThanOrEqual(1.5 * interiorV + 0.02);
        periodic++;
      } else {
        expect(LAYER_TILING[L], `layer ${L}`).toBe('framed');
        expect(s.border.size, `layer ${L}: its frame has ${s.border.size} tones`).toBe(1);
        framed++;
      }
    }
    expect([periodic, framed]).toEqual([PAINTED.length - 3, 3]);
  });

  it('structure moved, palette did not: each layer\'s linear luminance within 15% and chromaticity within 0.03 of before', () => {
    let checked = 0;
    for (const L of SAMPLED) {
      const s = layerStats(tex, L);
      const [cr, cg] = chromaOf(s.meanLinear);
      const b = BEFORE[L];
      expect(Math.abs(s.lum / b.lum - 1), `layer ${L}: luminance ${s.lum.toFixed(4)} against ${b.lum.toFixed(4)}`).toBeLessThanOrEqual(0.15);
      expect(Math.abs(cr - b.chroma[0]), `layer ${L}: red chromaticity`).toBeLessThanOrEqual(0.03);
      expect(Math.abs(cg - b.chroma[1]), `layer ${L}: green chromaticity`).toBeLessThanOrEqual(0.03);
      checked++;
    }
    expect(checked, 'SETUP: painted layers with a before').toBe(8);
  });

  it('no black holes: no texel darker than 0.35 of its layer\'s mean, but an ore\'s nugget and the lantern\'s iron', () => {
    let checked = 0, exempt = 0;
    for (const L of PAINTED) {
      const mean = layerStats(tex, L).lum;
      // The lantern's lit pane sets its mean, and the iron round it is meant to read dark against it.
      const ts = texels(L).filter((t) => !(isOre(L) && !isMatrix(t)) && !(L === BLOCK_ID.lantern && isMatrix(t)));
      exempt += SIZE * SIZE - ts.length;
      const dark = ts.filter((t) => lumOf(t) < 0.35 * mean);
      expect(dark.length, `layer ${L}: ${dark.length} texels darker than 0.35 x ${mean.toFixed(4)}, e.g. ${dark[0]}`).toBe(0);
      checked++;
    }
    expect(checked).toBe(PAINTED.length);
    expect(exempt, 'SETUP: no nugget texels were exempted').toBeGreaterThan(0.05 * ORE_TILES.length * SIZE * SIZE);
    expect(PAINTED, 'SETUP: the lantern is not painted').toContain(BLOCK_ID.lantern);
  });

  it('the ore glow sees nuggets and never stone', () => {
    let matrix = 0, nuggets = 0;
    for (const { layer: L } of ORE_TILES) {
      for (const t of texels(L).filter(isMatrix)) {
        expect(chroma(t), `layer ${L}: stone texel ${t} would glow`).toBeLessThan(NUGGET_CHROMA[0]);
        matrix++;
      }
    }
    for (const name of ['iron', 'gold', 'diamond']) {
      const own = texels(BLOCK_ID[name]).filter((t) => !isMatrix(t));
      expect(own.length, `${name}: nuggets cover 5% of the tile`).toBeGreaterThan(0.05 * SIZE * SIZE);
      const dull = own.filter((t) => chroma(t) <= NUGGET_CHROMA[1]);
      expect(dull.length, `${name}: ${dull.length} of ${own.length} nugget texels would not glow fully, e.g. ${dull[0]}`).toBe(0);
      nuggets += own.length;
    }
    expect(matrix, 'presence: stone texels were checked').toBeGreaterThan(SIZE * SIZE);
    expect(nuggets, 'presence: nugget texels were checked').toBeGreaterThan(0.05 * 3 * SIZE * SIZE);
  });
});

const { top, side, bottom } = FACE_ROLE;

describe('the face grammar: which layer each face of each block shows', () => {
  it('a trunk shows bark on its sides and its rings on both ends; every other block shows its own tile all round', () => {
    for (const id of Object.values(BLOCK_ID)) for (const role of [top, side, bottom]) {
      expect(faceLayer(id, role), `block ${id}, role ${role}`).toBe(id === BLOCK_ID.wood && role === side ? variantLayer('wood_side') : id);
    }
    expect(VARIANTS, 'the variants sit right above the id space, in declared order').toEqual(FACE_VARIANTS.map((_, i) => BLOCK_LAYER_COUNT + i));
  });

  it('a grammar naming a block the id space lacks throws, naming it, rather than dropping the write', () => {
    const { wood, ...noWood } = BLOCK_ID;
    expect(wood).toBe(BLOCK_ID.wood);
    expect(() => buildGrammar(noWood)).toThrow(/"wood"/);
    expect(() => buildGrammar(BLOCK_ID)).not.toThrow();
  });

  it('the derivation follows the id space: a new block id moves the variants up by one', () => {
    const next = BLOCK_LAYER_COUNT; // the first id no block has
    const g = buildGrammar({ ...BLOCK_ID, another: next });
    expect(g.BLOCK_LAYER_COUNT).toBe(next + 1);
    expect(g.variantLayer('wood_side')).toBe(next + 1);
    expect(g.TEXTURE_LAYER_COUNT).toBe(next + 1 + FACE_VARIANTS.length);
    expect(g.faceLayer(BLOCK_ID.wood, side)).toBe(next + 1);
    expect(g.faceLayer(next, side)).toBe(next);
    expect(BLOCK_LAYER_COUNT).toBe(Math.max(...Object.values(BLOCK_ID)) + 1);
  });

  it('the array is the block id space plus the declared variants', () => {
    expect(TEXTURE_LAYER_COUNT).toBe(BLOCK_LAYER_COUNT + FACE_VARIANTS.length);
    expect(tex.image.depth).toBe(TEXTURE_LAYER_COUNT);
    expect(LAYER_TILING.length).toBe(TEXTURE_LAYER_COUNT);
  });
});

describe('a trunk', () => {
  it('a wood side, as the face table names it, is bark: grain that runs up the trunk and wraps both ways', () => {
    const L = faceLayer(BLOCK_ID.wood, side);
    const s = layerStats(tex, L);
    expect(LAYER_TILING[L]).toBe('periodic');
    expect(Math.abs(s.lum / BEFORE[BLOCK_ID.wood].lum - 1), 'as light as the wood it stands for').toBeLessThanOrEqual(0.15);
    expect(s.stepV, `the grain runs up the trunk: steps across ${s.stepU.toFixed(3)}, along ${s.stepV.toFixed(3)}`)
      .toBeLessThan(0.5 * s.stepU);
  });
});
