// @vitest-environment jsdom
// A night sent by a friend: the link their game makes opens a world here that is a minute from that dusk, with that lord coming and those walls round the fire.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { bootWorld, latestOwnedWorld, visitorsWorld } from '../game/worldBoot.ts';
import { emptyPlaceholder, listWorlds, pruneEmptySlots, readWorld, writeWorld } from '../game/worldSaves.ts';
import { sessionStore } from '../game/worldSwitch.ts';
import { buildSaveData } from '../game/saveSchema.ts';
import { HALF_CYCLE_UNITS } from '../game/dayNight.ts';
import { WEAPON_LINE } from '../game/forge.ts';
import { t } from '../i18n/i18n.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { lordOf } from './lords/rules.ts';
import { LORD_STRINGS } from './lords/words.ts';
import { mergeStrings } from './nightStrings.ts';
import { comingIn } from './lords/run.ts';
import { nightText, useLastNight, watchNights } from './lastNight.ts';
import { openNight } from './openNight.ts';
import { packNight } from './sentNight.ts';

const S = useGameStore.getState, seed = 4242, lord = lordOf({ seed, night: 7 });
beforeEach(() => { mergeStrings(LORD_STRINGS); localStorage.clear(); sessionStorage.clear(); useLastNight.setState({ last: null }); useGameStore.setState({ sentNight: null }); });

/** Ann's seventh night, to its dawn, with this much of the fire left. */
function annsNight(flame: number) {
  const stop = watchNights(), told = vi.fn();
  useGameStore.setState({ worldSeed: seed, landKept: false, level: 9, nightCount: 6, isDay: true, gameTime: 13 * HALF_CYCLE_UNITS - 5, hearthLit: true, hearthFlame: 1, dark: { step: 3, open: 5, held: [0, 1, 2] }, addNotification: told, lords: { coming: lord, marks: [], tally: {} },
    worldBlocks: new Map([['20_50_9', 6], ['20_51_9', 6], ['21_40_9', 0], ['90_50_90', 3]]) });
  S().setGameTime(13 * HALF_CYCLE_UNITS + 1);
  useGameStore.setState({ hearthFlame: flame });
  S().setGameTime(14 * HALF_CYCLE_UNITS + 1);
  stop();
  return told;
}

it('goes from one player\'s dawn to another\'s dusk', () => {
  expect(annsNight(0.25)).toHaveBeenCalledWith('sent.can', 'quest');
  expect(openNight('1.x.nonsense')).toBe('bad');
  expect(openNight('nothing')).toBe('bad');
  const said = nightText(t, useLastNight.getState().last!, 'https://game.test/');
  expect(said).toMatch(/^The Last Fire · Night 7 · \w+ the .* · one flame left of four · step 3 of the dark\n.*https:\/\/game\.test\/\?night=[\w.-]+$/);
  useGameStore.setState(useGameStore.getInitialState(), true);
  expect(openNight(new URL(said.split(' ').at(-1)!).searchParams.get('night')!)).toBe('here');
  bootWorld({ store: useGameStore, session: sessionStore(), saves: { listWorlds, readWorld, pruneEmptySlots, emptyPlaceholder } } as unknown as Parameters<typeof bootWorld>[0]);
  const s = S();
  expect(listWorlds()[0].name).toMatch(/^Night 7: \w+$/);
  expect({ seed: s.worldSeed, day: s.isDay, nights: s.nightCount, level: s.level, lit: s.hearthLit, wall: [...s.worldBlocks] }).toEqual({ seed, day: true, nights: 6, level: 9, lit: true, wall: [['20_50_9', 6], ['20_51_9', 6]] });
  expect(comingIn(s, true)).toMatchObject({ night: 7, type: lord.type, name: lord.name, natures: [...lord.natures, expect.any(String)] }); // step 3 is one trick more
  expect(s.dark).toEqual({ step: 3, open: 3, held: [] });
  expect((13 * HALF_CYCLE_UNITS - s.gameTime) / 2.5).toBeCloseTo(75);
});

it('puts the very blade that held it in their hand, a smith\'s too', () => {
  annsNight(0.5);
  for (const blade of [...WEAPON_LINE, 'Giant Everfrost']) {
    const { code } = packNight({ ...useLastNight.getState().last!, blade, plus: 12 });
    expect(openNight(code)).toBe('here');
    const { equipment, weaponTemper } = listWorlds().map((w) => readWorld(w.id)!).find((w) => w.game_state!.sentNight === code)!.progression!;
    expect([equipment!.weapon, weaponTemper]).toEqual([blade, { [blade]: 12 }]);
  }
});

it('tells who answers it how they did beside the one who sent it', () => {
  annsNight(0.5);
  useGameStore.setState({ sentNight: packNight(useLastNight.getState().last!).code }); // as the world's own save says, whatever page loads it
  expect(annsNight(0.75)).toHaveBeenCalledWith('sent.better', 'quest');
  expect(annsNight(0)).toHaveBeenCalledWith('sent.worse', 'quest');
  expect(nightText(t, useLastNight.getState().last!)).toContain('the fire went out');
});

describe('a night that is only looked at', () => {
  const saves = { listWorlds, readWorld, pruneEmptySlots, emptyPlaceholder }, own = () => { writeWorld('local_mine', { name: 'Skyhold', is_owner: true, saved_at: '2026-12-01T10:00:00Z' }, buildSaveData({ ...useGameStore.getInitialState(), level: 21 }, {})); };
  const code = () => { annsNight(0.5); return packNight(useLastNight.getState().last!).code; };

  it('leaves the player their own world and hero, at the title and at a friend\'s door', () => {
    const night = code();
    own();
    expect(openNight(night)).toBe('here');
    expect(latestOwnedWorld(saves)!.entry.id, 'the next plain visit').toBe('local_mine');
    expect(visitorsWorld(saves, sessionStorage)!.entry.id, 'who goes to a friend from the page that shows the night').toBe('local_mine');
  });

  it('is what a newcomer goes on with, whose hero for a friend is a new one', () => {
    openNight(code());
    expect(latestOwnedWorld(saves)!.entry.name).toMatch(/^Night 7/);
    expect(visitorsWorld(saves, sessionStorage)).toBe(null);
  });

  it('is their own once it was played on past that night, at the title and at a friend\'s door', () => {
    openNight(code());
    const [{ id, name }] = listWorlds(), save = readWorld(id)!;
    writeWorld(id, { name: name!, is_owner: true, saved_at: '2026-12-31T10:00:00Z' }, { ...save, progression: { ...save.progression, nightCount: 8 } });
    expect([latestOwnedWorld(saves)!.entry.id, visitorsWorld(saves, sessionStorage)!.entry.id]).toEqual([id, id]);
  });

  it('is one world however often its link is pressed, till its night is over', () => {
    const night = code();
    for (let i = 0; i < 3; i++) expect(openNight(night)).toBe('here');
    expect(listWorlds()).toHaveLength(1);
    const [{ id, name }] = listWorlds(), save = readWorld(id)!;
    writeWorld(id, { name: name!, is_owner: true, saved_at: '2026-12-31T10:00:00Z' }, { ...save, game_state: { ...save.game_state, gameTime: 14 * HALF_CYCLE_UNITS + 5 } });
    openNight(night);
    expect(listWorlds()).toHaveLength(2);
  });

  it('says that there was no room, which is no fault of the link', () => {
    const night = code(), full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError'); });
    try { expect(openNight(night)).toBe('full'); } finally { full.mockRestore(); }
  });
});
