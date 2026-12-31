import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { biomeShares } from '../../src/world/coverBiomes.js';
import { pickBiome, BIOME_NAMES } from '../../src/world/biomeTable.js';
import { COVER_KIND, COVER_KINDS, PROP_STRIDE } from '../../src/world/coverKinds.js';
import { CHUNK_SIZE, voxelIndex } from '../../src/world/chunkLayout.js';
import { APRON, SPAN } from '../../src/world/smoothMesher.js';
import { coverProps } from '../../src/world/coverProps.js';
import { coverTile } from '../../src/world/coverTile.js';
import { SOLIDS, withSolids } from '../../src/world/coverSolids.js';
import { coverModel } from '../../src/render/coverModels.js';
import { CORNER, coverMade } from '../../src/render/coverMade.ts';
import { propLists, listProps } from '../../src/render/propLists.js';
import { createCoverMap, COVER_SIZE } from '../../src/render/coverMap.js';
import { LEVELS, PATCH, bladeShare, choosePatches, levelBlades, patchBlades } from '../../src/render/grassPatch.js';
import { TIERS } from '../../src/render/quality.js';

/** WHAT GROWS ON THE LAND: the pieces a player would miss if they broke. How it looks is for the eye. */

describe('the soft biomes', () => {
  it('sum to one, and away from an edge are the one biome the world picks there', () => {
    let sure = 0;
    for (let t = 0; t <= 1; t += 0.05) for (let m = 0; m <= 1; m += 0.05) for (const c of [-0.3, 0.3]) {
      const s = biomeShares(t, m, c);
      expect(s.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 5);
      const most = s.indexOf(Math.max(...s));
      if (s[most] < 0.99) continue;
      sure++;
      expect(BIOME_NAMES[most], `t ${t.toFixed(2)} m ${m.toFixed(2)} c ${c}`).toBe(pickBiome(t, m, c).name);
    }
    expect(sure).toBeGreaterThan(300);
  });
});

describe('the models', () => {
  it('come from their worker as the card takes them, each corner with the number of its own kind', () => {
    const names = COVER_KINDS.map((k) => k.name), { kinds, leafy } = coverMade(names), kindOf = ({ points }) => new Set(points.filter((_, i) => i % CORNER === CORNER - 1));
    kinds.forEach(({ near, far }, k) => { for (const piece of [near, far]) { expect([...kindOf(piece)]).toEqual([k]); expect(Math.max(...piece.index)).toBeLessThan(piece.points.length / CORNER); } });
    for (const { kind, name, near } of leafy) { expect(names[kind]).toBe(name); expect([...kindOf(near)]).toEqual([kind]); expect(near.index.length).toBeLessThan(kinds[kind].near.index.length); }
  });
  it('are all there, sound, and light enough to stand in hundreds', () => {
    for (const kind of COVER_KINDS) {
      const { near, far } = coverModel(kind.name);
      for (const part of [near, far]) {
        const n = part.position.length / 3;
        expect(Math.max(...part.index), kind.name).toBeLessThan(n);
        for (const k of ['position', 'normal', 'color', 'fx']) expect(part[k].every(Number.isFinite), `${kind.name} ${k}`).toBe(true);
      }
      expect(near.triangles, kind.name).toBeLessThan(2200);
      expect(far.triangles, kind.name).toBeLessThan(500);
      expect(far.triangles, kind.name).toBeLessThan(near.triangles);
    }
  });
});

const tileOf = (level, density) => {
  const n = CHUNK_SIZE * CHUNK_SIZE;
  const shape = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) shape[i * 4 + 3] = density;
  return { height: new Float32Array(n).fill(level), shape, tip: new Uint8Array(n * 4), root: new Uint8Array(n * 4), mat: new Uint8Array(n * 4), wild: new Uint8Array(n * 4), bloom: new Uint8Array(n * 4) };
};

