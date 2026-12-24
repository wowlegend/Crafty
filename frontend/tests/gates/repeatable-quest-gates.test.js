import { describe, it, expect } from 'vitest';
import { QUEST_LIST, makeRepeatableQuest } from '../../src/quests/list.js';
import { nextQuest } from '../../src/quests/journal.ts';

describe('a player who has done every quest there is', () => {
  it('goes on being given bounties, each its own and bigger than the last', () => {
    const claimed = new Set(QUEST_LIST.map((q) => q.id)), active = [], given = [];
    for (let i = 0; i < 12; i++) {
      while (active.length < 3) { active.push(nextQuest(claimed, active)); given.push(active.at(-1)); }
      claimed.add(active.shift().id);
    }
    expect(new Set(given.map((q) => q.id)).size).toBe(given.length);
    given.slice(1).forEach((q, i) => {
      expect(q).toMatchObject({ type: 'kill', progress: 0, claimed: false });
      expect(q.target).toBeGreaterThan(given[i].target);
      expect(q.xpReward).toBeGreaterThan(given[i].xpReward);
    });
  });

  it('and one that can be done, whatever a save says of how many there were', () => {
    for (const seq of [undefined, null, NaN, -4, 2.7, Infinity, 'nonsense']) {
      const { id, target, xpReward } = makeRepeatableQuest(seq);
      expect([/^bounty_\d+$/.test(id), Number.isFinite(target) && target > 0, Number.isFinite(xpReward) && xpReward > 0], String(seq)).toEqual([true, true, true]);
    }
  });
});
