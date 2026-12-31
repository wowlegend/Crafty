// The nearest cave: found by its mouth, walked to its end in the dark, its ore won and what sleeps by the best of it met.
import { homeCaves } from '../../../src/world/caves/where.ts';
import { climateNoise, seedClimate } from '../../../src/world/climate.js';
import { CHUNK_SIZE } from '../../../src/world/chunkLayout.js';
import { SPOT } from '../../../src/world/caves/ore.ts';

/** The ore that stands out of the walls within `m` metres, nearest first. */
function oreBy(eyes, at, m, up = 6) {
  const out = [];
  for (const [key, spots] of eyes().ore) {
    const [cx, cz] = key.split('_').map(Number);
    for (let o = 0; o < spots.length; o += SPOT) {
      const n = [3, 4, 5].map((k) => spots[o + k]), size = spots[o + 8];
      const p = { x: cx * CHUNK_SIZE + spots[o] + n[0] * 0.32 * size, y: spots[o + 1] + n[1] * 0.32 * size, z: cz * CHUNK_SIZE + spots[o + 2] + n[2] * 0.32 * size, block: spots[o + 6], cell: `${key} ${spots[o + 7]}`, out: { x: n[0], z: n[2] } };
      const d = Math.hypot(p.x - at.x, p.z - at.z);
      if (d < m && Math.abs(p.y - at.y) < up) out.push({ ...p, d });
    }
  }
  return out.sort((a, b) => a.d - b.d);
}

/** Whether ore is seen from there, with no rock on the way: the list above also has what grows in caves that are shut in, metres behind the wall. */
function inSight(floor, from, o) {
  const d = Math.hypot(o.x - from.x, o.y - from.y, o.z - from.z);
  for (let t = 0.2; t < d - 0.4; t += 0.2) { const k = t / d; if (floor(from.x + (o.x - from.x) * k, from.z + (o.z - from.z) * k, from.y + (o.y - from.y) * k - 0.1, 0, 0) === Infinity) return false; }
  return true;
}

/** What the first cave's guard is made round (missions/caves/caves.ts prizeOf). */
const HEART = 4;

