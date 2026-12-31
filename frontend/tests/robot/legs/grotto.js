// The nearest blue grotto: dived into by the way in under the water, its pool come up in, its shore climbed, and its pearl taken.
import { climateNoise, seedClimate, surfaceBlockUnderfoot } from '../../../src/world/climate.js';
import { SEA_LEVEL } from '../../../src/world/oceanProfile.ts';
import { fromGrotto, grottoIn, PEARL_AT, WAY_IN } from '../../../src/world/grottos.ts';

export const grotto = {
  name: 'grotto', does: 'a hollow rock in the sea is dived into, and the pearl on the shore inside it is taken', limit: 300,
  async play(p, { S, body }) {
    seedClimate(S().worldSeed);
    const all = [], b = body();
    for (let i = -5; i <= 5; i++) for (let j = -5; j <= 5; j++) { const g = grottoIn(i, j, surfaceBlockUnderfoot, climateNoise()); if (g) all.push({ ...g, d: Math.hypot(g.x - b.x, g.z - b.z) }); }
    const g = all.sort((q, r) => q.d - r.d)[0];
    if (!g) p.fail('no blue grotto stands in this world');
    // It is the way in that is tried here, not the way there: the robot is set down in the sea before it.
    const m = fromGrotto(g, { x: 25, y: 0.5, z: WAY_IN.z }), put = () => S().playerRigidBodyRef.current.setTranslation(m, true);
    put();
    await p.until(() => { put(); return Number.isFinite(S().getMobGroundLevel?.(m.x, m.z) ?? NaN); }, 60, 'the bed about the rock');
    await p.seconds(7);
    await p.picture('grotto-rock');
    const coins = S().coins, goes = (at, near, what) => { const to = fromGrotto(g, at); return p.until(() => { p.aim(to); p.hands.move({ f: 1 }); const q = body(); return Math.hypot(q.x - to.x, q.y - to.y, q.z - to.z) < near; }, 60, what); };
    await goes({ x: 18.5, y: WAY_IN.y, z: WAY_IN.z }, 1.6, 'the way in, under the water');
    await p.picture('grotto-way-in');
    await goes({ x: 5, y: WAY_IN.y, z: WAY_IN.z }, 1.8, 'the pool, through the rock');
    await goes({ x: 1.5, y: 0.6, z: 0 }, 1.9, 'the air over the pool');
    await p.picture('grotto-pool');
    await goes({ x: PEARL_AT.x + 1.5, y: PEARL_AT.y + 1, z: PEARL_AT.z }, 1.5, 'the shore inside');
    p.still();
    for (const [name, at] of [['grotto-shore', { x: 6, y: 2.4, z: 0 }], ['grotto-shell', { x: PEARL_AT.x, y: PEARL_AT.y + 1.2, z: PEARL_AT.z }]]) {
      p.aim(fromGrotto(g, at));
      await p.seconds(1.5);
      await p.picture(name);
    }
    await p.press(() => S().coins > coins, 'the pearl');
    await p.seconds(4);
    await p.picture('grotto-woken');
    const at = body();
    return { at: [g.x, g.z], far: Math.round(g.d), over: +(at.y - SEA_LEVEL).toFixed(1) };
  },
};
