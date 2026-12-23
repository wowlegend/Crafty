import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import {
  FAR_WATER_SINK, FAR_OUTER, FAR_RECENTRE, FAR_CANOPY, FAR_CANOPY_HEIGHT, FAR_WATER_LINEAR,
  farInnerRadius, snapCentre, layerMeanLinear, farColumn, farFieldGeometry, farFieldVertices, farFieldIndex, carriesCanopy,
  farFieldVertexSteps, horizonInnerRadius, HORIZON_OUTER, HORIZON_RECENTRE, FAR_SKIRT, FAR_RINGS, FAR_SECTORS,
  HORIZON_RINGS, HORIZON_SECTORS, seamRadius,
} from '../../src/world/farField.js';
import { createProceduralVoxelTextures } from '../../src/world/proceduralTextures.js';
import { BIOME_TINT, BIOME_ID } from '../../src/world/biomeTable.js';
import { BLOCK_ID } from '../../src/world/blockIds.js';
import { SEA_LEVEL, WAVES } from '../../src/world/oceanProfile.js';
import { farFieldMaterialFactory, ringGeometry, stepRing } from '../../src/world/FarField.jsx';
import { seedClimate, surfaceBlockAt } from '../../src/world/climate.js';
import { columnSurface } from '../../src/world/columnSurface.js';
import { makeWorldNoise } from '../../src/world/worldNoise.js';

/**
 * THE FAR HORIZON — a heightfield ring beyond the loaded chunks (spec 2026-09-22-crafty-far-horizon-design,
 * plan Tasks 1 and 3). Past ~72 m the world used to end in fog over sky colour.
 *
 * Since Task 3 (QUEUE R3.9) the ring sits AT the true surface and is hole-punched by the loaded chunks in its
 * fragment shader (loaded-chunk-mask-gates), so there is no sink here to get wrong: land is the surface top plus
 * its canopy, and only WATER sinks — just below the deepest wave trough, against the ocean plane.
 *
 * Driven with SYNTHETIC worlds (the column sampler is injected), so each property is known by construction:
 * a tilted plane, a patch of sea, a forest.
 *
 * Mutation-Proof: via scripts/dev/mutate.sh against src/world/farField.js, each observed RED:
 *   M1 plausible-wrong: land still sunk 2 m (the retired design)   M2 water not sunk
 *   M2b plausible-wrong: the water sink ignores the waves (a fixed 1 m, above the deepest trough)
 *   M3 the inner radius ignores the centre slack (a gap on one side)
 *   M4 plausible-wrong: biome tint on stone      M5 water takes the seabed's colour
 *   M6 plausible-wrong: snap to the cell CORNER (doubles the offset)
 *   M7 canopy lift ignored
 *   M9 plausible-wrong: tile means averaged in sRGB, not linear
 *   M10 GameScene: the far field unmounted                   -> mount RED (structural)
 *   M10b FarFieldSlot: mounts the lazy far field without the render distance -> mount RED (structural)
 *   M11 FarField: re-centred on the raw position, not the grid -> snap RED (structural)
 *   M12 Terrain: the haze typed back inline                  -> one-definition RED (structural)
 *   (R3.7 / R3.8 / R3.10:)
 *   G1 FarField: the grade not spliced                       G2 Terrain: the grade typed back inline
 *   G3 FarField: mood never fed (the boss sky stays ungraded) G4 FarField: cloud shadows not spliced
 *   C1 plausible-wrong: dirt carries canopy in every biome    C2 swamp dirt bare again
 *   P1 the rebuild allocates new BufferAttributes again       P2 farFieldVertices ignores `out`
 *   P3 FarField builds its own texture array again
 *   (review #4:) P4 computeVertexNormals back on the rebuild path
 *   (which way the ring faces:) F1 the ring wound to face the ground again   F2 the skirt wound to face outward
 *   F3 no skirt band in the index   F4 FarField: the near ring drawn with the index that has no skirt band
 *   (smooth far hills:) S1 the normals point down (sector and radius crossed the other way)   S2 normals from one
 *   neighbour, not central differences   S3 FarField: the publish copies no normals   S4 the far material flat-shaded
 *
 * BLIND SPOT: nothing here renders. Whether the ring reads as land to the horizon, meets the ocean plane without
 * a seam, and vanishes over loaded terrain is judged from a same-renderer capture (plan Tasks 2 and 3).
 */
