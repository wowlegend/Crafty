// A land under the long winter (src/world/law.ts), for a run that begins in one: `--land` with 1099511627776 over its seed. Its water bears whoever walks out on it.
import { seedClimate, surfaceBlockUnderfoot } from '../../../src/world/climate.js';
import { ICE_FACE } from '../../../src/world/frozenBays.ts';
import { lawOf } from '../../../src/world/law.ts';

export const law = {
  name: 'winter', does: 'the sea is walked over, under a winter that never ends', limit: 240,
  async play(p, { S, body }) {
    if (lawOf(S().worldSeed) !== 'winter') p.fail('this land is under no winter: begin it with --land');
    seedClimate(S().worldSeed);
    const deep = (x, z) => surfaceBlockUnderfoot(x, z).groundY < 24, me = body();
    let from = null;
    for (let r = 40; r < 600 && !from; r += 10) for (let a = 0; a < 6.28 && !from; a += 0.2) { const x = me.x + Math.sin(a) * r, z = me.z + Math.cos(a) * r; if ([0, 8, 16, 24, 32].every((k) => deep(x + Math.sin(a) * k, z + Math.cos(a) * k))) from = { x, z, a }; }
    if (!from) p.fail('no water to walk on near home');
    const put = () => S().playerRigidBodyRef.current.setTranslation({ x: from.x, y: ICE_FACE + 2.5, z: from.z }, true);
    put();
    await p.until(() => { if (body().y < ICE_FACE) put(); return Number.isFinite(S().getMobGroundLevel?.(from.x, from.z) ?? NaN) && Math.abs(body().y - ICE_FACE - 0.9) < 0.4; }, 90, 'the ice, to stand on');
    await p.seconds(3);
    await p.picture('winter-ice');
    const to = { x: from.x + Math.sin(from.a) * 28, y: ICE_FACE + 1, z: from.z + Math.cos(from.a) * 28 };
    let least = Infinity;
    await p.until(() => { p.aim(to); p.hands.move({ f: 1 }); const q = body(); least = Math.min(least, q.y); return Math.hypot(q.x - to.x, q.z - to.z) < 2; }, 90, 'a walk over the sea');
    p.still();
    await p.picture('winter-walked');
    if (least < ICE_FACE + 0.4) p.fail(`went into the water at ${least.toFixed(2)}`);
    return { from: [Math.round(from.x), Math.round(from.z)], stood: +(body().y - ICE_FACE).toFixed(2) };
  },
};