describe('a chunk of grass', () => {
  it('stands on every column but one whose neighbour has sunk, so none hangs in the air over a cave\'s mouth', () => {
    const top = 70, columns = { surface: new Float32Array(SPAN * SPAN).fill(top + 1), topY: new Int32Array(SPAN * SPAN).fill(top), top: new Uint8Array(SPAN * SPAN).fill(1) };
    const ground = new Uint8Array(CHUNK_SIZE * CHUNK_SIZE * 32).fill(255), blocks = new Uint8Array(CHUNK_SIZE * CHUNK_SIZE * 256);
    // far from the village, in a wood
    const grass = () => { const { shape } = coverTile({ cx: 200, cz: 300, noise2D: () => 0.1, columns, blocks, ground }); return (x, z) => shape[(z * CHUNK_SIZE + x) * 4 + 3]; };
    const before = grass(), i = voxelIndex(8, top, 8);
    expect(before(8, 8)).toBeGreaterThan(20);
    ground[i >> 3] &= ~(1 << (i & 7));
    const after = grass();
    for (let z = 4; z < 13; z++) for (let x = 4; x < 13; x++) {
      if (Math.max(Math.abs(x - 8), Math.abs(z - 8)) < 2) expect(after(x, z), `${x},${z}`).toBe(0);
      else expect(after(x, z), `${x},${z}`).toBe(before(x, z));
    }
  });
});

it('the way into a cave is bare to the earth where no blade may stand, and no lawn', () => {
  const top = 70, columns = { surface: new Float32Array(SPAN * SPAN).fill(top + 1), topY: new Int32Array(SPAN * SPAN).fill(top), top: new Uint8Array(SPAN * SPAN).fill(1) };
  const ground = new Uint8Array(CHUNK_SIZE * CHUNK_SIZE * 32).fill(255), blocks = new Uint8Array(CHUNK_SIZE * CHUNK_SIZE * 256);
  const inside = Float32Array.from({ length: CHUNK_SIZE * CHUNK_SIZE }, (_, i) => (i % CHUNK_SIZE < 8 ? -0.6 : -9)); // the west half lies just over its air
  const { shape, wild } = coverTile({ cx: 200, cz: 300, noise2D: () => 0.1, columns, blocks, ground, cave: { y0: top, y1: top + 1, inside } });
  const at = (x) => { const o = (8 * CHUNK_SIZE + x) * 4; return { grass: shape[o + 3] > 20, earth: wild[o + 3] > 180 }; };
  expect([at(3), at(12)]).toEqual([{ grass: false, earth: true }, { grass: true, earth: false }]);
});

it('no lily lies on the ice: a swamp\'s still water has its pads, and none where it freezes', () => {
  const cells = CHUNK_SIZE * CHUNK_SIZE, flat = (v) => new Float32Array(cells).fill(v), blocks = new Uint8Array(cells * 256).fill(9);
  const columns = { surface: new Float32Array(SPAN * SPAN).fill(26.4), topY: new Int16Array(SPAN * SPAN).fill(26) };
  const pads = (beside) => {
    const shares = new Float32Array(cells * BIOME_NAMES.length);
    for (let i = 0; i < cells; i++) for (const name of ['swamp', beside]) shares[i * BIOME_NAMES.length + BIOME_NAMES.indexOf(name)] = 0.5;
    const { starts } = coverProps({ cx: 0, cz: 0, noise2D: () => 0.9, columns, blocks, tile: { height: flat(26.4), shape: new Uint8Array(cells * 4), site: { shares, ny: flat(1), clear: flat(1), whole: flat(1), dry: flat(0) } }, trees: [], cacti: [] });
    return starts[COVER_KIND.lilypads + 1] - starts[COVER_KIND.lilypads];
  };
  expect(pads('jungle')).toBeGreaterThan(3);
  expect(pads('snow')).toBe(0);
});

