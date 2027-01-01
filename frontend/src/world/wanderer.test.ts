import { beforeAll, describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { BONES } from '../render/wanderer/sculpt.ts';
import { GAME_UNITS_PER_SECOND } from '../game/dayNight.ts';
import { SEA_LEVEL } from './oceanProfile.ts';
import { seedClimate, surfaceBlockAt } from './climate.ts';
import { LIMBS, REST, RESTS, ROUND, SIZE, WALKS, STRIDE, SWINGS, gaitAt, layWalk, newGait, printOf, type Walk } from './wanderer.ts';
import { standsUnder } from './wandererWalk.job.ts';

const ground = (x: number, z: number) => surfaceBlockAt(Math.floor(x), Math.floor(z)).groundY + 0.5;
let walk: Walk;
beforeAll(() => { seedClimate(20261231); walk = layWalk(ground); });

describe('the Wanderer', () => {
  it('goes round the valley and never through the village', () => {
    let least = 1e9, most = 0;
    for (let i = 0; i < walk.long; i++) { const d = Math.hypot(walk.path[i * 4]!, walk.path[i * 4 + 1]!); least = Math.min(least, d); most = Math.max(most, d); }
    expect(least).toBeGreaterThan(180);
    expect(most).toBeLessThan(350);
    const pace = (walk.long / WALKS) * GAME_UNITS_PER_SECOND;
    expect(pace, 'metres a second').toBeGreaterThan(1.6);
    expect(pace).toBeLessThan(3.6);
  });
  it('stands on feet that do not slide, each on the land', () => {
    const g = newGait(), print = new Vector3(), foot = new Vector3(), units = (STRIDE / walk.long) * WALKS;
    for (let n = 0; n < 400; n++) {
      const clock = 137 + (n / 40) * units; gaitAt(clock, walk, g);
      if (g.doing.lies > 0) continue;
      LIMBS.forEach(({ when, bones, sole }, i) => {
        const u = g.gone / STRIDE - when, k = Math.floor(u); if (u - k < SWINGS || u - k > 0.85) return;
        printOf(walk, i, k, print); foot.setFromMatrixPosition(g.bones[BONES.indexOf(bones[2])]!);
        if (Math.abs(print.y - g.y) > 10) return; // beside a cliff a hand goes into the rock
        expect(Math.hypot(foot.x - print.x, foot.z - print.z), `${bones[2]} at ${clock}`).toBeLessThan(2.6);
        expect(Math.abs(foot.y - sole * SIZE - print.y), `${bones[2]} at ${clock}`).toBeLessThan(2.4);
      });
    }
  });
  it('never jumps, and is the same for whoever looks at the same moment', () => {
    const a = newGait(), b = newGait(), p = new Vector3(), q = new Vector3();
    for (let n = 0; n < 1200; n++) {
      gaitAt(n * 3 + 1, walk, a); gaitAt(n * 3 + 1.1, walk, b);
      BONES.forEach((bone, i) => { expect(p.setFromMatrixPosition(a.bones[i]!).distanceTo(q.setFromMatrixPosition(b.bones[i]!)), `${bone} at ${n * 3 + 1}`).toBeLessThan(3.2); });
    }
    gaitAt(ROUND * 3 + 77, walk, b); gaitAt(77, walk, a);
    expect(p.setFromMatrixPosition(a.bones[0]!).distanceTo(q.setFromMatrixPosition(b.bones[0]!))).toBeLessThan(STRIDE);
  });
  it('lies down twice on its way, on level dry land, and gets up again', () => {
    const g = newGait(), p = new Vector3(), beds = new Set<number>(); let long = 0;
    for (let t = 0; t < ROUND; t += 5) {
      gaitAt(t, walk, g);
      if (g.doing.lies < 1) continue;
      beds.add(g.doing.bed); long += 5;
      expect(g.chest.y - g.doing.bed, 'its breast on the ground').toBeLessThan(17 * SIZE);
      for (const { bones, sole } of LIMBS) { p.setFromMatrixPosition(g.bones[BONES.indexOf(bones[2])]!); expect(Math.abs(p.y - sole * SIZE - ground(p.x, p.z)), `${bones[2]} at ${t}`).toBeLessThan(3); }
    }
    expect(beds.size).toBe(RESTS);
    expect(long).toBeGreaterThan(RESTS * REST * 0.7);
    for (const { y } of walk.rests) expect(y).toBeGreaterThan(SEA_LEVEL);
  });
  it('lies on no ruin and no mission\'s door', () => {
    const under = (w: Walk, rest: number) => {
      const m = w.rests[rest]!.at * 4, [x, z, way] = [w.path[m]!, w.path[m + 1]!, w.path[m + 2]!]; let n = 0;
      for (let f = -36; f <= 50; f += 4) for (let l = -26; l <= 26; l += 4) n += Number(standsUnder(x + Math.sin(way) * f + Math.cos(way) * l, z + Math.cos(way) * f - Math.sin(way) * l));
      return n;
    };
    for (const [seed, rest] of [[871103, 0], [839427, 1]] as const) { // over the Mirror Shrine's door, and over a ruin
      seedClimate(seed);
      expect(under(layWalk(ground), rest), 'by the gentlest ground alone').toBeGreaterThan(20);
      expect(under(layWalk(ground, standsUnder), rest)).toBe(0);
    }
    seedClimate(20261231);
  });
});