const MEANS = layerMeanLinear(createProceduralVoxelTextures());
const tintOf = (biome) => [0, 1, 2].map((k) => BIOME_TINT[BIOME_ID[biome] * 3 + k]);
const top = (s) => s.surfaceY + 1; // a block at y fills [y, y+1]: its top face is y + 1
const close = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 1e-5);

// A tilted plain of grass: surface rises 1 block per 10 m of x. In a biome with NO canopy, so it is bare ground.
const plain = (x) => ({ surfaceBlock: BLOCK_ID.grass, surfaceY: 40 + Math.floor(x / 10), isWater: false, biome: 'desert' });
const INNER = farInnerRadius(4);
const build = (sample, extra = {}) => farFieldGeometry({
  cx: 0, cz: 0, r0: INNER, r1: FAR_OUTER, rings: 12, sectors: 48, sample, means: MEANS, ...extra,
});

describe('where the ring sits', () => {
  it('NO GAP, for every player position the snapped centre can serve', () => {
    // The streamed square always covers the disk of radius renderDistance*16 around the player. From the ring's
    // snapped centre, the ring's hole must sit inside it, else a band of nothing between real terrain and the
    // far field. Swept over positions in a cell. (Where the ring overlaps loaded chunks it is discarded.)
    for (const rd of [2, 3, 4]) {
      const inner = farInnerRadius(rd);
      let worst = 0;
      for (let x = 0; x < 32; x += 1.7) for (let z = 0; z < 32; z += 1.3) {
        const c = snapCentre(100 + x, -60 + z);
        const off = Math.hypot(c.x - (100 + x), c.z - (-60 + z));
        worst = Math.max(worst, off);
        expect(off + inner, `rd ${rd}: a gap between the loaded terrain and the ring`).toBeLessThanOrEqual(rd * 16 + 1e-9);
      }
      expect(worst, 'the sweep never approached the worst-case offset').toBeGreaterThan(20);
      expect(inner, `rd ${rd}: the hole is needlessly small`).toBeGreaterThan(rd * 16 - 23);
    }
  });

  it('the ring runs from the derived inner radius to the outer radius', () => {
    const { positions } = build(plain);
    const radii = [];
    for (let i = 0; i < positions.length; i += 3) radii.push(Math.hypot(positions[i], positions[i + 2]));
    expect(Math.min(...radii)).toBeCloseTo(INNER, 4);
    expect(Math.max(...radii)).toBeCloseTo(FAR_OUTER, 4);
  });

  it('bare land sits AT its real surface top — no sink, since loaded chunks punch it out instead', () => {
    // A sunk ring shows a step where it meets real terrain and a floor above a loaded seabed (R3.4-R3.6).
    expect(FAR_CANOPY.desert, 'the bare fixture is not bare').toBe(0);
    const { positions } = build(plain);
    let checked = 0;
    for (let i = 0; i < positions.length; i += 3) {
      const [x, y, z] = [positions[i], positions[i + 1], positions[i + 2]];
      // Positions are float32: a vertex ON a block step (x = -210) reads back a hair to either side of it.
      const onSurface = [x - 1e-3, x, x + 1e-3].some((xx) => Math.abs(y - top(plain(xx, z))) < 1e-6);
      expect(onSurface, `vertex at (${x.toFixed(1)}, ${z.toFixed(1)}) y ${y} vs top ${top(plain(x, z))}`).toBe(true);
      checked++;
    }
    expect(checked).toBe(12 * 48);
  });

  it('forest canopy lifts the silhouette everywhere by its coverage x the canopy height', () => {
    const forest = (x) => ({ ...plain(x), biome: 'forest' });
    const bare = build(plain).positions, wooded = build(forest).positions;
    let lifted = 0;
    for (let i = 0; i < bare.length; i += 3) {
      expect(wooded[i + 1] - bare[i + 1]).toBeCloseTo(FAR_CANOPY.forest * FAR_CANOPY_HEIGHT, 6);
      lifted++;
    }
    expect(lifted).toBe(12 * 48);
  });

  it('near the loaded land the ring stands over no edge of it, and past the seam the forest stands as tall as ever', () => {
    // From the air the sky showed under a ring that stood on its canopy: a white band round the whole square.
    const forest = (x) => ({ ...plain(x), biome: 'forest' });
    for (const renderDistance of [2, 4]) {
      const seam = seamRadius(renderDistance), args = { r0: farInnerRadius(renderDistance), rings: 40 };
      const now = build(forest, { ...args, seam }).positions, before = build(forest, args).positions;
      let near = 0, far = 0;
      for (let i = 0; i < now.length; i += 3) {
        const r = Math.hypot(now[i], now[i + 2]);
        if (r <= seam) { near++; expect(now[i + 1]).toBeLessThan(before[i + 1] - FAR_CANOPY.forest * FAR_CANOPY_HEIGHT); }
        if (r > seam + 46) { far++; expect(now[i + 1]).toBe(before[i + 1]); }
      }
      expect(Math.min(near, far), 'SETUP: no vertex on one side of the seam').toBeGreaterThan(48);
    }
    expect(seamRadius(2)).toBeLessThan(95);
  });

  it('far water sits just below the deepest wave trough and takes the ocean\'s colour, not the seabed\'s', () => {
    // The ocean plane (render/Ocean.jsx) is Gerstner-displaced about SEA_LEVEL; its lowest point is SEA_LEVEL minus
    // the sum of the amplitudes. Far water above that pokes a flat patch through every deep trough.
    const deepestTrough = WAVES.reduce((sum, w) => sum + w[3], 0);
    expect(FAR_WATER_SINK, 'far water pokes through the ocean plane\'s troughs').toBeGreaterThan(deepestTrough);
    expect(FAR_WATER_SINK, 'far water sunk well below the sea it stands for').toBeLessThanOrEqual(deepestTrough + 0.5);
    const sea = () => ({ surfaceBlock: BLOCK_ID.sand, surfaceY: 12, isWater: true, biome: 'plains' });
    const c = farColumn(sea(), MEANS);
    expect(c.y).toBe(SEA_LEVEL - FAR_WATER_SINK);
    expect(close([c.r, c.g, c.b], FAR_WATER_LINEAR)).toBe(true);
  });

  it('far ground stands where the smooth ground does: through groundY + 0.5, continuous, not stepped by the top cell', () => {
    // World W2's smooth surface passes through each column's groundY + 0.5 at its centre (smooth-ground-worker-gates);
    // the far field at a column the real sampler reads is that height, so far hills are not terraced and meet the near
    // ones without a step.
    seedClimate(12345);
    let fractional = 0;
    for (let i = 0; i < 200; i++) {
      const x = 1500 + i * 37, z = -900 + i * 23;
      const s = surfaceBlockAt(x, z);
      if (s.isWater) continue;
      const bare = { ...s, biome: 'desert' };
      const { groundY } = columnSurface(makeWorldNoise(12345).noise2D, x, z);
      expect(farColumn(bare, MEANS).y, `column (${x}, ${z})`).toBeCloseTo(groundY + 0.5, 6);
      if (Math.abs(groundY - Math.round(groundY)) > 0.1) fractional++;
    }
    expect(fractional, 'SETUP: columns whose ground lies between whole cells').toBeGreaterThan(50);
  });
});

