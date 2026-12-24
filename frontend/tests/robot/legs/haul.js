// haul.js: long and busy, for what only adds up: fast over new land, then a whole night against the horde, and the same again.
// Not part of the journey: `--legs "title,first fight,long haul"`, and robot.yml's `long`.
import { HEARTH } from './opening.js';

const ROUND_M = 230, CORNERS = 6;
/** A phone is closed on a page that holds too much, so what is held is bounded, and must not be more after the last round than
 *  after the one before: the same ways were gone and the same nights fought. A kind of monster met for the first time brings
 *  its model, which stays (A_BODY, MB). The bounds are what it holds today and a tenth: they go down with it. */
const CARD_MB = { webgl: 920, webgpu: 620 }, PAGE_MB = 450, CLIMB = 1.05, ROUNDS = 3;
const A_BODY = { card: { webgl: 17, webgpu: 5 }, page: { webgl: 2, webgpu: 6 } };

export const haul = {
  name: 'long haul', limit: 1500, does: 'three rounds of a long run over the land and a night\'s horde, and the page holds no more after the last than after the one before',
  async play(p, { S, eyes, foes }) {
    const weights = [], out = { rounds: [], most: 0 };
    const weigh = async (what) => {
      await p.seconds(3);
      const w = await window.__robotWeigh?.(what);
      if (!w) return null;
      weights.push({ what, ...w });
      out.most = Math.max(out.most, w.cardMost);
      return w;
    };
    await weigh('before');
    for (let round = 0; round < ROUNDS; round++) {
      const t0 = p.now();
      let crowd = 0;
      for (let k = 0; k < CORNERS; k++) {
        const a = (k * 2 * Math.PI) / CORNERS;
        // Who follows a runner is met; what stands in the way for good is gone round, or left.
        await p.walk({ x: HEARTH.x + Math.cos(a) * ROUND_M, z: HEARTH.z + Math.sin(a) * ROUND_M }, { within: 14, limit: 150, reach: 6, what: `corner ${k + 1}` }).catch((e) => { p.log(e.message.slice(0, 120)); p.still(); });
      }
      const run = await weigh(`round ${round + 1}, after the run`);
      await p.walk(HEARTH, { within: 5, limit: 400, reach: 6, what: 'the Hearth' });
      await p.fight({ home: HEARTH, limit: 700, done: () => !S().isDay });
      await p.fight({ home: HEARTH, m: 24, limit: 700, done: () => { crowd = Math.max(crowd, foes(30).length); return S().isDay; } });
      out.rounds.push({ minutes: Math.round((p.now() - t0) / 60000), crowd, run, dawn: await weigh(`round ${round + 1}, at dawn`) });
    }
    const [one, two] = out.rounds.slice(-2), wrong = [], kind = window.__gpuMemory?.held.size ? 'webgpu' : 'webgl';
    if (!one.dawn) return { ...out, weighed: false };
    const met = two.dawn.models - one.dawn.models;
    for (const [part, bound, what] of [['card', CARD_MB[kind], 'the graphics card'], ['page', PAGE_MB, 'the page\'s own memory']]) {
      if (two.dawn[part] > one.dawn[part] * CLIMB + 4 + met * A_BODY[part][kind]) wrong.push(`${what} holds ${two.dawn[part]} MB after the last round and held ${one.dawn[part]} after the one before, with ${met} new models`);
      const peak = Math.max(...weights.map((w) => w[part === 'card' ? 'cardMost' : 'page']));
      if (peak > bound) wrong.push(`${what} held ${peak} MB, and ${bound} is as much as it may`);
    }
    // With WebGPU the page's own memory climbs by some 25 MB a round and is not let go (Dec 23): its owner has it, and the fix makes this a fail.
    if (wrong.length) p[kind === 'webgpu' ? 'known' : 'fail'](wrong.join('; '));
    return { ...out, mobs: eyes().mobs.size };
  },
};
