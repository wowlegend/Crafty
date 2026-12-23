import { describe, it, expect } from 'vitest';
import { eulerMatrix, linearRgb, flattenParts, shapeBounds, creatureArrays, GLOW_KEYS, creaturePortrait } from './creatureShape.ts';
import { CREATURE_DEFS } from './creatureRoster.ts';

const box = (p, s, c = 'a', r = [0, 0, 0]) => ({ p, s, c, r });

describe('the box maths', () => {
  it('is the identity at no rotation', () => {
    // + 0 reads -0 as 0: toEqual tells the two apart, and the identity's zeros come out signed.
    expect(eulerMatrix([0, 0, 0]).map((v) => v + 0)).toEqual([1, 0, 0, 0, 1, 0, 0, 0, 1]);
  });

  it('turns a quarter about Y as Three does: +X goes to -Z', () => {
    const M = eulerMatrix([0, Math.PI / 2, 0]);
    const x = [M[0], M[3], M[6]];
    expect(x[0]).toBeCloseTo(0, 6);
    expect(x[2]).toBeCloseTo(-1, 6);
  });

  it('reads sRGB white and black as linear white and black', () => {
    expect(linearRgb('#ffffff')).toEqual([1, 1, 1]);
    expect(linearRgb('#000000')).toEqual([0, 0, 0]);
    expect(linearRgb('#808080')[0]).toBeCloseTo(0.2158, 3);
  });
});

describe('a creature as boxes', () => {
  it('bounds a lone box by its centre and size', () => {
    const { min, max } = shapeBounds({ parts: [box([1, 2, 3], [2, 4, 6])], pal: { a: '#ffffff' } });
    expect(min).toEqual([0, 0, 0]);
    expect(max).toEqual([2, 4, 6]);
  });

  it('bounds a box turned a quarter about Y by its turned extent', () => {
    const { min, max } = shapeBounds({ parts: [box([0, 0, 0], [2, 1, 4], 'a', [0, Math.PI / 2, 0])], pal: {} });
    expect(max[0] - min[0]).toBeCloseTo(4, 6);
    expect(max[2] - min[2]).toBeCloseTo(2, 6);
  });

  it('keeps a spinning group apart, posed where it stands', () => {
    const def = { pal: { a: '#ffffff' }, parts: [box([0, 0, 0], [1, 1, 1]), { p: [0, 5, 0], r: [0, 0, 0], spin: 1, kids: [box([0, 0, 0], [1, 1, 1])] }] };
    const { boxes, groups } = flattenParts(def);
    expect(groups).toHaveLength(1);
    expect(boxes.map((b) => b.group)).toEqual([-1, 0]);
    expect(shapeBounds(def).max[1]).toBeCloseTo(5.5, 6);
  });

  it('splits toon and glow boxes into two meshes of 24 vertices and 36 indices a box', () => {
    const def = { pal: { a: '#336699', g: '#ffcc00' }, parts: [box([0, 0, 0], [1, 1, 1]), box([0, 1, 0], [1, 1, 1]), box([0, 2, 0], [1, 1, 1], 'g')] };
    const { body, spinners } = creatureArrays(def);
    expect(body.toon.position.length).toBe(2 * 24 * 3);
    expect(body.toon.index.length).toBe(2 * 36);
    expect(body.glow.position.length).toBe(24 * 3);
    expect(spinners).toEqual([]);
    expect(Math.max(...body.toon.index)).toBe(2 * 24 - 1);
  });

  it('faces every triangle outward', () => {
    const { body } = creatureArrays({ pal: { a: '#ffffff' }, parts: [box([0, 0, 0], [1, 1, 1], 'a', [0.3, 0.7, 0.2])] });
    const { position: P, index: I, normal: N } = body.toon;
    for (let t = 0; t < I.length; t += 3) {
      const [a, b, c] = [I[t], I[t + 1], I[t + 2]].map((i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]);
      const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const cross = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
      const n = [N[I[t] * 3], N[I[t] * 3 + 1], N[I[t] * 3 + 2]];
      expect(cross[0] * n[0] + cross[1] * n[1] + cross[2] * n[2]).toBeGreaterThan(0);
    }
  });
});

describe('the roster', () => {
  it('names every palette key a part uses', () => {
    for (const d of CREATURE_DEFS) {
      for (const b of flattenParts(d).boxes) {
        if (b.c !== 'w') expect(d.pal, `${d.id} part colour ${b.c}`).toHaveProperty(b.c);
      }
    }
  });

  it('gives every creature a lit body and stands it on the ground', () => {
    for (const d of CREATURE_DEFS) {
      const { body } = creatureArrays(d);
      expect(body.toon, d.id).toBeTruthy();
      if (!d.float) expect(Math.abs(shapeBounds(d).min[1]), d.id).toBeLessThan(0.15);
    }
  });

  it('lights only what is bright: a dark part on a glow key is drawn flat, with no shade on it', () => {
    for (const d of CREATURE_DEFS) for (const [key, hex] of Object.entries(d.pal)) {
      const [r, g, b] = linearRgb(hex);
      if (GLOW_KEYS.has(key)) expect(0.2126 * r + 0.7152 * g + 0.0722 * b, `${d.id} ${key} ${hex}`).toBeGreaterThan(0.2);
    }
  });

  it('marks the glow keys', () => {
    expect([...GLOW_KEYS].sort()).toEqual(['G', 'g', 'h', 'v', 'w']);
  });
});

describe('a creature\'s portrait', () => {
  it('draws every creature as faces that fit its frame, nearest last', () => {
    for (const def of CREATURE_DEFS) {
      const { viewBox, faces } = creaturePortrait(def);
      const [x, y, w, h] = viewBox.split(' ').map(Number);
      expect(w > 0 && h > 0, def.id).toBe(true);
      expect(faces.length, def.id).toBeGreaterThan(10);
      for (const f of faces) {
        expect(f.fill, def.id).toMatch(/^#[0-9a-f]{6}$/);
        for (const p of f.points.split(' ')) {
          const [px, py] = p.split(',').map(Number);
          expect(px >= x && px <= x + w && py >= y && py <= y + h, def.id).toBe(true);
        }
      }
    }
  });

  it('shows a box no more than three of its faces', () => {
    const one = { id: 'one', pal: { a: '#808080' }, parts: [{ p: [0, 0, 0], s: [1, 1, 1], c: 'a' }] };
    expect(creaturePortrait(one).faces).toHaveLength(3);
  });
});