describe('what colour it is — the same two inputs the terrain shader multiplies', () => {
  it('a tinted block is its own tile mean times its biome tint', () => {
    const c = farColumn({ surfaceBlock: BLOCK_ID.grass, surfaceY: 40, isWater: false, biome: 'desert' }, MEANS);
    const want = MEANS[BLOCK_ID.grass].map((v, k) => v * tintOf('desert')[k]);
    expect(close([c.r, c.g, c.b], want)).toBe(true);
  });

  it('an untinted block (stone) is its tile mean, untouched by the biome', () => {
    const c = farColumn({ surfaceBlock: BLOCK_ID.stone, surfaceY: 40, isWater: false, biome: 'jungle' }, MEANS);
    expect(close([c.r, c.g, c.b], MEANS[BLOCK_ID.stone])).toBe(true);
  });

  it('a forest reads as canopy: pulled toward its tinted leaves', () => {
    const ground = farColumn({ surfaceBlock: BLOCK_ID.grass, surfaceY: 40, isWater: false, biome: 'desert' }, MEANS);
    const wood = farColumn({ surfaceBlock: BLOCK_ID.grass, surfaceY: 40, isWater: false, biome: 'forest' }, MEANS);
    const leaves = MEANS[BLOCK_ID.leaves].map((v, k) => v * tintOf('forest')[k]);
    const dist = (c) => Math.hypot(c.r - leaves[0], c.g - leaves[1], c.b - leaves[2]);
    expect(dist(wood)).toBeLessThan(dist(ground));
  });

  it('the tile means are the LINEAR average of the decoded texels (the shader decodes pow 2.2 first)', () => {
    const tex = createProceduralVoxelTextures();
    const { width, height, data } = tex.image;
    const per = width * height * 4, L = BLOCK_ID.sand;
    let r = 0;
    for (let i = 0; i < width * height; i++) r += Math.pow(data[L * per + i * 4] / 255, 2.2);
    expect(MEANS[L][0]).toBeCloseTo(r / (width * height), 6);
  });
});

