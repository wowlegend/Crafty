import { describe, it, expect } from 'vitest';
import { SHEET, SHEET_VERTS, DECAL_LIFT, layDisc, layLane, sheetIndex } from './groundDrape.ts';

const sheet = () => ({ pos: new Float32Array(SHEET_VERTS * 3), cell: new Float32Array(SHEET_VERTS * 4) });
const vertices = ({ pos, cell }: ReturnType<typeof sheet>) => Array.from({ length: SHEET_VERTS }, (_, v) => ({ x: pos[v * 3], y: pos[v * 3 + 1], z: pos[v * 3 + 2], a: cell[v * 4], b: cell[v * 4 + 1], up: cell[v * 4 + 2] }));

describe('a mark laid on the ground', () => {
  it('lies on a hillside at every point, out to its full reach and no further', () => {
    const hill = (x: number, z: number) => 40 + x * 0.6 + Math.sin(z) * 0.5;
    const s = sheet();
    layDisc(s.pos, s.cell, 0, { x: 3, y: hill(3, 2), z: 2, r: 5 }, hill);
    let reach = 0;
    for (const v of vertices(s)) {
      expect(v.y).toBeCloseTo(hill(v.x, v.z) + DECAL_LIFT, 3);
      expect(Math.hypot(v.a, v.b)).toBeCloseTo(Math.hypot(v.x - 3, v.z - 2), 3);
      reach = Math.max(reach, Math.hypot(v.a, v.b));
    }
    expect(reach).toBeCloseTo(5, 3);
  });

  it('climbs a placed block and passes under a trunk', () => {
    const at = (rise: number) => {
      const s = sheet();
      layDisc(s.pos, s.cell, 0, { x: 0, y: 40, z: 0, r: 4 }, (x) => (x > 2 && x < 3 ? 40 + rise : 40));
      return Math.max(...vertices(s).map((v) => v.y));
    };
    expect(at(1)).toBeCloseTo(41 + DECAL_LIFT, 3);
    expect(at(3)).toBeCloseTo(40 + DECAL_LIFT, 3);
  });

  it('a lane runs from its start to its end, its width to each side, on the ground between them', () => {
    const s = sheet();
    const ground = (x: number) => 40 + x * 0.3;
    const len = layLane(s.pos, s.cell, 0, { x: 9, z: 12, fx: 0, fy: 40, fz: 0, r: 1.2 }, ground);
    expect(len).toBeCloseTo(15);
    const all = vertices(s);
    for (const v of all) expect(v.y).toBeCloseTo(ground(v.x) + DECAL_LIFT, 3);
    expect(Math.max(...all.map((v) => v.a))).toBeCloseTo(15, 3);
    expect([Math.min(...all.map((v) => v.b)), Math.max(...all.map((v) => v.b))].map((v) => +v.toFixed(3))).toEqual([-1.2, 1.2]);
    // Its rims stand up on both sides.
    expect(new Set(all.filter((v) => v.up === 1).map((v) => Math.sign(v.b)))).toEqual(new Set([-1, 1]));
  });

  it('each sheet\'s triangles stay within its own points', () => {
    const ix = sheetIndex(3);
    const each = ((SHEET.cols - 1) * (SHEET.rows - 1) * 6);
    for (let s = 0; s < 3; s++) {
      const own = ix.slice(s * each, (s + 1) * each);
      expect(Math.min(...own)).toBe(s * SHEET_VERTS);
      expect(Math.max(...own)).toBe((s + 1) * SHEET_VERTS - 1);
    }
  });
});
