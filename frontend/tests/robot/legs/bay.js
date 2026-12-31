// The nearest frozen bay: walked out on, knocked on three times, and the old one under it seen to rise.
import { seedClimate, surfaceBlockUnderfoot } from '../../../src/world/climate.js';
import { bayIn, HOLE_R, ICE_FACE } from '../../../src/world/frozenBays.ts';

export const bay = {
  name: 'bay', does: 'a frozen bay is walked out on, and what swims under it answers three knocks', limit: 300,
  async play(p, { S, body }) {
    seedClimate(S().worldSeed);
    const all = [], me = body();
    for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) { const b = bayIn(i, j, surfaceBlockUnderfoot); if (b) all.push({ ...b, d: Math.hypot(b.x - me.x, b.z - me.z) }); }
    const b = all.sort((q, r) => q.d - r.d)[0];
    if (!b) p.fail('no bay is frozen in this world');
    // It is the ice that is tried here, not the way there: the robot is set down over its edge, on the shore's side.
    const m = { x: b.x + b.dx * (b.r - 6), y: ICE_FACE + 2, z: b.z + b.dz * (b.r - 6) }, put = () => S().playerRigidBodyRef.current.setTranslation(m, true);
    put();
    await p.until(() => { put(); return Number.isFinite(S().getMobGroundLevel?.(b.x, b.z) ?? NaN); }, 60, 'the shore about the bay');
    await p.until(() => { if (body().y < ICE_FACE - 1) put(); return Math.abs(body().y - ICE_FACE - 0.9) < 0.5; }, 60, 'the ice, to stand on');
    await p.seconds(3);
    await p.picture('bay-ice');
    const to = { x: b.x + b.dx * (HOLE_R + 7), y: ICE_FACE, z: b.z + b.dz * (HOLE_R + 7) };
    await p.until(() => { p.aim(to); p.hands.move({ f: 1 }); const q = body(); return Math.hypot(q.x - to.x, q.z - to.z) < 2; }, 60, 'a walk out on the ice');
    p.still();
    p.aim({ x: b.x, y: ICE_FACE - 1, z: b.z });
    const coins = S().coins, says = () => S().travelGear?.bays ?? 0;
    for (const n of [1, 2, 3]) {
      const offered = () => document.body.innerText.includes(n === 1 ? 'Knock on the ice' : 'Knock again');
      await p.until(offered, 30, `the offer to knock, ${n}`);
      await p.press(() => !offered(), `knock ${n}`);
      if (n === 3) break;
      await p.seconds(5);
      await p.picture(`bay-knock-${n}`);
    }
    p.aim({ x: b.x, y: ICE_FACE + 4, z: b.z });
    await p.seconds(4.2);
    await p.picture('bay-rises');
    await p.until(() => S().coins > coins && says() === 1, 40, 'what it gives');
    await p.seconds(1.5);
    await p.picture('bay-gives');
    return { at: [b.x, b.z], far: Math.round(b.d), stood: +(body().y - ICE_FACE).toFixed(2) };
  },
};