describe('re-centring does not swim', () => {
  it('the centre is its grid CELL\'s centre, so moving inside a cell changes nothing', () => {
    expect(FAR_RECENTRE).toBe(32);
    expect(snapCentre(40, -40)).toEqual({ x: 48, z: -48 });
    expect(snapCentre(63.9, 5)).toEqual({ x: 48, z: 16 });
    expect(snapCentre(32, 0)).toEqual(snapCentre(63.99, 31.99));
  });
});

describe('cost', () => {
  it('ONE indexed mesh, within the vertex budget at the shipped density', () => {
    const { positions, colors, index } = farFieldGeometry({
      cx: 0, cz: 0, r0: INNER, r1: FAR_OUTER, sample: plain, means: MEANS,
    });
    const verts = positions.length / 3;
    expect(verts).toBeLessThanOrEqual(12000);
    expect(colors.length).toBe(positions.length);
    expect(index.length % 3).toBe(0);
    expect(Math.max(...index)).toBe(verts - 1);
  });
});

describe('R3.10 — the split builders are the same geometry', () => {
  it('farFieldVertices writes INTO the buffers it is given, and matches farFieldGeometry exactly', () => {
    const args = { cx: 48, cz: -16, r0: INNER, r1: FAR_OUTER, rings: 12, sectors: 48, sample: plain, means: MEANS };
    const out = { positions: new Float32Array(12 * 48 * 3), colors: new Float32Array(12 * 48 * 3) };
    const v = farFieldVertices({ ...args, out });
    expect(v.positions).toBe(out.positions);
    expect(v.colors).toBe(out.colors);
    const g = farFieldGeometry(args);
    expect(Array.from(out.positions)).toEqual(Array.from(g.positions));
    expect(Array.from(out.colors)).toEqual(Array.from(g.colors));
    expect(Array.from(farFieldIndex(12, 48))).toEqual(Array.from(g.index));
  });
});

