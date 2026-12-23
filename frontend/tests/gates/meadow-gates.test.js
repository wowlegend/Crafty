import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { SRC, strip } from './_srcWalk.js';
import { clumpGeometry, meadowDensity, meadowDensityGLSL, layersAt, squareDistance, meadowRow, CLUMP_BLADES } from '../../src/render/meadowShape.js';
import { createMeadowMaterial, meadowSetupGLSL, meadowVertexGLSL } from '../../src/render/meadowMaterial.js';
import { meadowClumps, MEADOW_LAYERS } from '../../src/world/meadow.js';
import { TIERS } from '../../src/render/quality.js';
import { CHUNK_SIZE } from '../../src/world/chunkLayout.js';

/**
 * THE MEADOW (docs/superpowers/plans/2026-12-18-meadow-tasks.md): grass clumps on every grass column, drawn per chunk as
 * fewer layers with distance. world/meadow.test.js drives the placement and smooth-ground-worker-gates the worker; this
 * file drives the clump's shape, the thinning, the tier rows and the classic material's patch. No GPU: what a frame looks
 * like is the lookbook's to judge.
 */

/**
 * Runs a few lines of the meadow's GLSL on the CPU: scalar floats and vec2/vec3 with the swizzles these lines use. Enough
 * to execute the shader's own text, so a check reads what the GPU would compute and not the shape of the source.
 */
const vec = (x, y, z = 0) => ({ x, y, z, get xz() { return vec(this.x, this.z); }, get xyz() { return vec(this.x, this.y, this.z); } });
const GLSL = {
  vec2: (x, y) => vec(x, y), vec3: (x, y, z) => vec(x, y, z),
  clamp: (v, a, b) => Math.min(b, Math.max(a, v)), sin: Math.sin, cos: Math.cos, fract: (v) => v - Math.floor(v),
  mod: (v, m) => vec(v.x - m * Math.floor(v.x / m), v.y - m * Math.floor(v.y / m)), dot: (a, b) => a.x * b.x + a.y * b.y,
};
const runGLSL = (body, inputs, result) => new Function(...Object.keys(GLSL), ...Object.keys(inputs),
  `${body.replace(/^(\s*)(?:float|vec2|vec3) /gm, '$1let ')}\nreturn ${result};`)(...Object.values(GLSL), ...Object.values(inputs));

describe('the clump', () => {
  const c = clumpGeometry();
  const verts = c.bladeT.length;

  it('is three blades from root to tip, every triangle indexing a vertex of the clump', () => {
    expect(verts % CLUMP_BLADES).toBe(0);
    expect(c.indices.length % 3).toBe(0);
    expect(Math.max(...c.indices)).toBe(verts - 1);
    const tips = [...c.bladeT].filter((t) => t === 1);
    const roots = [...c.bladeT].filter((t) => t === 0);
    expect(tips).toHaveLength(CLUMP_BLADES);
    expect(roots).toHaveLength(CLUMP_BLADES * 2);
  });

  it('stands on its foot and rises with bladeT, so the wind moves tips and never roots', () => {
    for (let v = 0; v < verts; v++) {
      const y = c.positions[v * 3 + 1];
      if (c.bladeT[v] === 0) expect(y).toBe(0);
      else expect(y).toBeGreaterThan(0);
      expect(y).toBeLessThanOrEqual(1);
    }
  });

  it('has blades with area, narrowing to the tip', () => {
    let area = 0;
    const p = (i) => new THREE.Vector3().fromArray(c.positions, i * 3);
    for (let t = 0; t < c.indices.length; t += 3) {
      const [a, b, d] = [p(c.indices[t]), p(c.indices[t + 1]), p(c.indices[t + 2])];
      const tri = new THREE.Vector3().crossVectors(b.clone().sub(a), d.clone().sub(a)).length() / 2;
      expect(tri, `triangle ${t / 3} is degenerate`).toBeGreaterThan(1e-5);
      area += tri;
    }
    expect(area).toBeGreaterThan(0.03);
    expect(area).toBeLessThan(0.3);
  });
});

