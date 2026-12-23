// The open world: a death and the way back, a shrine held, the dragon and the end of the story.
import { byId } from '../page/hands.js';
import { HEARTH } from './opening.js';
import { blightHeartSite } from '../../../src/world/blightHeart.js';

export const death = {
  name: 'death', does: 'the player falls, reads the screen, and stands up with what they had', limit: 90,
  async play(p, { S, body, eyes }) {
    const keep = { level: S().level, coins: S().coins, weapon: S().equipment.weapon, blocks: S().worldBlocks.size };
    const falls = p.tally.falls;
    // The one thing the robot does to the game and not through it: a blow nothing survives. The first seconds after
    // standing up take no harm, so it is dealt until it lands.
    const b = body();
    for (let i = 0; i < 20 && S().isAlive; i++) { S().damagePlayer(S().maxHealth * 9, 'robot'); await p.seconds(0.6); }
    if (S().isAlive) p.fail('twelve seconds of mortal blows did not end the player');
    await p.show('death-screen');
    await p.rise();
    if (p.tally.falls !== falls + 1) p.fail('one death was counted as another number');
    if (S().playerHealth < 1) p.fail('the player rose with no health');
    for (const [k, v] of Object.entries({ level: S().level, coins: S().coins, weapon: S().equipment.weapon, blocks: S().worldBlocks.size })) if (k !== 'coins' && v !== keep[k]) p.fail(`a death changed the player's ${k} from ${keep[k]} to ${v}`);
    await p.walk({ x: body().x + 3, z: body().z + 3 }, { limit: 20, what: 'the first steps after a death' });
    return { fellAt: [b.x, b.z].map(Math.round), roseAt: [body().x, body().z].map(Math.round), coinsLost: keep.coins - S().coins, mobs: eyes().mobs.size };
  },
};

/**
 * The powers' three rules (src/powers/states.ts) met by the blade: a spell lights a monster, a light blow makes what it holds
 * grow, a great one bursts it out. The fight and the powers once went live fit each alone and deaf to each other, with every
 * test green.
 */
export const powers = {
  name: 'powers', does: 'a spell lights a monster, a blow makes the fire grow, and a great blow bursts it', limit: 240,
  async play(p, { S, eyes, foes }) {
    const seen = { casts: 0, lit: 0, blows: 0, grown: 0, greats: 0, burst: 0 };
    const now = () => eyes().now(), burns = (e) => (e.burnUntil ?? 0) > now(), there = (e) => e.health > 0 && !e.dyingUntil;
    // Few walk the land by day: it waits by the fire for the first of the night's.
    await p.fight({ home: HEARTH, limit: 700, done: () => !S().isDay });
    await p.until(() => foes(12).length, 120, 'the night\'s first monsters to come');
    await p.picture('fight');
    await p.turn('in a fight');
    for (let i = 0; i < 60 && !(seen.grown && seen.burst); i++) {
      if (!S().isAlive) await p.rise();
      const f = foes(60, 40).find((x) => !x.boss && there(x.e) && x.e.health > 40);
      if (!f) { await p.fight({ home: HEARTH, m: 24, limit: 5 }); continue; }
      const { e } = f, at = () => ({ x: e.position.x, y: e.position.y + 0.5, z: e.position.z });
      if (f.d > 9) await p.walk(() => e.position, { within: 8, limit: 120, fight: false, what: `a ${e.type}` });
      if (!there(e)) continue;
      await p.shoot(at); seen.casts += 1;
      if (burns(e)) seen.lit += 1; else if (seen.casts > 7 && !seen.lit) p.fail('eight fireballs lit nothing');
      if (!burns(e) || !there(e)) continue;
      await p.walk(() => e.position, { within: 2.1, limit: 12, fight: false, what: `the burning ${e.type}` }).catch(() => p.still());
      if (!burns(e) || !there(e)) continue;
      // What it holds is sized 1 to 3 (powers/states.ts): a light blow adds one, and a great one lets it all out, back to 1. Whether it
      // burns after that says nothing, since its neighbours light it again.
      for (const [great, times, came] of [[false, 'blows', 'grown'], [true, 'greats', 'burst']]) {
        const had = e.health, size = e.stateSize ?? 1;
        if (great) await p.heavy(at); else await p.hit(at);
        if (e.health >= had || !there(e)) break; // it stepped out of the way, or fell
        seen[times] += 1;
        if (great ? (e.stateSize ?? 1) < size : (e.stateSize ?? 1) > size) seen[came] += 1; else break;
      }
      if (seen.blows > 11 && !seen.grown) p.fail(`twelve blows on burning monsters and no fire grew: ${JSON.stringify(seen)}`);
      if (seen.greats > 11 && !seen.burst) p.fail(`twelve great blows on burning monsters and nothing burst: ${JSON.stringify(seen)}`);
    }
    if (!seen.grown || !seen.burst) p.fail(`the three rules were not seen: ${JSON.stringify(seen)}`);
    return seen;
  },
};

export const shrine = {
  name: 'shrine', does: 'the nearest shrine is walked to, held against two waves and lit, and Pike pays for it', limit: 240,
  async play(p, { S, nearestShrine, body, far }) {
    const at = nearestShrine();
    if (!at) p.fail('no shrine within 640 m');
    const start = body();
    if (S().questSpine.index === 3 && !S().questSpine.accepted) await p.talkTo('guide', () => S().questSpine.accepted, 'the shrine errand');
    for (let i = 0; i < 4 && !(S().litShrines ?? []).includes(at.key); i++) {
      await p.walk(at, { within: 6, limit: 400, what: 'the shrine' });
      await p.fight({ m: 16 });
      await p.talk();
      await p.fight({ m: 18, home: at, leash: 13, limit: 60, done: () => (S().litShrines ?? []).includes(at.key) });
      await p.close();
    }
    if (!(S().litShrines ?? []).includes(at.key)) p.fail('four holds and the shrine is still dark');
    if (S().questSpine.index === 3) await p.talkTo('guide', () => S().questSpine.index > 3, 'handing the shrine errand in');
    return { metres: Math.round(far(start, at)), level: S().level };
  },
};

export const dragon = {
  name: 'dragon', does: 'the lair is reached on foot, the dragon is fought to its end, and play goes on after', limit: 600,
  async play(p, { S, eyes }) {
    const lair = blightHeartSite();
    if (S().questSpine.index === 5 && !S().questSpine.accepted) await p.talkTo('guide', () => S().questSpine.accepted, 'the dragon errand');
    await p.walk({ x: lair.x ?? lair[0], z: lair.z ?? lair[2] ?? lair[1] }, { within: 30, limit: 900, what: 'the Blight Heart', reach: 7 });
    let falls = 0;
    for (; falls < 8 && !S().bossDefeated; falls++) {
      await p.walk({ x: lair.x, z: lair.z }, { within: 24, limit: 900, what: 'the Blight Heart', reach: 6 });
      await p.until(() => eyes().boss.active, 20, 'the dragon to wake');
      await p.fight({ m: 80, up: 40, limit: 400, done: () => S().bossDefeated });
      if (!S().isAlive) await p.rise();
    }
    if (!S().bossDefeated) p.fail(`eight tries and the dragon has ${Math.round(S().bossHealth)} left`);
    await p.seconds(1);
    const goal = ['objective-line', 'hud-way'].map(byId).find((el) => el?.getClientRects().length && el.textContent.includes('Blight Heart'));
    if (goal) p.fail(`the dragon is dead and the screen still says "${goal.textContent}"`);
    return { tries: falls, level: S().level, weapon: S().equipment.weapon };
  },
};