describe('the cover map', () => {
  it('is mown where a blade goes, once, and stands as it was everywhere else', () => {
    const map = createCoverMap(), tile = tileOf(50, 200);
    tile.shape.forEach((_, i) => { if (i % 4 === 2) tile.shape[i] = 160; });
    map.sync({ version: 1, chunks: new Map([['-1_2', { tile }]]) });
    const before = map.textures.shape.version, stood = map.tall(-9, 40);
    expect(stood).toBeCloseTo(1, 1);
    expect(map.mow(-8.5, 40.5, 0.75, 0.2)).toBe(true);
    expect(map.tall(-8.5, 40.5)).toBeCloseTo(0.2, 1);
    expect(map.tall(-6.5, 40.5)).toBe(stood);
    expect(map.textures.shape.version).toBe(before + 1);
    expect(map.mow(-8.5, 40.5, 0.75, 0.2), 'the card is sent nothing for grass that is down already').toBe(false);
    expect(map.textures.shape.version).toBe(before + 1);
    expect(map.tall(300, 300), 'none grows where nothing is loaded').toBe(0);
    // Dug beside, the chunk is written again, and what was cut stays cut; gone and come back, it has grown.
    map.sync({ version: 2, chunks: new Map([['-1_2', { tile }]]) });
    expect(map.tall(-8.5, 40.5)).toBeCloseTo(0.2, 1);
    map.sync({ version: 3, chunks: new Map() });
    map.sync({ version: 4, chunks: new Map([['-1_2', { tile }]]) });
    expect(map.tall(-8.5, 40.5)).toBe(stood);
  });
  it('comes up again a while after it was cut, a little at a time, and then costs nothing', () => {
    const map = createCoverMap(), tile = tileOf(50, 200), pass = (s) => { for (let t = 0; t < s; t += 0.5) map.grow(0.5); };
    tile.shape.forEach((_, i) => { if (i % 4 === 2) tile.shape[i] = 160; });
    map.sync({ version: 1, chunks: new Map([['-1_2', { tile }]]) });
    const stood = map.tall(-8.5, 40.5);
    map.mow(-8.5, 40.5, 0.75, 0);
    pass(40);
    expect(map.tall(-8.5, 40.5), 'the mark of the fight lies there').toBe(0);
    pass(25);
    const half = map.tall(-8.5, 40.5);
    expect(half).toBeGreaterThan(stood * 0.3);
    expect(half).toBeLessThan(stood * 0.7);
    map.sync({ version: 2, chunks: new Map([['-1_2', { tile }]]) }); // dug beside
    expect(map.tall(-8.5, 40.5)).toBeCloseTo(half, 1);
    pass(30);
    expect(map.tall(-8.5, 40.5)).toBe(stood);
    const sent = map.textures.shape.version;
    pass(30);
    expect(map.textures.shape.version).toBe(sent);
  });
  it('holds a chunk where every shader looks for it, and forgets its grass when it goes, unless another took its place', () => {
    const map = createCoverMap();
    const loaded = { version: 1, chunks: new Map([['-1_2', { tile: tileOf(50, 200) }]]) };
    expect(map.sync(loaded)).toBe(true);
    const texel = (x, z) => (((z % COVER_SIZE) + COVER_SIZE) % COVER_SIZE) * COVER_SIZE + (((x % COVER_SIZE) + COVER_SIZE) % COVER_SIZE);
    expect(map.textures.height.image.data[texel(-16, 32)]).toBe(50);
    expect(map.low[map.square(-16, 32)]).toBe(50);
    expect(map.low[map.square(0, 32)], 'no grass next door').toBe(Infinity);
    // The chunk a map's width east lands on the same texels: the old one's leaving must not mow it.
    loaded.chunks = new Map([[`${COVER_SIZE / CHUNK_SIZE - 1}_2`, { tile: tileOf(70, 90) }]]);
    loaded.version = 2;
    map.sync(loaded);
    loaded.version = 3;
    map.sync(loaded);
    expect(map.textures.shape.image.data[texel(-16, 32) * 4 + 3]).toBe(90);
    loaded.chunks = new Map();
    loaded.version = 4;
    map.sync(loaded);
    expect(map.textures.shape.image.data[texel(-16, 32) * 4 + 3]).toBe(0);
    expect(map.low[map.square(-16, 32)]).toBe(Infinity);
  });
});

