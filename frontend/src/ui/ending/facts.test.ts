import { describe, expect, it } from 'vitest';
import { journeyFacts } from './facts.ts';
import { WORDS } from './words.ts';

const ids = (s: Parameters<typeof journeyFacts>[0]) => journeyFacts(s).map((f) => f.id);

describe('what the ending tells of a journey', () => {
  it('tells what happened, and nothing that did not', () => {
    expect(journeyFacts({ nightCount: 23, level: 17, questState: { stats: { kills: 1284 } }, missions: { bell: { done: true }, mirror: { done: false }, giant: { done: true } } }))
      .toEqual([
        { id: 'nights', icon: 'moon', n: 23, counted: true }, { id: 'level', icon: 'star', n: 17 },
        { id: 'slain', icon: 'sword', n: 1284, counted: true }, { id: 'missions', icon: 'trophy', n: 2, counted: true },
      ]);
    expect(ids({})).toEqual([]);
    expect(ids({ level: 3, nightCount: NaN, questState: { stats: { kills: -4 } }, squad: [] })).toEqual(['level']);
    expect(ids({ level: 3, nightCount: 1, isDay: false }), 'the first night is not held yet').toEqual(['level']);
  });
  it('five at most, the friend among them', () => {
    const all = { nightCount: 1, level: 2, litShrines: ['0_1'], questState: { stats: { kills: 3 } }, missions: { bell: { done: true } }, squad: [{ type: 'frostkit' }] };
    expect(ids(all)).toEqual(['nights', 'level', 'slain', 'missions', 'friend']);
    expect(ids({ ...all, squad: [] })).toContain('shrines');
  });
  it('the pup is the friend it names, before any creature', () => {
    const friend = (s: Parameters<typeof journeyFacts>[0]) => journeyFacts(s).find((f) => f.id === 'friend')?.friend;
    const squad = [{ type: 'frostkit' }];
    expect(friend({ squad })).toEqual({ type: 'frostkit' });
    expect(friend({ squad, pup: { name: 'Comet' } })).toEqual({ name: 'Comet' });
    expect(friend({ pup: { name: null } })).toEqual({ name: null });
  });
  it('has a word for each in every language', () => {
    for (const table of Object.values<Record<string, string>>(WORDS)) for (const id of ['nights.one', 'nights.other', 'level', 'slain.one', 'slain.other', 'missions.one', 'missions.other', 'shrines.one', 'shrines.other', 'friend']) expect(table[`ending.fact.${id}`], id).toBeTruthy();
  });
});
