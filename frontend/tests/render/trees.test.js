// The grown trees (render/trees): the arrays the renderer is handed, and which trees each frame deals to which draw.
import { describe, it, expect, vi } from 'vitest';
import * as THREE from 'three';
import { growTree, VARIANTS } from '../../src/render/trees/growTree.js';
import { plainLayers, LAYERS, FIRST_BARK } from '../../src/render/trees/leafLayers.js';
import { createForest, levelShares, makeTree, LEVEL_AT, TREE_SHADOW_REACH } from '../../src/render/trees/forest.js';
import { LEAN_PART } from '../../src/devtest/leanScene.js';
import { greatTreesAround } from '../../src/render/trees/greatTrees.js';
import { plantChunk, greatTreesNear } from '../../src/world/treePlanting.js';
import { isLandmarkChunk } from '../../src/world/landmarks.js';
import { makeWorldNoise, vegRandom } from '../../src/world/worldNoise.js';
import { columnSurface } from '../../src/world/columnSurface.js';
import { createTreeStage } from '../../src/render/TreeField.jsx';
import { LEAFLESS } from '../../src/render/trees/treeGeometry.ts';
import { crowns } from '../../src/render/sward/crowns.ts';
import { createLoadedTrees } from '../../src/world/loadedTrees.js';
import { TREE_KIND, TREE_KINDS } from '../../src/world/treeKinds.js';

// What one tree may cost at each level: a wood holds some 15 near, 60 mid and 200 far in view, each drawn again for its
// shadow. The great tree stands alone and is paid for once.
const BUDGET = [7500, 2300, 800];
const GREAT_BUDGET = [22000, 6300, 2300];

describe('a grown tree', () => {
  it.each(TREE_KINDS)('%s: every shape stands on its foot, inside the space the forest keeps for it, within budget', (kind) => {
    for (let v = 0; v < VARIANTS[kind]; v++) {
      let last = Infinity;
      for (const level of [0, 1, 2]) {
        const g = growTree(kind, v, level), n = g.place.length / 5, name = `${kind} ${v} level ${level}`;
        expect(g.place.every(Number.isFinite), name).toBe(true);
        expect(g.look.length).toBe(n * 16);
        expect(n, `${name}: a 16-bit index`).toBeLessThan(65536);
        expect(g.index.every((i) => i < n), name).toBe(true);
        let low = 9;
        for (let i = 1; i < g.place.length; i += 5) low = Math.min(low, g.place[i]);
        expect(low, `${name}: its foot leaves no gap on a slope`).toBeLessThan(-0.2);
        const triangles = g.index.length / 3;
        expect(triangles, `${name}: ${triangles} triangles`).toBeLessThanOrEqual((kind === 'great' ? GREAT_BUDGET : BUDGET)[level]);
        expect(triangles, `${name} is lighter than the level before`).toBeLessThan(last);
        last = triangles;
        // The forest looks for a tree by its kind's span: a shape outside it would vanish at the screen's edge.
        const t = makeTree(0, 0, 0, TREE_KIND[kind], 0.4);
        expect(g.height * t.scale, name).toBeLessThanOrEqual(t.tall * 1.13);
        expect(g.reach * t.scale, name).toBeLessThanOrEqual(t.wide * 1.13);
      }
    }
  });

  it('grows the same tree every time', () => {
    expect(growTree('oak', 1, 1)).toEqual(growTree('oak', 1, 1));
    expect(growTree('oak', 1, 1).place).not.toEqual(growTree('oak', 2, 1).place);
  });

  it('keeps a jungle tree\'s hanging vines where they reach the ground as the player walks up to it', () => {
    const feet = (v, level) => {
      const g = growTree('jungle', v, level), out = [];
      for (let i = 0; i < g.place.length / 5; i++) if (g.place[i * 5 + 1] < -0.15 && !g.look[i * 16 + 13]) out.push([g.place[i * 5], g.place[i * 5 + 2]]);
      return out;
    };
    for (let v = 0; v < VARIANTS.jungle; v++) {
      const near = feet(v, 0), mid = feet(v, 1), gap = (from, to) => Math.max(...from.map(([x, z]) => Math.min(...to.map(([p, q]) => Math.hypot(x - p, z - q)))));
      expect(near.length).toBeGreaterThan(20);
      expect(Math.max(gap(near, mid), gap(mid, near)), `jungle ${v}: metres that one jumps`).toBeLessThan(0.5);
    }
  });

  it('is wound so its bark faces out', () => {
    const g = growTree('oak', 0, 0), p = (i) => new THREE.Vector3().fromArray(g.place, i * 5);
    let out = 0, bark = 0;
    for (let t = 0; t < g.index.length; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => g.index[t + k]);
      if (g.look[a * 16 + 13] > 0 || p(a).y > 2 || p(a).y < 0.3) continue; // the trunk alone
      const n = p(b).sub(p(a)).cross(p(c).sub(p(a)));
      if (n.length() < 1e-9) continue;
      bark += 1;
      if (n.x * p(a).x + n.z * p(a).z > 0) out += 1;
    }
    expect(bark).toBeGreaterThan(20);
    expect(out / bark).toBeGreaterThan(0.95);
  });
});