/** The patches a level camera at (0, 51.7, 0) turned to `heading` draws, on a flat field, with a tier's row. */
function field(row, heading) {
  const camera = new THREE.PerspectiveCamera(75, 16 / 10, 0.1, 1000);
  camera.position.set(0, 51.7, 0);
  camera.lookAt(Math.sin(heading) * 10, 51, -Math.cos(heading) * 10);
  camera.updateMatrixWorld();
  camera.updateProjectionMatrix();
  const frustum = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  const out = LEVELS.map(() => new Float32Array(2000)), counts = new Int32Array(LEVELS.length);
  choosePatches({ x: 0, z: 0, end: row.end, frustum, map: { square: () => 0, low: [50], high: [50] }, out, counts });
  return { out, counts };
}

describe('the grass', () => {
  it('fills the view and leaves what is behind it alone', () => {
    const { out, counts } = field(TIERS.high.grass, 0);
    let ahead = 0, behind = 0;
    counts.forEach((n, l) => { for (let i = 0; i < n; i++) { if (out[l][i * 2 + 1] < -8) ahead++; else if (out[l][i * 2 + 1] > 8) behind++; } });
    expect(ahead).toBeGreaterThan(200);
    expect(behind).toBe(0);
  });

  it('costs each tier no more than it can pay, in triangles a frame', () => {
    const weigh = ({ blades, near, end }) => {
      const total = blades * PATCH * PATCH;
      let worst = 0;
      for (let h = 0; h < 6.28; h += 0.4) {
        const { counts } = field({ end }, h);
        worst = Math.max(worst, counts.reduce((a, n, l) => a + n * levelBlades(l, total, near) * (LEVELS[l].cuts * 2 - 1), 0));
      }
      return worst;
    };
    const cost = { low: weigh(TIERS.low.grass), med: weigh(TIERS.med.grass), high: weigh(TIERS.high.grass) };
    expect(cost.low, JSON.stringify(cost)).toBeLessThan(75_000);
    expect(cost.med, JSON.stringify(cost)).toBeLessThan(200_000);
    expect(cost.high, JSON.stringify(cost)).toBeLessThan(450_000);
  });

  it('keeps every blade a level may be asked for, so none is missing as the eye walks in', () => {
    const { near } = TIERS.high.grass, total = 1000;
    LEVELS.forEach(({ from }, l) => expect(levelBlades(l, total, near)).toBeGreaterThanOrEqual(Math.floor(total * bladeShare(from, near))));
  });

  it('spreads any first part of its blades over the whole patch', () => {
    const { foot } = patchBlades(400);
    const seen = new Set();
    for (let i = 0; i < 80; i++) seen.add(`${Math.floor((foot[i * 4] / PATCH) * 4)},${Math.floor((foot[i * 4 + 1] / PATCH) * 4)}`);
    expect(seen.size).toBeGreaterThanOrEqual(15);
  });
});

describe('the lists of what stands on the land', () => {
  const props = (k, n) => {
    const starts = new Uint32Array(COVER_KINDS.length + 1).fill(0);
    for (let i = k + 1; i < starts.length; i++) starts[i] = n;
    return { data: new Float32Array(n * PROP_STRIDE).fill(k + 1), starts };
  };
  it('take a near chunk in detail, a far one lightly, one out of view only for its shadow', () => {
    const bush = COVER_KINDS.findIndex((k) => k.name === 'bush'), daisy = COVER_KINDS.findIndex((k) => k.name === 'daisy');
    const lists = propLists();
    const chunk = (cx, k, seen) => ({ cx, cz: 0, props: props(k, 100), seen });
    listProps(lists, [chunk(0, bush, true), chunk(3, bush, true), chunk(-2, bush, false), chunk(-2, daisy, false), chunk(9, daisy, true)], { x: 8, z: 8, scale: 1 });
    expect([lists[bush][0].count, lists[bush][1].count]).toEqual([100, 200]);
    expect([lists[daisy][0].count, lists[daisy][1].count]).toEqual([0, 0]);
    expect(lists[bush][1].data.subarray(0, 200 * PROP_STRIDE).every((v) => v === bush + 1)).toBe(true);
  });
});

