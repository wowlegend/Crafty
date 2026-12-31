// The nearest of the great rocks that stand in the sea (world/seaStacks.ts): swum up to, dug into, stood on, and jumped off into the water.
import { seedClimate, surfaceBlockUnderfoot } from '../../../src/world/climate.js';
import { SEA_LEVEL } from '../../../src/world/oceanProfile.ts';

export const rocks = {
  name: 'rocks', does: 'a great rock in the sea is swum up to and dug into, its head is walked, and the hero leaps from it into the water', limit: 300,
  async play(p, { S, body }) {
    seedClimate(S().worldSeed);
    const b = body(), high = (x, z) => surfaceBlockUnderfoot(x, z).groundY, wet = (x, z) => high(x, z) < SEA_LEVEL - 1.5, ROUND = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => [Math.sin(k * 0.7854), Math.cos(k * 0.7854)]);
    // One stands where the ground is far over the sea and all round it, fifty metres off, there is water.
    let r = null;
    for (let d = 60; d < 1500 && !r; d += 9) for (let a = 0; a < Math.PI * 2; a += 9 / d) {
      const x = Math.round(b.x + Math.sin(a) * d), z = Math.round(b.z + Math.cos(a) * d), y = high(x, z);
      if (y > SEA_LEVEL + 24 && ROUND.filter(([s, c]) => high(x + s * 50, z + c * 50) < SEA_LEVEL).length > 6) { r = { x, z, y, d }; break; }
    }
    // That was its near edge: its head is its highest, and level enough to stand on.
    for (let x = r?.x - 34, x1 = x + 68, z0 = r?.z - 34; x <= x1; x += 2) for (let z = z0; z <= z0 + 68; z += 2) { const y = high(x, z); if (y > r.y && high(x + 1, z + 1) > y - 1.5 && high(x - 1, z - 1) > y - 1.5) r = { x, z, y, d: r.d }; }
    if (!r) p.fail('no great rock stands in the seas of this world');
    // It is the rock that is tried here, not the way there: the robot is set down in the water before it.
    const [s, c] = ROUND.find(([q, w]) => wet(r.x + q * 52, r.z + w * 52)) ?? p.fail('no water before the rock'), sea = { x: r.x + s * 52, y: SEA_LEVEL - 0.5, z: r.z + c * 52 };
    const there = async (at) => { const put = () => S().playerRigidBodyRef.current.setTranslation(at, true); put(); await p.until(() => { put(); return Number.isFinite(S().getMobGroundLevel?.(at.x, at.z) ?? NaN); }, 60, 'the land about the rock'); put(); await p.seconds(1.5); };
    await there(sea);
    await p.face({ x: r.x, y: r.y - 6, z: r.z });
    await p.picture('rock-from-the-water');
    // Up to its foot till the wall stops whoever swims.
    let near = Infinity, still = 0;
    await p.until(() => { p.aim({ x: r.x, y: SEA_LEVEL + 1, z: r.z }); p.hands.move({ f: 1 }); const d = Math.hypot(body().x - r.x, body().z - r.z); still = d < near - 0.05 ? 0 : still + 1; near = Math.min(near, d); return still > 40; }, 60, 'the rock\'s own wall');
    p.still();
    if (near < 5) p.fail(`swam ${(52 - near).toFixed(0)} m, right through the rock`);
    await p.picture('rock-foot');
    const dug = S().worldBlocks.size;
    for (let k = 0; k < 4 && S().worldBlocks.size === dug; k++) await p.dig({ x: r.x, y: SEA_LEVEL + 1.4 + k * 0.4, z: r.z });
    if (S().worldBlocks.size === dug) p.fail('four blows at its foot dug nothing out of the rock');
    await there({ x: r.x, y: r.y + 3, z: r.z });
    const up = body().y;
    if (Math.abs(up - r.y) > 4) p.fail(`stands ${(up - r.y).toFixed(1)} m from where the rock's head should be`);
    await p.picture('rock-head');
    // Off its edge, into the ring of shallows or past it.
    await p.until(() => { p.aim({ x: r.x + s * 60, y: up, z: r.z + c * 60 }); p.hands.move({ f: 1 }); return body().y < SEA_LEVEL + 1.2; }, 80, 'the water under the rock');
    p.still();
    await p.seconds(2);
    await p.picture('rock-after');
    if (!S().isAlive) p.fail('the leap into the sea was the end of the hero');
    return { at: [r.x, r.z], far: r.d, high: Math.round(r.y - SEA_LEVEL), wall: Math.round(near), head: +(up - r.y).toFixed(1), health: Math.round(S().playerHealth) };
  },
};
