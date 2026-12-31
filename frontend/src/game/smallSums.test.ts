// Small sums that a player reads off the screen, or would hear.
import { expect, it } from 'vitest';
import { audioGain } from './audioSettings.ts';
import { DEATH_DISSOLVE_MS, DEATH_FALL_MS, dissolvePose } from './deathFx.ts';
import { computeEffective } from './progression.ts';
import { reduceClaim } from './questClaim.ts';

it('what is worn adds to every stat it names, piece by piece', () => {
  const table = { sword: { strength: 15, agility: 8 }, shield: { strength: 3, armor: 15 }, hat: { intellect: 4 } };
  expect(computeEffective({ strength: 10, agility: 10, intellect: 10, armor: 1 }, { weapon: 'sword', offhand: 'shield', head: 'hat', boots: null }, table))
    .toMatchObject({ strength: 28, agility: 18, intellect: 14, armor: 16 });
});

it('a body that dies stands as it is struck, lies whole once it has fallen, and is gone at the end', () => {
  expect(dissolvePose(0)).toEqual({ scale: 1, tip: 0 });
  const fallen = dissolvePose(DEATH_FALL_MS / DEATH_DISSOLVE_MS);
  expect([fallen.scale, fallen.tip]).toEqual([1, expect.closeTo(Math.PI / 2)]);
  expect([dissolvePose(1).scale, dissolvePose(2).scale]).toEqual([0, 0]);
});

it('a quest is paid once, and only when it is done', () => {
  const quest = (id: string, completed: boolean) => ({ id, completed, claimed: false }), next = () => quest('new', false);
  const feed = { quests: [quest('done', true), quest('begun', false)], completedQuestIds: new Set<string>() };
  expect(reduceClaim(feed, 'begun', next).claimed).toBeNull();
  const paid = reduceClaim(feed, 'done', next);
  expect([paid.claimed?.id, paid.quests.map((q) => q.id), reduceClaim(paid, 'done', next).claimed]).toEqual(['done', ['begun', 'new'], null]);
});

it('sound that is off is silent, whatever its slider says', () => {
  expect([audioGain(0.7, true), audioGain(0.7), audioGain(3)]).toEqual([0, 0.7, 1]);
});
