// The nearest hill that hangs in the air: walked to, ridden up through its middle with nothing in hand, its chest opened, and stepped off.
import { seedClimate } from '../../../src/world/climate.js';
import { greatLandmarkOf, landmarkStanding } from '../../../src/world/landmarkField.ts';
import { LEFT, LOFT } from '../../../src/missions/secrets/loftAir.ts';
import { fromStatue } from '../../../src/missions/secrets/kind.ts';

export const loft = {
  name: 'loft', does: 'the nearest hill that hangs in the air is ridden up, its chest opened and its edge stepped off', limit: 500,
  async play(p, { S, body }) {
    seedClimate(S().worldSeed);
    const all = [], b = body();
    for (let gx = -3; gx <= 3; gx++) for (let gz = -3; gz <= 3; gz++) {
      const g = greatLandmarkOf(gx, gz), s = g && landmarkStanding(g);
      if (s?.kind === 'loft') all.push({ x: g.worldX, z: g.worldZ, y: s.y, yaw: s.yaw, key: `${g.cx}_${g.cz}`, d: Math.hypot(g.worldX - b.x, g.worldZ - b.z) });
    }
    const s = all.sort((q, r) => q.d - r.d)[0];
    if (!s) p.fail('no hill hangs in this world');
    const front = fromStatue(s, { x: 0, z: 26 });
    await p.walk(front, { within: 6, limit: 400, what: 'the hill that hangs in the air' });
    await p.picture('loft-foot');
    await p.walk(s, { within: 1.5, limit: 40, what: 'the well under it' });
    await p.picture('loft-well');
    await p.until(() => body().y > s.y + LOFT.top + 1, 20, 'to be carried up');
    await p.picture('loft-up');
    const chest = fromStatue(s, { x: LEFT.x, z: LEFT.z + 1.9 });
    await p.walk(chest, { within: 0.8, limit: 20, what: 'its chest' });
    if (body().y < s.y + LOFT.top - 1) p.fail(`fell off at ${JSON.stringify(body())}`);
    await p.picture('loft-chest');
    await p.press(() => (S().missions?.secrets?.[s.key] ?? 0) >= 4, 'its chest');
    const health = S().playerHealth;
    await p.walk(fromStatue(s, { x: 40, z: -14 }), { within: 8, limit: 60, what: 'the ground beside it' });
    if (S().playerHealth < health - 30) p.fail('hurt by the way down');
    return { far: Math.round(s.d), at: [s.x, s.z], health: Math.round(S().playerHealth) };
  },
};
