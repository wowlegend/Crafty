// @vitest-environment jsdom
// A night sent by a friend: the link their game makes opens a world here that is a minute from that dusk, with that lord coming and those walls round the fire.
import { beforeEach, expect, it, vi } from 'vitest';
import { bootWorld } from '../game/worldBoot.ts';
import { emptyPlaceholder, listWorlds, pruneEmptySlots, readWorld } from '../game/worldSaves.ts';
import { sessionStore } from '../game/worldSwitch.ts';
import { HALF_CYCLE_UNITS } from '../game/dayNight.ts';
import { t } from '../i18n/i18n.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { lordOf } from './lords/rules.ts';
import { LORD_STRINGS } from './lords/words.ts';
import { mergeStrings } from './nightStrings.ts';
import { comingIn } from './lords/run.ts';
import { nightText, useLastNight, watchNights } from './lastNight.ts';
import { openNight } from './openNight.ts';

const S = useGameStore.getState, seed = 4242, lord = lordOf({ seed, night: 7 });
beforeEach(() => { mergeStrings(LORD_STRINGS); localStorage.clear(); sessionStorage.clear(); useLastNight.setState({ last: null, theirs: null }); });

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
  expect(openNight('1.x.nonsense')).toBe(false);
  expect(openNight('nothing')).toBe(false);
  const said = nightText(t, useLastNight.getState().last!, 'https://game.test/');
  expect(said).toMatch(/^Crafty · Night 7 · \w+ the .* · one flame left of four · step 3 of the dark\n.*https:\/\/game\.test\/\?night=[\w.-]+$/);
  useGameStore.setState(useGameStore.getInitialState(), true);
  expect(openNight(new URL(said.split(' ').at(-1)!).searchParams.get('night')!)).toBe(true);
  bootWorld({ store: useGameStore, session: sessionStore(), saves: { listWorlds, readWorld, pruneEmptySlots, emptyPlaceholder } } as unknown as Parameters<typeof bootWorld>[0]);
  const s = S();
  expect(listWorlds()[0].name).toMatch(/^Night 7: \w+$/);
  expect({ seed: s.worldSeed, day: s.isDay, nights: s.nightCount, level: s.level, lit: s.hearthLit, wall: [...s.worldBlocks] }).toEqual({ seed, day: true, nights: 6, level: 9, lit: true, wall: [['20_50_9', 6], ['20_51_9', 6]] });
  expect(comingIn(s, true)).toMatchObject({ night: 7, type: lord.type, name: lord.name, natures: [...lord.natures, expect.any(String)] }); // step 3 is one trick more
  expect(s.dark).toEqual({ step: 3, open: 3, held: [] });
  expect((13 * HALF_CYCLE_UNITS - s.gameTime) / 2.5).toBeCloseTo(75);
});

it('tells who answers it how they did beside the one who sent it', () => {
  annsNight(0.5);
  useLastNight.setState({ theirs: useLastNight.getState().last });
  expect(annsNight(0.75)).toHaveBeenCalledWith('sent.better', 'quest');
  expect(annsNight(0)).toHaveBeenCalledWith('sent.worse', 'quest');
  expect(nightText(t, useLastNight.getState().last!)).toContain('the fire went out');
});
