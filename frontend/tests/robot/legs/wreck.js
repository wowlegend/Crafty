// The nearest sunken ship: dived to from over her, swum into by the hole in her side, her chest opened, and her air ridden back up into the light.
import { seedClimate, surfaceBlockUnderfoot } from '../../../src/world/climate.js';
import { SEA_LEVEL } from '../../../src/world/oceanProfile.ts';
import { fromStood, MOUTH_AT, wreckIn } from '../../../src/world/wrecks.ts';
import { chestOf } from '../../../src/world/wreckHere.ts';

export const wreck = {
  name: 'wreck', does: 'a ship on the bed of the sea is dived to, her chest is opened, and her air throws the hero out of the water', limit: 300,
  async play(p, { S, body }) {
    seedClimate(S().worldSeed);
    const all = [], b = body();
    for (let i = -7; i <= 7; i++) for (let j = -7; j <= 7; j++) { const w = wreckIn(i, j, surfaceBlockUnderfoot); if (w) all.push({ ...w, d: Math.hypot(w.x - b.x, w.z - b.z) }); }
    const w = all.sort((q, r) => q.d - r.d)[0];
    if (!w) p.fail('no ship went down in this world');
    // It is the dive that is tried here, not the way to it: the robot is set down in the water before the hole in her side.
    const m = fromStood(w, [MOUTH_AT[0], MOUTH_AT[1], MOUTH_AT[2] - 5]), c = chestOf(w), put = () => S().playerRigidBodyRef.current.setTranslation({ x: m.x, y: SEA_LEVEL + 0.5, z: m.z }, true);
    put();
    await p.until(() => { put(); return Number.isFinite(S().getMobGroundLevel?.(m.x, m.z) ?? NaN); }, 60, 'the bed about the ship');
    await p.seconds(6);
    await p.picture('wreck-lamp');
    const coins = S().coins;
    // Down to the sand, looking at her chest, and in.
    let last = 0;
    const foot = { x: m.x, y: c.y + 0.9, z: m.z }, goes = (to, near, what) => p.until(() => { p.aim(to); p.hands.move({ f: 1 }); const q = body(); last = Math.hypot(q.x - to.x, q.y - to.y, q.z - to.z); return last < near; }, 60, what);
    await goes(foot, 2.2, 'the sand before the hole in her side');
    await p.picture('wreck-hole');
    await goes({ x: c.x, y: c.y + 0.9, z: c.z }, 2.6, 'her chest');
    p.still();
    await p.picture('wreck-chest');
    await p.press(() => S().coins > coins, "the chest");
    await p.seconds(0.8);
    let high = -Infinity;
    await p.until(() => { high = Math.max(high, body().y - SEA_LEVEL); return high > 5; }, 14, 'to be thrown out of the water');
    await p.picture('wreck-thrown');
    await p.seconds(7);
    await p.picture('wreck-after');
    return { at: [w.x, w.z], far: Math.round(w.d), high: Math.round(high) };
  },
};