describe('World W1 — the horizon ring and the time-sliced rebuild', () => {
  it('a rebuild run one row at a time is the one-shot build, row for row', () => {
    const args = { cx: 48, cz: -16, r0: INNER, r1: FAR_OUTER, rings: 12, sectors: 48, sample: plain, means: MEANS };
    const out = { positions: new Float32Array(12 * 48 * 3), colors: new Float32Array(12 * 48 * 3) };
    const steps = farFieldVertexSteps({ ...args, out });
    let yields = 0;
    while (!steps.next().done) yields++;
    expect(yields, 'one yield per ring row').toBe(12);
    const g = farFieldGeometry(args);
    expect(Array.from(out.positions)).toEqual(Array.from(g.positions));
    expect(Array.from(out.colors)).toEqual(Array.from(g.colors));
  });

  it('the skirt is one extra row: the outer ring again, lowered by the skirt depth', () => {
    const sectors = 48, rings = 12;
    const v = farFieldVertices({ cx: 0, cz: 0, r0: INNER, r1: FAR_OUTER, rings, sectors, sample: plain, means: MEANS, skirt: FAR_SKIRT });
    expect(v.positions.length).toBe((rings + 1) * sectors * 3);
    for (let s = 0; s < sectors; s++) {
      const outer = ((rings - 1) * sectors + s) * 3, skirt = (rings * sectors + s) * 3;
      expect(v.positions[skirt]).toBeCloseTo(v.positions[outer], 9);
      expect(v.positions[skirt + 2]).toBeCloseTo(v.positions[outer + 2], 9);
      expect(v.positions[skirt + 1]).toBeCloseTo(v.positions[outer + 1] - FAR_SKIRT, 9);
    }
  });

  it('NO GAP between the near ring and the horizon ring, for every player position', () => {
    // The horizon ring discards inside the near ring's disk (centre nc, radius FAR_OUTER - 1). Its own hole, radius
    // horizonInnerRadius() around its own snapped centre hc, must sit inside that disk wherever the player stands.
    expect(HORIZON_RECENTRE % FAR_RECENTRE, 'the near grid nests in the horizon grid (horizonInnerRadius rests on it)').toBe(0);
    const r0 = horizonInnerRadius();
    let worst = 0;
    for (let x = 0; x < HORIZON_RECENTRE; x += 3.7) for (let z = 0; z < HORIZON_RECENTRE; z += 3.1) {
      const px = 300 + x, pz = -900 + z;
      const nc = snapCentre(px, pz), hc = snapCentre(px, pz, HORIZON_RECENTRE);
      const apart = Math.hypot(nc.x - hc.x, nc.z - hc.z);
      worst = Math.max(worst, apart);
      expect(apart + r0, 'a band of sky between the two rings').toBeLessThanOrEqual(FAR_OUTER - 1);
    }
    expect(worst, 'the sweep never approached the worst-case offset').toBeGreaterThan(((HORIZON_RECENTRE - FAR_RECENTRE) / 2) * Math.SQRT2 - 8);
    // ...and no more overlap than that worst case needs: every metre of overlap is ring drawn twice and discarded.
    expect(r0, 'the horizon ring overlaps the near ring needlessly').toBeGreaterThan(FAR_OUTER - 1 - worst - 6);
    expect(HORIZON_OUTER, 'the horizon reaches kilometres, not the old 420 m').toBeGreaterThanOrEqual(2000);
  });
});

describe('R3.8 — which surfaces carry the canopy (read off the worker\'s flora branches)', () => {
  it('grass everywhere, snow, and dirt ONLY in the swamp', () => {
    expect(carriesCanopy(BLOCK_ID.grass, 'plains')).toBe(true);
    expect(carriesCanopy(BLOCK_ID.snow, 'snow')).toBe(true);
    expect(carriesCanopy(BLOCK_ID.dirt, 'swamp'), 'swamp trees grow on the murky dirt flats').toBe(true);
    expect(carriesCanopy(BLOCK_ID.dirt, 'forest'), 'dirt anywhere else is bare').toBe(false);
    expect(carriesCanopy(BLOCK_ID.stone, 'forest')).toBe(false);
    expect(carriesCanopy(BLOCK_ID.sand, 'swamp')).toBe(false);
  });

  it('a far swamp column is lifted by its canopy; the same dirt in a forest is not', () => {
    expect(FAR_CANOPY.swamp).toBeGreaterThan(0);
    const col = (biome) => farColumn({ surfaceBlock: BLOCK_ID.dirt, surfaceY: 40, isWater: false, biome }, MEANS);
    expect(col('swamp').y).toBeCloseTo(41 + FAR_CANOPY.swamp * FAR_CANOPY_HEIGHT, 6);
    expect(col('forest').y).toBe(41);
  });
});

/**
 * Which way the ring's triangles face. The material culls back faces (three's default FrontSide), so a triangle wound
 * the wrong way is never drawn from where the player looks at it. Wound facing down, a seen-from-above ring drew only
 * the far slopes of hills (their screen winding flips) and none of the flat sea, which showed the sky's horizon colour
 * past the ocean plane (registry REVIEW:world-w2:far-sea-white).
 */
