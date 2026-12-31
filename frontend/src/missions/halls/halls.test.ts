import { Euler, Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { HALLS, type HallName } from './makers.ts';
import type { Hall } from './bake.ts';
import { BELL_SOLIDS } from '../bell/hall.ts';
import { MOUTH_SOLIDS } from '../bell/mouth.ts';
import { mirrorRoomAt } from '../mirror/hall.ts';
import { HALL_Z, bellPlan } from '../bell/plan.ts';
import { solidIn } from './mason.ts';
import { DOORS, MIRRORS, OUT, PAST } from '../mirror/plan.ts';

const made = new Map<HallName, Hall>();
const hall = (name: HallName) => made.get(name) ?? made.set(name, HALLS[name]()).get(name)!;
const corners = function* (h: Hall) { for (const [stuff, { position: p }] of Object.entries(h)) if (stuff !== 'shaft') for (let i = 0; i < p.length; i += 3) yield [p[i], p[i + 1], p[i + 2]] as const; };

const SHRINE = (Object.keys(HALLS) as HallName[]).filter((n) => /^mirror(Front|Ways|First|Long|Hand|Court|Last)$/.test(n));

describe('the missions\' halls', () => {
  it.each(Object.keys(HALLS) as HallName[])('%s is whole: every corner is somewhere, and every triangle has three', (name) => {
    let triangles = 0;
    for (const [stuff, b] of Object.entries(hall(name))) {
      const n = b.position.length / 3;
      expect(b.position.every(Number.isFinite), stuff).toBe(true);
      expect(b.index.reduce((a, i) => Math.max(a, i), 0), stuff).toBeLessThan(n);
      expect(b.normal.length + b.color.length + b.lit.length, stuff).toBe(n * 10);
      triangles += b.index.length / 3;
    }
    expect(triangles).toBeGreaterThan(300);
    expect(triangles).toBeLessThan(140_000);
  });

  it('leaves every doorway of the Mirror Shrine free to walk through', () => {
    for (const { at, across, width, height } of [...Object.values(DOORS).map((d) => d.door), PAST, OUT]) {
      const blocking = SHRINE.flatMap((n) => [...corners(hall(n))]).filter(([x, h, z]) => {
        const [along, through] = across === 'x' ? [x - at.x, z - at.z] : [z - at.z, x - at.x];
        return h > 0.1 && h < height - 0.1 && Math.abs(along) < width / 2 - 0.36 && Math.abs(through) < 1;
      });
      expect(blocking, `the door at ${at.x}, ${at.z}`).toEqual([]);
    }
  });

  it('keeps the way of the light clear round every standing mirror', () => {
    for (const { at } of Object.values(MIRRORS)) {
      const near = SHRINE.flatMap((n) => [...corners(hall(n))]).filter(([x, h, z]) => h > 0.1 && h < 3 && Math.hypot(x - at.x, z - at.z) < 1.05);
      expect(near).toEqual([]);
    }
  });

  it('knows which of the Mirror Shrine\'s rooms an eye is in, all the way through its doors', () => {
    const on = [[0.5, 20], [0.5, 8], [0.5, 2.5], [0.5, 1.5], [0.5, -4], [12.5, -7.5], [13.5, -7.5], [0.5, -10.5], [0.5, -20], [0.5, -28.5], [0.5, -33], [0.5, -39]].map(([x, z]) => mirrorRoomAt(x, z));
    expect(on).toEqual([null, 'first', 'first', 'long', 'long', 'long', 'hand', 'court', 'court', 'last', 'last', null]);
  });

  it('stops a body where the Sunken Bell\'s slanted walls and its columns are seen', () => {
    const stone = [...corners(hall('bell'))].filter(([, h]) => h > 0.1 && h < 13);
    /** How much of the drawn stone lies in the face a solid turns to the room, were it `out` metres further from the middle. */
    const drawn = ([half, at, turn]: (typeof BELL_SOLIDS)[number], out: number) => {
      const x = at[0] - 0.5, z = at[2] - HALL_Z - 0.5, k = 1 + out / Math.hypot(x, z), s = Math.sin(turn), c = Math.cos(turn);
      return stone.filter((p) => { const u = p[0] - 0.5 - x * k, v = p[2] - HALL_Z - 0.5 - z * k; return Math.abs(u * c - v * s) < half[0] && Math.abs(u * s + v * c + half[2]) < 0.12; }).length;
    };
    expect(BELL_SOLIDS).toHaveLength(12);
    for (const solid of BELL_SOLIDS) expect(drawn(solid, 0), `the solid at ${solid[1]}`).toBeGreaterThan(1.5 * Math.max(drawn(solid, -0.5), drawn(solid, 0.5)));
  });

  it('stops a body where the stone of the tower over it is seen, and nowhere else', () => {
    const { carved, wall } = hall('bellMouth'), stone = [...corners({ carved, wall })], solid = solidIn({ plan: bellPlan(), ground: -9 });
    const boxes = MOUTH_SOLIDS.map(([half, at, turn]) => ({ half, at, back: new Quaternion().setFromEuler(new Euler(...turn)).invert(), seen: 0 }));
    const bare: string[] = [], step = [-0.75, 0, 0.75];
    for (const [x, h, z] of stone) {
      let near = false;
      for (const b of boxes) {
        const q = new Vector3(x - b.at[0], h - b.at[1], z - b.at[2]).applyQuaternion(b.back), over = Math.max(Math.abs(q.x) - b.half[0], Math.abs(q.y) - b.half[1], Math.abs(q.z) - b.half[2]);
        if (over < 0.15) b.seen++;
        if (over < 0.85) near = true; // a collar or a cornice may stand out of it
      }
      if (!near && !step.some((i) => step.some((j) => step.some((k) => solid(Math.floor(x + i), Math.floor(h + j), Math.floor(z + k)))))) bare.push([x, h, z].map((v) => v.toFixed(1)).join());
    }
    for (const b of boxes) expect(b.seen, `the solid at ${b.at}`).toBeGreaterThan(40);
    expect(bare.slice(0, 9), 'stone that one walks through').toEqual([]);
  });
});
