// The nearest warm spring: climbed from the ground in front of it, a pool at a time, and its vent waited on until it throws.
import { seedClimate } from '../../../src/world/climate.js';
import { greatLandmarkOf, landmarkStanding } from '../../../src/world/landmarkField.ts';
import { VENT } from '../../../src/world/hotspring.ts';
import { fromStatue } from '../../../src/missions/secrets/kind.ts';

export const hotspring = {
  name: 'hotspring', does: 'the nearest warm spring is climbed, heals, and throws the hero into the air', limit: 420,
  async play(p, { S, body }) {
    seedClimate(S().worldSeed);
    const all = [], b = body();
    for (let gx = -6; gx <= 6; gx++) for (let gz = -6; gz <= 6; gz++) {
      const g = greatLandmarkOf(gx, gz), s = g && landmarkStanding(g);
      if (s?.kind === 'hotspring') all.push({ x: g.worldX, z: g.worldZ, y: s.y, yaw: s.yaw, key: `${g.cx}_${g.cz}`, d: Math.hypot(g.worldX - b.x, g.worldZ - b.z) });
    }
    const s = all.sort((q, r) => q.d - r.d)[0];
    if (!s) p.fail('no warm spring in this world');
    // It is the climb that is tried here, not the kilometre to it: the robot is set down on the clear ground among the pools.
    const at = fromStatue(s, { x: 0, z: 3 }), put = () => S().playerRigidBodyRef.current.setTranslation({ x: at.x, y: s.y + 2.5, z: at.z }, true);
    put();
    await p.until(() => { put(); return Number.isFinite(S().getMobGroundLevel?.(at.x, at.z) ?? NaN); }, 60, 'the land about the spring');
    put();
    await p.seconds(5);
    await p.picture('spring-foot');
    window.useGameStore.setState({ playerHealth: Math.round(S().maxHealth * 0.4) });
    const vent = fromStatue(s, VENT), from = p.now();
    await p.walk(vent, { within: 1.6, limit: 90, what: 'the vent on top of the spring' });
    const climbed = Math.round((p.now() - from) / 1000), health = S().playerHealth;
    if (body().y < s.y + VENT.y - 1.5) p.fail(`under the vent, not on it: ${(body().y - s.y).toFixed(1)} m up`);
    await p.picture('spring-top');
    let high = 0;
    await p.until(() => { high = Math.max(high, body().y - s.y); return high > VENT.y + 18; }, 70, 'to be thrown into the air');
    await p.picture('spring-thrown');
    await p.until(() => (S().missions?.secrets?.[s.key] ?? 0) >= 4, 10, 'the spring to give up its secret');
    await p.seconds(9);
    await p.picture('spring-after');
    if (S().playerHealth < health - 10) p.fail(`hurt: ${health} before, ${S().playerHealth} after`);
    return { at: [s.x, s.z], far: Math.round(s.d), climbed, high: Math.round(high), health: [health, Math.round(S().playerHealth)] };
  },
};
