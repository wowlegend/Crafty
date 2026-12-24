// The nearest low mushroom of a swamp: run against, and what it throws the hero up to.
import { seedClimate, surfaceBlockAt } from '../../../src/world/climate.js';
import { TREE_KIND } from '../../../src/world/treeKinds.ts';

export const caps = {
  name: 'caps', does: 'a low mushroom of a swamp is run against, and throws the hero higher than a house', limit: 500,
  async play(p, { S, body, eyes }) {
    seedClimate(S().worldSeed);
    const b = body();
    let to = null;
    for (let r = 60; r < 1400 && !to; r += 20) for (let k = 0; k < 24 && !to; k++) {
      const x = b.x + Math.cos((k / 12) * Math.PI) * r, z = b.z + Math.sin((k / 12) * Math.PI) * r, g = surfaceBlockAt(x, z);
      if (g.biome === 'swamp' && !g.isWater && g.groundY > 42.5) to = { x, z };
    }
    if (!to) p.fail('no swamp within a kilometre and a half');
    await p.walk(to, { within: 25, limit: 400, what: 'the swamp' });
    await p.picture('caps-swamp');
    const stools = () => { const at = body(), out = []; for (const t of eyes().trees.values()) for (let i = 0; i < t.length; i += 5) if (t[i + 3] === TREE_KIND.stool) out.push({ x: t[i], y: t[i + 1], z: t[i + 2], d: Math.hypot(t[i] - at.x, t[i + 2] - at.z) }); return out.sort((q, r) => q.d - r.d); };
    const s = stools()[0];
    if (!s) p.fail('no low mushroom in the swamp');
    const foot = s.y;
    let high = 0;
    const watch = setInterval(() => { high = Math.max(high, body().y - foot); }, 5);
    try {
      await p.walk(s, { within: 0.6, limit: 60, what: 'the low mushroom' }).catch((e) => { if (high < 4) throw e; });
      for (let i = 0; i < 40 && high < 5; i++) { await p.seconds(0.1); high = Math.max(high, body().y - foot); }
    } finally { clearInterval(watch); }
    await p.picture('caps-thrown');
    if (high < 5) p.fail(`it threw them only ${high.toFixed(1)} m up`);
    return { far: Math.round(Math.hypot(to.x - b.x, to.z - b.z)), high: Number(high.toFixed(1)), stools: stools().length };
  },
};