describe('the leaves\' mips', () => {
  it('keep as much of a card at every size, so a far crown is no thinner than a near one', () => {
    const levels = plainLayers(128).detail;
    const share = ({ data, width }, l) => {
      let n = 0;
      for (let i = 0; i < width * width; i++) if (data[(l * width * width + i) * 4 + 3] > 127) n += 1;
      return n / (width * width);
    };
    expect(levels.at(-1).width).toBe(1);
    for (let l = 0; l < FIRST_BARK; l++) {
      const full = share(levels[0], l);
      expect(full, LAYERS[l]).toBeGreaterThan(0.04);
      for (const level of levels.slice(1, 5)) expect(Math.abs(share(level, l) - full), `${LAYERS[l]} at ${level.width}`).toBeLessThan(0.05);
    }
  });
});

const KEY = [0.6, 0.5, 0.2].map((v) => v / Math.hypot(0.6, 0.5, 0.2));
const look = (x, y, z) => {
  const c = new THREE.PerspectiveCamera(75, 16 / 9, 0.1, 500);
  c.position.set(0, 2, 0);
  c.lookAt(x, y, z);
  c.updateMatrixWorld();
  return c;
};
const field = (...spots) => { const l = createLoadedTrees(); l.set('0_0', new Float32Array(spots.flat())); return l; };
const dealt = (forest, shadow) => [...forest.draws.values()].filter((d) => d.shadow === shadow).flatMap((d) => d.trees.slice(0, d.count).map((t, i) => ({ x: t.x, level: d.level, share: d.shares[i] })));

describe('the forest', () => {
  it('two levels share a crossing tree and leave no pixel to both or neither', () => {
    const at = LEVEL_AT.high;
    let crossings = 0;
    for (let d = 0; d < 90; d += 0.25) {
      const [a, share, b, other] = levelShares(d, at);
      expect(share).toBeGreaterThan(0);
      if (b < 0) { expect(share).toBe(1); continue; }
      crossings += 1;
      expect(b).toBe(a + 1);
      expect(other).toBeCloseTo(-share, 9); // it draws where the noise is at or over the other's share
    }
    expect(crossings).toBeGreaterThan(20);
    expect([levelShares(2, at)[0], levelShares(40, at)[0], levelShares(80, at)[0]]).toEqual([0, 1, 2]);
  });

  it('deals the trees in view, nearest shapes near, and a tree behind the eye only as the shadow it throws into view', () => {
    const f = createForest();
    // Looking away from the sun: the tree 8 m behind throws its shadow forward past the eye; the one 70 m behind does not reach.
    const ahead = [-1, 0, -0.35];
    const spots = [[-12, 0, -4], [-34, 0, -12], [-70, 0, -24], [8, 0, 3], [70, 0, 24]].map(([x, y, z], i) => [x, y, z, TREE_KIND.oak, 0.1 + i * 0.17]);
    f.sync(field(...spots));
    f.deal(look(ahead[0] * 10, 2, ahead[2] * 10), KEY, LEVEL_AT.high, 5);
    const seen = dealt(f, false), cast = dealt(f, true).map((d) => d.x);
    expect(seen.filter((d) => d.share > 0).map((d) => d.x).sort((a, b) => a - b)).toEqual([-70, -34, -12]);
    expect(seen.find((d) => d.x === -12).level).toBe(0);
    expect(seen.find((d) => d.x === -70).level).toBe(2);
    expect(cast).toContain(8);
    expect(cast).not.toContain(70);
    expect(TREE_SHADOW_REACH).toBeGreaterThan(20);
  });

  it('says when the casting trees change, so the shadow is drawn again, and only then', () => {
    const f = createForest(), l = field([-12, 0, -4, TREE_KIND.oak, 0.2]);
    f.sync(l);
    const c = look(-10, 2, -3);
    f.deal(c, KEY, LEVEL_AT.high, 0);
    f.deal(c, KEY, LEVEL_AT.high, 1);
    expect(f.deal(c, KEY, LEVEL_AT.high, 1.1)).toBe(false);
    l.set('1_0', new Float32Array([-15, 0, 0, TREE_KIND.pine, 0.3]));
    expect(f.sync(l)).toBe(true);
    expect(f.deal(c, KEY, LEVEL_AT.high, 2)).toBe(true);
  });

  it('follows the loaded chunks: a new tree comes in, a chunk meshed again keeps its trees as they were, an unloaded one goes', () => {
    const f = createForest(), l = field([-12, 0, -4, TREE_KIND.oak, 0.2], [-14, 0, 2, TREE_KIND.oak, 0.6]);
    const c = look(-10, 2, -1);
    f.sync(l);
    f.deal(c, KEY, LEVEL_AT.high, 10);
    const size = () => f.trees[0].data[3] / f.trees[0].scale;
    expect(size(), 'a tree just loaded is not there in full').toBeLessThan(0.01);
    f.deal(c, KEY, LEVEL_AT.high, 10.3);
    expect(size()).toBeGreaterThan(0.3);
    expect(size()).toBeLessThan(1);
    f.deal(c, KEY, LEVEL_AT.high, 12);
    expect(size()).toBe(1);
    // One is felled: the chunk's array comes again without it.
    l.set('0_0', new Float32Array([-12, 0, -4, TREE_KIND.oak, 0.2]));
    f.sync(l);
    f.deal(c, KEY, LEVEL_AT.high, 20);
    expect(dealt(f, false)).toEqual([{ x: -12, level: 0, share: 1 }]);
    expect(size(), 'it does not grow in again').toBe(1);
    l.delete('0_0');
    f.sync(l);
    f.deal(c, KEY, LEVEL_AT.high, 21);
    expect(dealt(f, false)).toEqual([]);
  });

  it('a great tree is drawn from afar until its own chunk brings it', () => {
    const f = createForest(), l = createLoadedTrees();
    f.sync(l);
    f.setGreats([{ x: -400, y: 0, z: 0, seed: 0.5 }], TREE_KIND.great);
    const c = look(-10, 6, 0);
    f.deal(c, KEY, LEVEL_AT.high, 1);
    expect(dealt(f, false)).toEqual([{ x: -400, level: 2, share: 1 }]);
    l.set('-25_0', new Float32Array([-400, 0, 0, TREE_KIND.great, 0.5]));
    f.sync(l);
    f.setGreats([{ x: -400, y: 0, z: 0, seed: 0.5 }], TREE_KIND.great);
    expect(f.trees.length).toBe(1);
    f.deal(c, KEY, LEVEL_AT.high, 1.02);
    expect(f.trees[0].data[3], 'it stands at its full size, and does not grow in again').toBe(f.trees[0].scale);
  });
});