describe('what a body cannot walk through', () => {
  it('is closed, faces out, and stands where its model does, tilted or not', () => {
    const k = COVER_KINDS.findIndex((c) => c.name === 'boulderA');
    const starts = new Uint32Array(COVER_KINDS.length + 1);
    for (let i = k + 1; i < starts.length; i++) starts[i] = 2;
    const data = new Float32Array(2 * PROP_STRIDE);
    data.set([20, 50, 24, 1.2, 0.7, 0.2, -0.3], 0);
    data.set([25, 50, 24, 0.5, 0, 0, 0], PROP_STRIDE); // small enough to step over: not solid
    const { positions: p, indices } = withSolids(null, { data, starts }, 1, 1);
    const at = (i) => new THREE.Vector3().fromArray(p, i * 3);
    let volume = 0;
    const edges = new Map();
    for (let t = 0; t < indices.length; t += 3) {
      const [a, b, c] = indices.subarray(t, t + 3);
      volume += at(a).dot(at(b).cross(at(c))) / 6;
      for (const [u, v] of [[a, b], [b, c], [c, a]]) edges.set(`${u}_${v}`, (edges.get(`${u}_${v}`) ?? 0) + 1);
    }
    expect(volume, 'inside out').toBeGreaterThan(0.5);
    expect(volume, 'one boulder, not two').toBeLessThan(3);
    for (const e of edges.keys()) expect(edges.has(e.split('_').reverse().join('_')), `open at ${e}`).toBe(true);
    const box = new THREE.Box3().setFromArray(p);
    expect(box.getCenter(new THREE.Vector3()).distanceTo(new THREE.Vector3(4, 50.4, 8))).toBeLessThan(0.6);
  });

  it('stops a body where it is seen to stand, and holds one up at its top', () => {
    const drawn = (position, index) => new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(position), 3)).setIndex([...index]), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    /** How far out from (0, y, 0) it reaches, the mean of both ways along an axis. */
    const reach = (mesh, axis, y, ways = [1, -1]) => ways.reduce((sum, w) => {
      const from = axis.clone().multiplyScalar(5 * w).setY(axis.y ? 5 : y);
      return sum + 5 - (new THREE.Raycaster(from, axis.clone().multiplyScalar(-w)).intersectObject(mesh)[0]?.distance ?? 5);
    }, 0) / ways.length;
    const x = new THREE.Vector3(1, 0, 0), up = new THREE.Vector3(0, 1, 0), z = new THREE.Vector3(0, 0, 1);
    const sizes = (m) => ({ top: reach(m, up, 0, [1]), footX: reach(m, x, 0.1), footZ: reach(m, z, 0.1), middleX: reach(m, x, 0.4), middleZ: reach(m, z, 0.4) });
    for (const { kind } of SOLIDS) {
      const { name } = COVER_KINDS[kind], { near } = coverModel(name), data = new Float32Array(PROP_STRIDE);
      data.set([8, 0, 8, 1]);
      const solid = withSolids(null, { data, starts: COVER_KINDS.map((_, k) => +(k > kind)).concat(1) }, 0, 0);
      const met = drawn(solid.positions, solid.indices), seen = sizes(drawn(near.position, near.index));
      met.geometry.translate(-8, 0, -8);
      for (const [where, m] of Object.entries(sizes(met))) expect(Math.abs(m - seen[where]), `${name}, ${where}: ${seen[where].toFixed(2)} m seen, ${m.toFixed(2)} m met`).toBeLessThan(0.1);
    }
  });
});