describe('which way the ring faces', () => {
  const sea = () => ({ isWater: true });
  const faceNormals = (positions, index) => {
    const out = [];
    for (let t = 0; t < index.length; t += 3) {
      const [a, b, c] = [index[t] * 3, index[t + 1] * 3, index[t + 2] * 3];
      const u = [positions[b] - positions[a], positions[b + 1] - positions[a + 1], positions[b + 2] - positions[a + 2]];
      const v = [positions[c] - positions[a], positions[c + 1] - positions[a + 1], positions[c + 2] - positions[a + 2]];
      out.push({ n: [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], a, b, c });
    }
    return out;
  };

  it('every triangle of a flat ring faces the sky', () => {
    const rings = 12, sectors = 48;
    const v = farFieldVertices({ cx: 0, cz: 0, r0: INNER, r1: FAR_OUTER, rings, sectors, sample: sea, means: MEANS });
    const faces = faceNormals(v.positions, farFieldIndex(rings, sectors));
    expect(faces.length).toBe((rings - 1) * sectors * 2);
    expect(faces.filter((f) => !(f.n[1] > 0)).length, 'triangles facing the ground').toBe(0);
  });

  it('the skirt faces in, toward the ring\'s centre, where the player stands', () => {
    const rings = 12, sectors = 48;
    const v = farFieldVertices({ cx: 30, cz: -50, r0: INNER, r1: FAR_OUTER, rings, sectors, sample: sea, means: MEANS, skirt: FAR_SKIRT });
    const index = farFieldIndex(rings, sectors, FAR_SKIRT);
    const faces = faceNormals(v.positions, index);
    expect(faces.length).toBe(rings * sectors * 2);
    const ring = faces.slice(0, (rings - 1) * sectors * 2), skirt = faces.slice((rings - 1) * sectors * 2);
    expect(ring.filter((f) => !(f.n[1] > 0)).length, 'ring triangles facing the ground').toBe(0);
    const outward = skirt.filter((f) => {
      const P = v.positions, mx = (P[f.a] + P[f.b] + P[f.c]) / 3 - 30, mz = (P[f.a + 2] + P[f.b + 2] + P[f.c + 2]) / 3 + 50;
      return !(f.n[0] * mx + f.n[2] * mz < 0);
    });
    expect(outward.length, 'skirt triangles facing away from the player').toBe(0);
  });

  it('the meshes FarField draws carry those indices: the near ring with its skirt band, the horizon ring without', () => {
    const near = ringGeometry(FAR_RINGS, FAR_SECTORS, FAR_SKIRT), horizon = ringGeometry(HORIZON_RINGS, HORIZON_SECTORS, 0);
    expect(Array.from(near.index.array)).toEqual(Array.from(farFieldIndex(FAR_RINGS, FAR_SECTORS, FAR_SKIRT)));
    expect(Array.from(horizon.index.array)).toEqual(Array.from(farFieldIndex(HORIZON_RINGS, HORIZON_SECTORS)));
    expect(near.index.count).toBe(FAR_RINGS * FAR_SECTORS * 6);
    near.dispose(); horizon.dispose();
  });

  it('seen from the coast lookbook pose, every far-sea triangle on screen is a front face', () => {
    const cam = new THREE.PerspectiveCamera(75, 1.6, 0.1, 3000);
    cam.position.set(-60, 78, 40);
    cam.lookAt(-110, 22, -6);
    cam.updateMatrixWorld();
    const c = snapCentre(-60, 40);
    const v = farFieldVertices({ cx: c.x, cz: c.z, r0: INNER, r1: FAR_OUTER, sample: sea, means: MEANS, skirt: FAR_SKIRT });
    const index = farFieldIndex(undefined, undefined, FAR_SKIRT);
    const p = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    let front = 0, back = 0;
    for (let t = 0; t < index.length; t += 3) {
      for (let k = 0; k < 3; k++) p[k].fromArray(v.positions, index[t + k] * 3).project(cam);
      if (p.some((q) => Math.abs(q.x) > 1 || Math.abs(q.y) > 1 || q.z > 1)) continue;
      // three's front face is counter-clockwise in normalised device coordinates.
      const area = (p[1].x - p[0].x) * (p[2].y - p[0].y) - (p[2].x - p[0].x) * (p[1].y - p[0].y);
      if (area > 0) front++; else back++;
    }
    expect(front, 'far-sea triangles in view').toBeGreaterThan(1000);
    expect(back, 'far-sea triangles culled as back faces').toBe(0);
  });
});