it('a great tree seen from afar stands exactly where its chunk will plant it', () => {
  const [home] = greatTreesAround(12345, 0, 0, 230);
  const { noise2D } = makeWorldNoise(12345), cx = Math.floor(home.x / 16), cz = Math.floor(home.z / 16);
  const surfaceAt = (x, z) => { const s = columnSurface(noise2D, x, z); return { y: s.surfaceY, block: s.surfaceBlock }; };
  const planted = plantChunk({ noise2D, hash: (x, z, salt) => vegRandom(12345, x, z, salt), cx, cz, surfaceAt }).find((t) => t.kind === 'great');
  expect([planted.x + 0.5, planted.z + 0.5, planted.seed]).toEqual([home.x, home.z, home.seed]);
});

it('a great tree a shrine or an arch stands in is no more seen from afar than planted, and no other takes its place', () => {
  const seed = 12345, { noise2D } = makeWorldNoise(seed), hash = (x, z, salt) => vegRandom(seed, x, z, salt);
  const all = greatTreesNear(noise2D, hash, 0, 0, 6000);
  const inStone = all.filter((t) => isLandmarkChunk(Math.floor(t.x / 16), Math.floor(t.z / 16)));
  expect(inStone.length, 'SETUP: no great tree falls on a landmark').toBeGreaterThan(0);
  const seen = new Set(greatTreesAround(seed, 0, 0, 6000).map((t) => `${t.x - 0.5},${t.z - 0.5}`));
  for (const t of inStone) expect(seen.has(`${t.x},${t.z}`), `the one at (${t.x}, ${t.z})`).toBe(false);
  expect([...seen].filter((k) => !all.some((t) => `${t.x},${t.z}` === k))).toEqual([]);
});

it('the great trees in sight are looked for once: whoever flies over the land asks again with every chunk that comes', () => {
  const { noise2D } = makeWorldNoise(12345), hash = (x, z, salt) => vegRandom(12345, x, z, salt);
  let asked = 0;
  const land = (x, z) => { asked++; return noise2D(x, z); }, first = greatTreesNear(land, hash, 0, 0, 1100);
  expect(asked, 'SETUP: it reads the land').toBeGreaterThan(100);
  asked = 0;
  expect(greatTreesNear(land, hash, 20, 0, 1100).filter((t) => first.includes(t)).length).toBeGreaterThan(5);
  expect(asked).toBe(0);
});

