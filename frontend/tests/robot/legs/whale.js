// The nearest bones of a sky whale: walked to, and by night its ghost waited for between the ribs, ridden round and stepped off beside them.
import { seedClimate } from '../../../src/world/climate.js';
import { greatLandmarkOf, landmarkStanding } from '../../../src/world/landmarkField.ts';
import { fromStatue } from '../../../src/missions/secrets/kind.ts';

export const whale = {
  name: 'whale', does: 'the ghost of the nearest sky whale is waited for in its bones by night, and ridden', limit: 700,
  async play(p, { S, body }) {
    seedClimate(S().worldSeed);
    const all = [], b = body();
    for (let gx = -4; gx <= 4; gx++) for (let gz = -4; gz <= 4; gz++) {
      const g = greatLandmarkOf(gx, gz), s = g && landmarkStanding(g);
      if (s?.kind === 'whale') all.push({ x: g.worldX, z: g.worldZ, y: s.y, yaw: s.yaw, key: `${g.cx}_${g.cz}`, d: Math.hypot(g.worldX - b.x, g.worldZ - b.z) });
    }
    const s = all.sort((q, r) => q.d - r.d)[0];
    if (!s) p.fail('no sky whale lies in this world');
    // It is the ride that is tried here, not the way up a mountain: the robot is set down beside the bones, and the clock to the evening.
    const at = fromStatue(s, { x: 17, z: -3 }), put = () => S().playerRigidBodyRef.current.setTranslation({ x: at.x, y: s.y + 2.5, z: at.z }, true);
    put();
    await p.until(() => { put(); return Number.isFinite(S().getMobGroundLevel?.(at.x, at.z) ?? NaN); }, 60, 'the land about the bones');
    put();
    await p.seconds(2);
    await p.picture('whale-day');
    const day = S().gameTime;
    window.useGameStore.setState({ gameTime: Math.floor(day / 1200) * 1200 + 1200 * 0.66, isDay: false });
    await p.seconds(3);
    await p.picture('whale-night');
    await p.walk(s, { within: 1.5, limit: 40, what: 'the hall between its ribs' });
    const waited = p.now();
    await p.until(() => body().y > s.y + 20, 130, 'to be taken along');
    await p.picture('whale-up');
    const health = S().playerHealth;
    let high = 0;
    await p.until(() => { high = Math.max(high, body().y - s.y); return high > 45; }, 60, 'to be high over the land');
    await p.picture('whale-high');
    await p.seconds(22);
    await p.picture('whale-round');
    await p.until(() => (S().missions?.secrets?.[s.key] ?? 0) >= 4, 80, 'to be set down, and thanked');
    await p.seconds(3);
    await p.picture('whale-home');
    const b2 = body(), off = Math.hypot(b2.x - s.x, b2.z - s.z);
    if (off > 40 || Math.abs(b2.y - s.y) > 8) p.fail(`set down ${off.toFixed(0)} m off, ${(b2.y - s.y).toFixed(0)} m up`);
    if (S().playerHealth < health - 40) p.fail('hurt by the ride');
    return { at: [s.x, s.z], far: Math.round(s.d), waited: Math.round((p.now() - waited) / 1000), high: Math.round(high), off: Math.round(off), health: Math.round(S().playerHealth) };
  },
};