describe('the meadow thinning with distance', () => {
  const row = { layers: 12, near: 16, end: 64 };
  it('is every layer inside near, none past end, and never thicker further out', () => {
    expect(meadowDensity(0, row)).toBe(1);
    expect(meadowDensity(16, row)).toBe(1);
    expect(meadowDensity(64, row)).toBe(0);
    expect(meadowDensity(100, row)).toBe(0);
    let last = 1;
    for (let d = 0; d <= 80; d += 0.5) {
      const f = meadowDensity(d, row);
      expect(f).toBeLessThanOrEqual(last);
      last = f;
    }
    expect(layersAt(10, row)).toBe(12);
    expect(layersAt(40, row)).toBe(Math.ceil(0.25 * 12));
    expect(layersAt(70, row)).toBe(0);
    expect(layersAt(10, row, 2), 'a chunk built for a lower tier draws what it holds').toBe(2);
    expect(layersAt(40, row, 4), 'and no more than its distance earns').toBe(3);
  });

  it('measures a chunk from its nearest point, zero inside it', () => {
    expect(squareDistance(5, 5, 0, 0, 16)).toBe(0);
    expect(squareDistance(-3, 8, 0, 0, 16)).toBe(3);
    expect(squareDistance(20, 20, 0, 0, 16)).toBeCloseTo(Math.hypot(4, 4), 9);
  });

  it('runs the same curve in the shaders as on the CPU, so a chunk never draws a clump the shader shrinks to nothing', () => {
    // A chunk draws layersAt(d) layers; a clump of layer k grows by clamp(density * layers - k). At the chunk's nearest
    // point the last drawn layer must still have some growth, and the first undrawn one none.
    for (let d = 16.5; d < 64; d += 1.7) {
      const n = layersAt(d, row);
      expect(meadowDensity(d, row) * row.layers - (n - 1)).toBeGreaterThan(0);
      expect(meadowDensity(d, row) * row.layers - n).toBeLessThanOrEqual(0);
    }
    const shaderDensity = runGLSL(meadowDensityGLSL.replace(/float meadowDensity\(float d, vec3 fade\)/, 'const meadowDensity = (d, fade) =>'), {}, 'meadowDensity');
    for (let d = 0; d < 70; d += 0.9) expect(shaderDensity(d, vec(row.layers, row.near, row.end)), `d ${d}`).toBeCloseTo(meadowDensity(d, row), 9);
  });
});

describe('the tier rows', () => {
  it('draw no more layers than a chunk holds and end at the nearest edge of the loaded chunks', () => {
    for (const [name, t] of Object.entries(TIERS)) {
      expect(t.meadow.layers, name).toBeGreaterThan(0);
      expect(t.meadow.layers, name).toBeLessThanOrEqual(MEADOW_LAYERS);
      expect(t.meadow.near, name).toBeLessThan(t.meadow.end);
      expect(t.meadow.end, `${name}: the meadow reaches past the chunks loaded`).toBeLessThanOrEqual(t.renderDistance * CHUNK_SIZE);
    }
    expect(TIERS.high.meadow.layers).toBeGreaterThan(TIERS.low.meadow.layers);
  });

  /** The most vertices the tier's meadow draws in one frame: worst over camera spots in a chunk, every column grass. */
  function worstFrameVertices(tier) {
    const row = meadowRow(tier, null);
    const reach = TIERS[tier].renderDistance;
    const vertsPerClump = clumpGeometry().positions.length / 3;
    let worst = 0;
    for (let x = 0; x <= CHUNK_SIZE; x += 2) {
      for (let z = 0; z <= CHUNK_SIZE; z += 2) {
        let layers = 0;
        for (let cx = -reach; cx <= reach; cx++) {
          for (let cz = -reach; cz <= reach; cz++) layers += layersAt(squareDistance(x, z, cx * CHUNK_SIZE, cz * CHUNK_SIZE, CHUNK_SIZE), row);
        }
        worst = Math.max(worst, layers * CHUNK_SIZE * CHUNK_SIZE * vertsPerClump);
      }
    }
    return worst;
  }

  // Low is the tier a weak device falls to; med is the boot tier of nearly every desktop, CI's software renderer among
  // them, which shades every vertex on the CPU, and a GPU that keeps up climbs to high. The first rows (low 5 layers to
  // 32 m, med 8 to 48 m, 800k vertices) doubled the First Night beats' wall time and timed the lantern beat out, and med
  // at 355k still ran it at twice main's.
  it('keep the low and med meadows to what a weak GPU shades in a frame', () => {
    expect(worstFrameVertices('low')).toBeLessThanOrEqual(60_000);
    expect(worstFrameVertices('med')).toBeLessThanOrEqual(160_000);
    expect(worstFrameVertices('high')).toBeGreaterThan(worstFrameVertices('med'));
  });

  it('hold a coarse pointer\'s meadow inside the boot tier\'s chunks when the tier steps up', () => {
    const pinned = meadowRow('high', 'low');
    expect(pinned.end).toBe(TIERS.low.renderDistance * CHUNK_SIZE);
    expect(pinned.near).toBeLessThan(pinned.end);
    expect(pinned.layers).toBe(TIERS.high.meadow.layers);
    expect(meadowRow('high', null)).toEqual(TIERS.high.meadow);
  });
});