export const cave = {
  name: 'cave', does: 'the nearest cave is found and walked to its end, and its ore is won', limit: 900,
  async play(p, { S, body, eye, eyes, count }) {
    seedClimate(S().worldSeed);
    const [c] = homeCaves(climateNoise());
    if (!c) p.fail('no cave in this world');
    const had = ['coal', 'iron', 'gold', 'diamond'].map(count);
    let won = 0, blows = 0, fought = 0;
    const guard = () => eyes().mobs.entities.find((e) => e.missionCave === c.id && e.health > 0 && !e.dyingUntil), won_ = () => S().missions?.caves?.[c.id] === 2;
    // A crate that fell on the way opens over the game, in the middle of a step too.
    const past = async (step) => {
      const shut = async () => { await p.seconds(0.2); if (S().showCrates) await p.close(); };
      await shut();
      return step().catch(async (e) => { if (!S().showCrates) throw e; await shut(); return step(); });
    };
    const go = (to, how) => past(() => p.walk(to, how));
    await go(c.nodes[0], { within: 2, limit: 200, what: 'the mouth of a cave' });
    await p.picture('cave-mouth');
    // All the ore it has come by: a swing at a foe takes what is beside it too.
    const seen = new Set(), mid = { x: (c.x0 + c.x1) / 2, y: (c.y0 + c.y1) / 2, z: (c.z0 + c.z1) / 2 };
    const cells = () => oreBy(eyes, mid, Math.hypot(c.x1 - c.x0, c.z1 - c.z0) / 2, c.y1 - c.y0).map((o) => o.cell), look = () => { for (const k of cells()) seen.add(k); };
    const found = new Set();
    const strike = async (m) => {
      for (let i = 0; i < 40; i++) {
        const near = oreBy(eyes, body(), m);
        for (const o of near) if (!found.has(o.cell) && inSight(S().getMobFloor, eye(), o)) found.add(o.cell);
        const [ore] = near.filter((o) => found.has(o.cell) && o.y < body().y + 2.6);
        if (!ore) return;
        await go({ x: ore.x + ore.out.x * 1.4, z: ore.z + ore.out.z * 1.4 }, { within: 1.3, limit: 20, what: 'an ore' }).catch(() => p.still());
        const stands = () => oreBy(eyes, ore, 0.05).length > 0;
        for (let k = 0; stands(); k++) {
          if (k >= 14) p.fail(`fourteen blows on ore at ${[ore.x, ore.y, ore.z].map((v) => v.toFixed(1))} and it stands`);
          blows += 1; look();
          // The last blow, or one that took the rock before it: the land is made again.
          if (await past(() => p.dig(ore))) await p.until(() => !stands(), 1.2, 'the ore').catch(() => {});
        }
        won += 1;
        if (won === 1) await p.picture('ore-won');
      }
    };
    for (let i = 1; i <= c.hall; i++) {
      await go(c.nodes[i], { within: 1.6, limit: 30, what: `the way down, ${i} of ${c.hall}` });
      look();
      if (i === c.gallery) { await p.picture('cave-gallery'); await strike(9); }
      if (i === c.hall) {
        await p.until(() => won_() || guard(), 6, 'the guard of the hall');
        await p.picture('cave-hall');
        const from = p.now();
        // It may win: whoever fell comes back down, and it is a little gentler each time (src/game/greatOnes.ts eased).
        for (let falls = 0; !won_(); falls++) {
          if (falls > 3) { const e = guard(); p.fail(`the guard of the hall won ${falls} times; ${e ? `${Math.round(e.health)} of ${e.maxHealth} of it is left, ${e.missionSleeps ? 'asleep' : e.routed ? 'on its way home' : 'awake'}` : 'it is gone'}`); }
          if (falls) {
            await p.rise();
            p.log(`the guard of the hall won, ${falls} so far`);
            for (let k = 0; k <= c.hall; k++) await go(c.nodes[k], { within: 2, limit: k ? 30 : 200, what: `the way back down, ${k} of ${c.hall}` });
          }
          await p.until(() => won_() || guard(), 6, 'the guard of the hall');
          await p.until(() => guard()?.missionSleeps === false, 4, 'the guard to wake').catch(async () => { await go(guard().position, { within: 4, limit: 20, what: 'the sleeper' }); });
          if (!falls) await p.picture('cave-guard');
          await p.until(() => !S().missionShot, 6, 'the end of its waking');
          for (let k = 0; k < 12 && !won_() && S().isAlive; k++) await p.fight({ m: 22, limit: 40 });
          if (S().isAlive && !won_()) { const e = guard(), b = body(); p.fail(e ? `the guard stands ${Math.hypot(e.position.x - b.x, e.position.z - b.z).toFixed(1)} m off and ${(e.position.y - b.y).toFixed(1)} up, ${Math.round(e.health)} of ${e.maxHealth}, ${e.missionSleeps ? 'asleep' : e.routed ? 'on its way home' : 'awake'}` : 'the guard is gone, and nobody won'); }
        }
        fought = Math.round((p.now() - from) / 1000);
        await p.until(() => count(c.veins.find((v) => v.heart).ore) > 0, 2, 'its heart');
        await strike(16);
      }
    }
    const got = ['coal', 'iron', 'gold', 'diamond'].map((n, i) => count(n) - had[i]);
    if (won < 8) p.fail(`only ${won} ore in the nearest cave`);
    // What is left is counted all the way out: from the hall a phone has let go of the land by the mouth.
    const left = new Set(cells());
    for (let i = c.hall; i >= 0; i -= 2) { await go(c.nodes[i], { within: 2, limit: 30, what: `the way out, ${i}` }); for (const k of cells()) left.add(k); }
    const gone = [...seen].filter((k) => !left.has(k)).length;
    // Ore deep in a wall shows only once the rock before it is gone, and a blow that takes both brings one nobody saw.
    const unseen = got.reduce((a, n) => a + n, 0) - gone - HEART;
    if (unseen < 0 || unseen > 2) p.fail(`${gone} ore came away, ${HEART} were its guard's heart, and ${got} is in the bag`);
    return { won, blows, fought, coal: got[0], iron: got[1], gold: got[2], diamond: got[3], health: Math.round(S().playerHealth) };
  },
};