/**
 * SMOOTH FAR HILLS. The far ring carried flat facets: its material derived each triangle's normal from screen-space
 * derivatives, so at 60 to 100 m a hill showed triangles tens of metres across beside smooth near ground. The ring now
 * builds a smooth normal per vertex (farField.js ringNormals) and the material shades with it.
 */
describe('smooth far hills', () => {
  const H = (x, z) => 60 + 25 * Math.sin(x / 180) * Math.cos(z / 220);
  const hillNormal = (x, z) => {
    const hx = (25 / 180) * Math.cos(x / 180) * Math.cos(z / 220), hz = (-25 / 220) * Math.sin(x / 180) * Math.sin(z / 220);
    const l = Math.hypot(hx, 1, hz);
    return [-hx / l, 1 / l, -hz / l];
  };
  const hill = (x, z) => ({ surfaceBlock: BLOCK_ID.stone, surfaceY: Math.floor(H(x, z)), groundY: H(x, z) - 0.5, isWater: false, biome: 'desert' });
  const deg = (a, b) => (Math.acos(Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])) * 180) / Math.PI;
  const args = { cx: 37, cz: -90, r0: INNER, r1: FAR_OUTER, sample: hill, means: MEANS, skirt: FAR_SKIRT };

  it('every ring vertex carries the ground\'s own normal, within 1.5 degrees', () => {
    const v = farFieldVertices(args);
    expect(v.positions[1], 'SETUP: the ring does not stand on the hill').toBeCloseTo(H(v.positions[0], v.positions[2]), 3);
    let worst = 0, steepest = 0;
    for (let i = 0; i < FAR_RINGS * FAR_SECTORS * 3; i += 3) {
      const want = hillNormal(v.positions[i], v.positions[i + 2]);
      steepest = Math.max(steepest, deg(want, [0, 1, 0]));
      worst = Math.max(worst, deg([v.normals[i], v.normals[i + 1], v.normals[i + 2]], want));
    }
    expect(steepest, 'SETUP: the hill is flat enough that an up normal passes').toBeGreaterThan(5);
    expect(worst).toBeLessThan(1.5);
  });

  it('the skirt\'s normals face the centre, level, as its wall does', () => {
    const v = farFieldVertices(args);
    for (let j = 0; j < FAR_SECTORS; j++) {
      const i = (FAR_RINGS * FAR_SECTORS + j) * 3;
      const toCentre = [args.cx - v.positions[i], 0, args.cz - v.positions[i + 2]];
      const l = Math.hypot(toCentre[0], toCentre[2]);
      expect(deg([v.normals[i], v.normals[i + 1], v.normals[i + 2]], [toCentre[0] / l, 0, toCentre[2] / l])).toBeLessThan(0.05);
    }
  });

  it('FarField draws them: a published ring\'s normal attribute holds the built normals, on smooth-shaded material', () => {
    const geo = ringGeometry(FAR_RINGS, FAR_SECTORS, FAR_SKIRT);
    const job = { rings: FAR_RINGS, sectors: FAR_SECTORS, skirt: FAR_SKIRT, r1: FAR_OUTER, sample: hill, means: MEANS, rowsPerFrame: 1000 };
    stepRing(job, geo, args.cx, args.cz, INNER);
    expect(job.shown, 'SETUP: the ring did not publish').toEqual({ cx: args.cx, cz: args.cz, r0: INNER });
    const want = farFieldVertices(args).normals;
    expect(Array.from(geo.getAttribute('normal').array)).toEqual(Array.from(want));
    expect(farFieldMaterialFactory()(null, null).flatShading, 'the far material shades in facets, ignoring the normals').toBe(false);
    geo.dispose();
  });
});
