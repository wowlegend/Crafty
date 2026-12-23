// The open world: a death and the way back, a shrine held, the dragon and the end of the story.
import { byId } from '../page/hands.js';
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
    await p.show('victory-keep-exploring', 12);
    await p.seconds(1);
    await p.tap('victory-keep-exploring');
    await p.play();
    if (byId('victory-overlay')) await p.until(() => !byId('victory-overlay'), 3, 'the win screen to close');
    await p.seconds(1);
    const goal = ['objective-line', 'hud-way'].map(byId).find((el) => el?.getClientRects().length && el.textContent.includes('Blight Heart'));
    if (goal) p.fail(`the dragon is dead and the screen still says "${goal.textContent}"`);
    return { tries: falls, level: S().level, weapon: S().equipment.weapon };
  },
};
