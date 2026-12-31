// A land under a law (src/world/law.ts), for a run that begins in one: `--land` with that law's number times 2^40 over its seed. By day and by night it is looked at; under the
// long winter the sea is walked over, and under the near moon a leap is measured.
import { seedClimate, surfaceBlockUnderfoot } from '../../../src/world/climate.js';
import { ICE_FACE } from '../../../src/world/frozenBays.ts';
import { lawOf } from '../../../src/world/law.ts';

export const law = {
  name: 'law', does: 'a land under a law is lived in: its days, its nights and what it changes', limit: 400,
  async play(p, { S, body }) {
    const it = lawOf(S().worldSeed);
    if (it === 'none') p.fail('this land is under no law: begin it with --land');
    const hour = (f) => { window.useGameStore.setState({ gameTime: Math.floor(S().gameTime / 1200) * 1200 + 1200 * f, isDay: f < 0.5 }); };
    const foot = () => S().getMobGroundLevel?.(body().x, body().z) ?? NaN;
    for (const [name, f] of [['day', 0.2], ['night', 0.72]]) { hour(f); p.aim({ x: body().x + 10, y: body().y + 5, z: body().z - 40 }); await p.seconds(5); await p.picture(`law-${it}-${name}`); }
    hour(0.2);
    // A leap from where one stands.
    await p.seconds(1);
    const from0 = body().y; let high = 0;
    p.hands.jump(true); await p.step(); await p.step(); p.hands.jump(false);
    await p.until(() => { high = Math.max(high, body().y - from0); return high > 0.5 && body().y - from0 < 0.3; }, 20, 'a leap, and the ground again');
    if (it === 'moon' ? high < 4 : high > 3) p.fail(`a leap of ${high.toFixed(2)} m`);
    if (it !== 'winter') return { law: it, leap: +high.toFixed(2), foot: +foot().toFixed(1) };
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
    return { law: it, leap: +high.toFixed(2), from: [Math.round(from.x), Math.round(from.z)], stood: +(body().y - ICE_FACE).toFixed(2) };
  },
};
