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
    const seen = { casts: 0, lit: 0, blows: 0, grown: 0, greats: 0, burst: 0, felled: 0 };
    const now = () => eyes().now(), burns = (e) => (e.burnUntil ?? 0) > now(), there = (e) => e.health > 0 && !e.dyingUntil;
    // Few walk the land by day: it waits by the fire for the first of the night's.
    await p.fight({ home: HEARTH, limit: 700, done: () => !S().isDay });
    await p.until(() => foes(12).length, 120, 'the night\'s first monsters to come');
    await p.picture('fight');
    await p.turn('in a fight');
    await p.away('in a fight');
    // The game's own count of what came of it (powers/deeds.ts), since a monster can fall to the very blow that is asked about.
    const met = eyes().met, was = { ...met }, came = (what) => (met[what] ?? 0) - (was[what] ?? 0);
    for (let i = 0; i < 60 && !(came('grow') && came('burst:fire')) && seen.felled < 8; i++) {
      if (!S().isAlive) await p.rise();
      const f = foes(60, 40).filter((x) => !x.boss && x.e.type !== 'emberhusk' && there(x.e)).sort((a, b) => a.d - b.d - (a.e.health - b.e.health) / 40)[0]; // near, not one that falls at a touch, nor one of fire, which no fire lights
      if (!f) { await p.fight({ home: HEARTH, m: 24, limit: 5 }); continue; }
      const { e } = f, at = () => ({ x: e.position.x, y: e.position.y + 0.5, z: e.position.z });
      if (f.d > 9) await p.walk(() => e.position, { within: 8, limit: 60, fight: false, what: `a ${e.type}` }).catch(() => p.still());
      if (!there(e)) continue;
      await p.shoot(at); seen.casts += 1;
      if (burns(e)) seen.lit += 1;
      // A great blow is lost to whatever strikes the hero while it gathers, as it should be: it begins when nobody's arm is up.
      const quiet = async () => { for (let t = 0; t < 2.5 && foes(4).some((x) => (x.e.windupUntil ?? 0) > now()); t += 0.1) await p.seconds(0.1); };
      for (const blow of [came('grow') ? null : 'hit', 'heavy', 'heavy']) {
        if (!blow || (blow === 'heavy' && came('burst:fire')) || !burns(e) || !there(e)) continue;
        // A knife reaches a metre and a half: from two it cut the air, sixteen times over.
        await p.walk(() => e.position, { within: 1.3, limit: 8, fight: false, what: `the burning ${e.type}` }).catch(() => p.still());
        if (blow === 'heavy') await quiet();
        // Only a blow that met it and left it standing says anything: a maul fells it with the first, and nothing is left to grow.
        // A press cuts once before it gathers, so what a great blow did is counted from when it was let go.
        let had = e.health, stood = false, alight = false; // a fire can go out on the way to it
        await p[blow](() => { stood = there(e); had = e.health; alight = burns(e); return at(); });
        await p.seconds(0.3);
        if (!stood || (blow === 'hit' && !there(e))) seen.felled += 1;
        else if (alight && had - e.health >= 30) seen[blow === 'hit' ? 'blows' : 'greats'] += 1;
      }
    }
    Object.assign(seen, { grown: came('grow'), burst: came('burst:fire') });
    if (!seen.lit) p.fail(`no fireball lit anything: ${JSON.stringify(seen)}`);
    // One blow may have been the cut before it: what a fire never answers shows in every one.
    if (!seen.grown && seen.blows > 1) p.fail(`blows on burning monsters and no fire grew: ${JSON.stringify(seen)}`);
    if (!seen.burst && seen.greats > 1) p.fail(`great blows on burning monsters and nothing burst: ${JSON.stringify(seen)}`);
    if (!seen.blows && !seen.greats && !seen.felled) p.fail(`no blow met a burning monster: ${JSON.stringify(seen)}`);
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
    // The Ember Rift can hang over the very shrine, and its beam takes up whoever a fight leads into it: off the edge, and down again.
    const down = async () => { for (let i = 0; i < 4 && body().y > at.y + 25; i++) { const b = body(); await p.walk({ x: b.x + 60, z: b.z }, { within: 30, limit: 25, fight: false }).catch(() => p.still()); await p.seconds(2); } };
    for (let i = 0; i < 4 && !(S().litShrines ?? []).includes(at.key); i++) {
      await down();
      await p.walk(at, { within: 6, limit: 400, what: 'the shrine' });
      await p.fight({ m: 16 });
      await down();
      await p.walk(at, { within: 6, limit: 60, what: 'back to the shrine' }); // the fight may have led out of its reach (9 m)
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