const LEAVES = Object.fromEntries(['detail', 'relief'].map((k) => [k, [{ data: new Uint8Array(4 * 4 * 4), width: 4, height: 4 }]]));
describe('the stage', () => {
  /** The worker's answer to an ask for a shape. */
  const grows = ({ kind, variant, level }) => (level === LEAFLESS
    ? { type: 'shape', shape: `${kind}-${variant}`, from: level, grown: [growTree(kind, variant, 0, true), growTree(kind, variant, 1, true)], twigs: growTree(kind, variant, 0, true).twigs }
    : { type: 'shape', shape: `${kind}-${variant}`, from: level, grown: [growTree(kind, variant, level)] });
  it('grows a shape once, when its first tree is seen, and mounts its draws under names the lean scene knows', () => {
    const asked = [], group = new THREE.Group();
    const stage = createTreeStage({ group, grow: (m) => asked.push(m) });
    const loaded = field([-12, 0, -4, TREE_KIND.oak, 0.2], [-14, 0, 2, TREE_KIND.oak, 0.2]);
    const frame = (now) => stage.frame({ camera: look(-10, 2, -1), loaded, tier: 'high', key: KEY, now, time: now });
    frame(0);
    frame(1);
    const shapes = asked.filter((m) => m.type === 'shape');
    expect(asked[0]).toEqual({ type: 'layers' });
    expect(shapes.map((m) => [m.kind, m.level]), 'two trees of one shape: as it stands near, and as it casts').toEqual([['oak', 0], ['oak', 1]]);
    expect(group.children).toEqual([]);
    stage.told({ type: 'layers', layers: LEAVES });
    shapes.forEach((m) => stage.told(grows(m)));
    frame(3);
    expect(group.children.map((c) => c.name)).toEqual(['trees', 'tree-shadows']);
    for (const c of group.children) expect(c.name).toMatch(LEAN_PART);
    const { list, count } = group.children[0].pieces;
    expect([count, list[1]], 'one shape, placed twice').toEqual([1, 2]);
    stage.dispose();
    expect(group.children).toEqual([]);
  });

  it('asks a second worker for what the first was lost with, and for nothing it had sent', () => {
    let asked = [];
    const stage = createTreeStage({ group: new THREE.Group(), grow: (m) => asked.push(m) });
    const loaded = field([-12, 0, -4, TREE_KIND.oak, 0.2]);
    const frame = (now) => stage.frame({ camera: look(-10, 2, -1), loaded, tier: 'high', key: KEY, now, time: now });
    frame(0);
    frame(1);
    const first = asked;
    expect(first.map((m) => m.type), 'SETUP: the stage asked for no shape').toContain('shape');
    asked = [];
    stage.again();
    frame(2);
    expect(asked).toEqual(first.filter((m) => m.type === 'shape')); // the leaves' pictures come by another way
    stage.told({ type: 'layers', layers: LEAVES });
    for (const m of first) if (m.type === 'shape') stage.told(grows(m));
    asked = [];
    stage.again();
    frame(3);
    expect(asked).toEqual([]);
    stage.dispose();
  });

  it('where leaves are drawn as leaves, grows a near tree once more without its leaves, and later ones that way alone', () => {
    const asked = [], stage = createTreeStage({ group: new THREE.Group(), grow: (m) => { if (m.type === 'shape') asked.push(m); } });
    const loaded = field([-12, 0, -4, TREE_KIND.oak, 0.2], [-140, 0, -4, TREE_KIND.oak, 0.2]), levels = () => asked.splice(0).map((m) => m.level).sort();
    const frame = (now, x = -10) => stage.frame({ camera: look(x, 2, -1), loaded, tier: 'high', key: KEY, now, time: now });
    const answer = (m) => stage.told(grows(m));
    vi.stubGlobal('location', { search: '?grass=thick' });
    try {
      stage.told({ type: 'layers', layers: LEAVES });
      frame(0);
      const wood = [...asked];
      expect(levels(), 'on a first visit the leaves on cards come first').toEqual([0, 1, 2]);
      crowns.due = true;
      wood.forEach(answer);
      frame(1);
      const leafless = [...asked];
      expect(levels()).toEqual([LEAFLESS]);
      stage.again();
      frame(1);
      expect(levels(), 'of a second worker too').toEqual([LEAFLESS]);
      leafless.forEach(answer);
      crowns.on = true;
      frame(2);
      expect(crowns.count, 'its leaves').toBeGreaterThan(0);
      expect(levels(), 'nothing is grown twice').toEqual([]);
      expect(stage.forest.draws.size, 'SETUP: near and far').toBeGreaterThan(2);
      loaded.set('9_9', new Float32Array([-14, 0, 2, TREE_KIND.birch, 0.2]));
      frame(3);
      expect(levels(), 'with its leaves on cards none is grown any more, but for its shadow').toEqual([1, LEAFLESS]);
    } finally { crowns.due = crowns.on = false; stage.dispose(); vi.unstubAllGlobals(); }
  });
});
