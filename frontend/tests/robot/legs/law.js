// A land under a law (src/world/law.ts), for a run that begins in one: `--land` with that law's number times 2^40 over its seed. By day and by night it is looked at; under the
// long winter the sea is walked over, and under the near moon a leap is measured.
import { seedClimate, surfaceBlockUnderfoot } from '../../../src/world/climate.js';
import { capOf } from '../../../src/world/caps.ts';
import { greatTreesAround } from '../../../src/render/trees/greatTrees.ts';
import { ICE_FACE } from '../../../src/world/frozenBays.ts';
import { lawOf } from '../../../src/world/law.ts';
import { SEA_LEVEL } from '../../../src/world/oceanProfile.ts';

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
    if (['moon', 'deep', 'above'].includes(it) ? high < 3 : high > 3) p.fail(`a leap of ${high.toFixed(2)} m`);
    if (it === 'mirror') { // out on the pan, by day and by night: one wades it, and it is lived in
      seedClimate(S().worldSeed);
      const flat = (x, z) => { const s = surfaceBlockUnderfoot(x, z); return s.isWater && s.groundY > SEA_LEVEL - 1; };
      let out = null; for (let a = 0; a < 6.28 && !out; a += 0.2) if ([260, 275, 290, 305].every((r) => flat(Math.sin(a) * r, Math.cos(a) * r))) out = a;
      if (out === null) p.fail('no pan near home');
      const at = (r) => ({ x: Math.sin(out) * r, y: SEA_LEVEL + 1.2, z: Math.cos(out) * r }), b = () => S().playerRigidBodyRef.current;
      await p.until(() => { if (body().y < SEA_LEVEL - 2 || Math.hypot(body().x, body().z) < 240) b().setTranslation({ ...at(262), y: SEA_LEVEL + 4 }, true); return Number.isFinite(S().getMobGroundLevel?.(at(262).x, at(262).z) ?? NaN) && Math.abs(body().y - SEA_LEVEL - 0.6) < 0.7; }, 90, 'the pan, to stand on');
      await p.until(() => { p.aim(at(330)); p.hands.move({ f: 1 }); return Math.hypot(body().x, body().z) > 292; }, 60, 'a walk over the sky');
      p.still(); await p.seconds(1); await p.picture('mirror-walked');
      if (S().submerged) p.fail('one swims where one should wade');
      hour(0.75); await p.seconds(6); await p.picture('mirror-by-night');
    }
    if (it === 'wind') { // whoever has the kite opens it where they stand, and the wind takes them up over the land
      window.useGameStore.setState({ travelGear: { ...S().travelGear, glider: true } });
      const low = body().y; let top = low;
      let last = 0;
      p.hands.move({ f: 1 });
      await p.until(() => {
        top = Math.max(top, body().y);
        p.aim({ x: body().x + 60, y: body().y + 2, z: body().z + 40 }); // away from the Rift's isle
        p.hands.jump(body().y - foot() < 4 && ++last % 9 < 3); // a leap, and a press in the air
        return top - low > 35;
      }, 40, 'the wind to lift the kite');
      p.hands.jump(false);
      await p.picture('wind-aloft'); p.still();
    }
    if (it === 'deep') { // stroke by stroke one swims up, over the hill and the houses, and sinks again unhurt
      const low = body().y; let top = low, last = 0;
      p.aim({ x: body().x + 20, y: body().y + 16, z: body().z - 60 }); p.hands.move({ f: 1 });
      await p.until(() => { top = Math.max(top, body().y); p.hands.jump(++last % 8 < 3); return top - low > 18; }, 60, 'strokes that carry one up');
      p.hands.jump(false); await p.picture('deep-aloft'); p.still();
      let fast = 0, was = body().y, at = p.now();
      await p.until(() => { const y = foot(), now = p.now(); if (now - at > 400) { fast = Math.max(fast, (was - body().y) / ((now - at) / 1000)); was = body().y; at = now; } return Number.isFinite(y) && body().y - y < 1.6; }, 60, 'the ground again');
      if (fast > 6) p.fail(`one falls through the sea at ${fast.toFixed(1)} m a second`);
    }
    if (it === 'caps') { // from crown to crown: one falls on a mushroom as tall as a house, and is thrown over it
      seedClimate(S().worldSeed);
      const cap = greatTreesAround(S().worldSeed, 0, 0, 200).sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))[0];
      if (!cap) p.fail('no mushroom near home');
      const over = cap.y + capOf('bigcap', cap.seed).top, put = () => S().playerRigidBodyRef.current.setTranslation({ x: cap.x, y: over + 6, z: cap.z }, true); let top = 0;
      put();
      await p.until(() => { if (body().y < over - 2) put(); return Number.isFinite(S().getMobGroundLevel?.(cap.x, cap.z) ?? NaN); }, 60, 'the ground under the mushroom');
      put(); await p.step(2);
      await p.until(() => { top = Math.max(top, body().y); return top > over + 14; }, 40, 'a mushroom to throw one');
      await p.picture('caps-thrown');
    }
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