describe('the classic meadow material', () => {
  const material = createMeadowMaterial();
  const shader = {
    uniforms: THREE.UniformsUtils.clone(THREE.ShaderLib.lambert.uniforms),
    vertexShader: THREE.ShaderLib.lambert.vertexShader,
    fragmentShader: THREE.ShaderLib.lambert.fragmentShader,
  };
  material.onBeforeCompile(shader);

  it('patches three\'s own Lambert program at every anchor, so no step of the clump drops silently', () => {
    expect(shader.vertexShader).toContain(meadowSetupGLSL);
    expect(shader.vertexShader).toContain(meadowVertexGLSL);
    expect(shader.vertexShader.indexOf(meadowSetupGLSL), 'the normal turns after the position is placed')
      .toBeLessThan(shader.vertexShader.indexOf(meadowVertexGLSL));
    expect(shader.fragmentShader).toMatch(/diffuseColor\.rgb \*= vMeadowTint;/);
    expect(shader.fragmentShader).toMatch(/normal = normalize\(mix\(normal, normalize\(\(viewMatrix \* vec4\(0\.0, 1\.0, 0\.0, 0\.0\)\)\.xyz\)/);
  });

  it('turns each clump\'s normals with the clump, so its blades light from the side they face', () => {
    const turned = [[3.5, 7.25], [40.1, -12.6], [-90.3, 5.5]].map(([x, z]) => runGLSL(meadowSetupGLSL,
      { meadowOrigin: vec(x, 60, z), objectNormal: vec(1, 0, 0) }, '{ n: objectNormal, cy, sy }'));
    for (const { n, cy, sy } of turned) {
      expect([n.x, n.y, n.z]).toEqual([cy, 0, sy]);
      expect(Math.hypot(n.x, n.z)).toBeCloseTo(1, 9);
    }
    expect(new Set(turned.map(({ n }) => n.x.toFixed(3))).size, 'three clumps, three headings').toBe(3);
  });

  it('binds the uniforms the driver writes, and is a lit, double-sided, opaque surface', () => {
    const u = material.userData.shader.uniforms;
    expect(Object.keys(u).sort()).toEqual(['entityPositions', 'meadowFade', 'time']);
    for (const k of Object.keys(u)) expect(shader.uniforms[k], k).toBe(u[k]);
    expect(material.isMeshLambertMaterial).toBe(true);
    expect(material.side).toBe(THREE.DoubleSide);
    expect(material.transparent).toBe(false);
    expect(material.customProgramCacheKey()).toBe('meadow');
  });
});

describe('the meadow in the scene (weak, structural)', () => {
  // Source assertions: they only pin the mount, which runtime-reach proves reachable and the lookbook proves drawn.
  const terrain = strip(readFileSync(resolve(SRC, 'world/Terrain.jsx'), 'utf8'));
  it('mounts one MeadowDriver after the chunks\' meadows, each from its mesh data, from a lazy chunk', () => {
    expect(terrain.match(/<MeadowDriver\s*\/>/g) || []).toHaveLength(1);
    expect(terrain.indexOf('<MeadowDriver')).toBeGreaterThan(terrain.indexOf('<MeadowChunk'));
    expect(terrain).toMatch(/<MeadowChunk key=\{`\$\{chunk\.cx\}_\$\{chunk\.cz\}`\} cx=\{chunk\.cx\} cz=\{chunk\.cz\} meadow=\{chunk\.meshData\.meadow\} \/>/);
    for (const name of ['MeadowChunk', 'MeadowDriver']) {
      expect(terrain, `${name} loads lazily, off the boot chunk`).toContain(`const ${name} = React.lazy(() => import('../render/Meadow.jsx').then((m) => ({ default: m.${name} })));`);
    }
    expect(terrain, 'nothing imports the meadow statically').not.toMatch(/^import .*Meadow\.jsx/m);
  });

  it('a chunk\'s clumps fill the geometry it draws', async () => {
    const { meadowGeometry } = await import('../../src/render/Meadow.jsx');
    const m = meadowClumps({ grass: new Uint8Array(4).fill(1), size: 2, originX: 10, originZ: -6, groundAt: () => 50 });
    const g = meadowGeometry(m);
    expect(g.attributes.meadowOrigin.isInstancedBufferAttribute).toBe(true);
    expect(g.attributes.meadowOrigin.count).toBe(m.count);
    expect(g.attributes.meadowTint.count).toBe(m.count);
    expect(g.instanceCount, 'nothing draws until the driver sets the count').toBe(0);
    for (let i = 0; i < m.count; i++) expect(g.boundingBox.containsPoint(new THREE.Vector3().fromArray(m.origins, i * 4))).toBe(true);
  });
});
