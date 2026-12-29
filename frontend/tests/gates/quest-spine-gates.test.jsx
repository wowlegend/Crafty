// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, cleanup, act } from '@testing-library/react';
import { HUB_NPCS, makeNpcEntity } from '../../src/world/npcSpawn.js';
import { ecs } from '../../src/ecs/world.js';
import { talkToNearest } from '../../src/input/talk.js';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { on, emit as busEmit, EVENTS } from '../../src/game/eventBus.js';
import { buildSaveData, PERSISTED_KEYS } from '../../src/game/saveSchema.js';
import { makeQuestSpine } from '../../src/night/questSpineRun.js';
import { SpineCard } from '../../src/night/questSpineViews.jsx';
import { NIGHT_STRINGS, mergeStrings } from '../../src/night/nightStrings.js';
import { STORY_STRINGS } from '../../src/night/storyWords.ts';
import { GameMethods } from '../../src/GameMethods.ts';
import { makeTales } from '../../src/missions/secrets/tales.ts';
import { seedClimate } from '../../src/world/climate.ts';
import { goalOf, settled } from '../../src/game/road.ts';
import { company } from '../../src/net/company.ts';
import { notificationText } from '../../src/ui/notifications.ts';
import { TOLD } from '../_support/told.ts';
import beforeTheCut from '../saves/2026-10-28-before-the-cut.json';
import cubeLand from '../saves/2026-12-13-cube-land.json';

// How the story begins, over the real store, the real talk router with villagers in the ECS and the real event bus: Old Pike hands
// over the fire, Mara a shield, and the first dawn sends the player to the ring. In the running game: tests/e2e/quest-spine.spec.js.

const OLD_SAVES = Object.entries(import.meta.glob('../saves/*.json', { eager: true, import: 'default' }));
mergeStrings(NIGHT_STRINGS);
mergeStrings(STORY_STRINGS);
let clock = 0, spine, offStore;
const S = () => useGameStore.getState();
const talkTo = (role) => {
  for (const e of [...ecs.entities]) ecs.remove(e);
  const e = ecs.add(makeNpcEntity(HUB_NPCS.find((x) => x.role === role), `npc-${role}`, 20));
  useGameStore.setState({ gameCamera: { position: { x: e.position.x + 1, y: 21.6, z: e.position.z } } });
  const out = talkToNearest(S());
  useGameStore.setState({ showForge: false, showTradingInterface: false });
  return out;
};

beforeEach(() => {
  useGameStore.setState(useGameStore.getInitialState(), true);
  useGameStore.setState({ addNotification: vi.fn(), grantXP: vi.fn(), isDay: true, lastHurtAt: -1e9, hearthLit: true, hearthFlame: 1 });
  clock = 1000;
  spine = makeQuestSpine({ getState: useGameStore.getState, setState: useGameStore.setState, on, events: EVENTS, now: () => clock });
  useGameStore.setState({ spineTalk: spine.talk });
  offStore = useGameStore.subscribe(spine.onStore);
});
afterEach(() => {
  spine.stop();
  offStore();
  for (const e of [...ecs.entities]) ecs.remove(e);
  cleanup();
});

it('one Talk with Pike, one with Mara, who gives a shield they wear, and a night: then the ring', () => {
  expect(talkTo('smith'), 'before Pike has spoken Mara only sells').toBe('forge');
  expect(talkTo('guide')).toBe('spine');
  expect([S().questSpine, S().spineCard.mode, S().coins]).toEqual([{ index: 1 }, 'done', 10]);
  expect(S().grantXP).toHaveBeenCalledWith(40, 'Quest');
  expect(talkTo('smith')).toBe('spine');
  expect([S().questSpine, S().equipment.offhand]).toEqual([{ index: 2 }, 'Wooden Shield']);
  expect(talkTo('smith')).toBe('forge');
  busEmit(EVENTS.dawn, 1, 0);
  expect([S().questSpine, S().missionCard.id]).toEqual([{ index: 3 }, 'story.dawn']);
  useGameStore.setState({ missionCard: null });
  busEmit(EVENTS.dawn, 2, 0);
  expect(S().missionCard, 'told at every dawn').toBe(null);
});

it('a fire that went out is not praised, and a night already behind them needs no second one', () => {
  useGameStore.setState({ questSpine: { index: 2 }, hearthFlame: 0 });
  busEmit(EVENTS.dawn, 1, 0);
  expect(S().missionCard.over).toBe('story.dawn.over.out');
  useGameStore.setState({ questSpine: { index: 1 }, nightCount: 2, missionCard: null });
  talkTo('smith');
  expect([S().questSpine, S().missionCard.id]).toEqual([{ index: 3 }, 'story.dawn']);
});

it('a night behind them brings what it brings, though Pike or Mara still waits: at the next dawn, and in a save from before there was a story', () => {
  expect(settled(S())).toBe(false);
  busEmit(EVENTS.dawn, 1, 0);
  expect([settled(S()), goalOf(S()), S().missionCard]).toEqual([true, 'pike', null]);
  for (const save of [beforeTheCut, cubeLand]) {
    act(() => S().loadWorldData(save));
    expect([S().nightCount, settled(S()), goalOf(S())]).toEqual([3, true, 'shield']);
  }
});

it('a night held in a friend\'s world is held: Mara\'s shield asks for no other, and what a night gives comes, there or at home', () => {
  const paid = () => S().grantXP.mock.calls.filter(([xp]) => xp === 120).length;
  try {
    company.role = 'guest';
    useGameStore.setState({ questSpine: { index: 1 }, nightCount: 4 });
    busEmit(EVENTS.dawn, 4, 0);
    useGameStore.setState({ isDay: false });
    talkTo('smith');
    expect([goalOf(S()), paid()], 'the night that is on is still to be held').toEqual(['night', 0]);
    // A save from when nobody was told of it: they went home, where nights went by too.
    company.role = 'solo';
    act(() => S().loadWorldData(buildSaveData({ ...S(), nightCount: 2, isDay: true }, { position: { x: 0, y: 20, z: 0 } })));
    expect([S().questSpine, S().missionCard?.id, paid()]).toEqual([{ index: 3 }, 'story.dawn', 1]);
    company.role = 'guest';
    useGameStore.setState({ questSpine: { index: 1, held: true }, isDay: true, missionCard: null });
    talkTo('smith');
    expect([S().questSpine, S().missionCard?.id, paid()]).toEqual([{ index: 3 }, 'story.dawn', 2]);
  } finally { company.role = 'solo'; }
});

it('whoever mended a place before Mara or the night, and closed the page, is still given what both give', () => {
  const again = (index, more) => { const save = buildSaveData({ ...S(), questSpine: { index }, missions: { bell: { seen: true, done: true } }, ...more }, { position: { x: 0, y: 20, z: 0 } }); act(() => S().loadWorldData(save)); };
  again(1);
  talkTo('smith');
  expect(S().equipment.offhand).toBe('Wooden Shield');
  again(2, { nightCount: 1, gameTime: 1000, isDay: false });
  busEmit(EVENTS.dawn, 1, 0);
  expect(S().missionCard?.id).toBe('story.dawn');
  // One whose beats are all behind it comes back as it was saved.
  again(3, { nightCount: 2 });
  expect(S().questSpine).toEqual({ index: 3 });
  // In a world from before the story the bell was no part of it, and nothing waits for Mara.
  again(1, { questSpine: { index: 1, accepted: true, done: false } });
  expect(goalOf(S())).toBe('home');
});

it('a story comes back as it was saved, from every version there was, and says no more of a night once its beginning is over', () => {
  const open = (save) => { act(() => S().loadWorldData(structuredClone(save))); return S().questSpine; };
  const saved = () => JSON.parse(JSON.stringify(buildSaveData(S(), { position: { x: 0, y: 20, z: 0 } })));
  expect(OLD_SAVES.length).toBeGreaterThan(6);
  for (const [name, save] of OLD_SAVES) {
    const first = open(save);
    expect(open(saved()), name).toEqual(first);
    if (first.index === 3) expect(first, name).toEqual({ index: 3 });
  }
  // The version of 24 Dec 2026, 12:30 UTC, wrote it into finished ones too.
  const touched = saved();
  touched.questState = { ...touched.questState, spine: { index: 3, held: true } };
  expect(open(touched)).toEqual({ index: 3 });
});

it('nobody hands over a fire that is out', () => {
  useGameStore.setState({ hearthLit: false });
  expect(talkTo('guide')).not.toBe('spine');
  expect(S().questSpine).toEqual({ index: 0 });
});

it('Old Pike says what the screen says to do now, and thanks whoever has mended the ring', () => {
  const says = (more) => {
    useGameStore.setState({ questSpine: { index: 3 }, missions: {}, ...more });
    S().addNotification.mockClear();
    expect(talkTo('guide')).toBe('hint');
    const [[key, , { vars }]] = S().addNotification.mock.calls;
    return notificationText({ key, vars });
  };
  expect(says({ questSpine: { index: 2 } })).toMatch(/^Old Pike: Ready\? Start the night/);
  expect(says({ missions: { bell: { heard: true } } })).toMatch(/: Find the Sunken Bell$/);
  expect(says({ missions: { bell: { done: true } } })).toMatch(/: Go home and see the ring rise$/);
  expect(says(TOLD)).toMatch(/Thank you, keeper/);
});

it('a story of Pike\'s own is told, and ended, where it stands', () => {
  seedClimate(12345);
  const tales = makeTales({ getState: useGameStore.getState, setState: useGameStore.setState, now: () => clock }, { found: () => 0, say() {}, sound() {}, once: () => true, later() {} });
  GameMethods.mission = { use: () => false, tell: tales.talk };
  try {
    useGameStore.setState({ questSpine: { index: 3 }, missions: { bell: { done: true } } });
    const step = () => { const said = talkTo('guide'), { mode, tale } = S().spineCard; return [said, mode, tale, tales.tale('guide').n]; };
    expect(step()).toEqual(['spine', 'offer', 'guide', 1]);
    const { missions } = S();
    useGameStore.setState({ missions: { ...missions, tales: { guide: { ...missions.tales.guide, n: 2 } } } });
    expect(step()).toEqual(['spine', 'done', 'guide', 3]);
  } finally { delete GameMethods.mission; }
});

describe('the save', () => {
  it('holds how far they are, and a load brings it back made safe', () => {
    expect(PERSISTED_KEYS).toContain('questSpine');
    useGameStore.setState({ questSpine: { index: 2 } });
    const saved = buildSaveData(S(), { position: { x: 0, y: 20, z: 0 } });
    expect(saved.questState.spine).toEqual({ index: 2 });
    useGameStore.setState({ questSpine: { index: 0 } });
    act(() => S().loadWorldData(saved));
    expect(S().questSpine).toEqual({ index: 2 });
    act(() => S().loadWorldData({ ...saved, questState: { ...saved.questState, spine: { index: 99 } } }));
    expect(S().questSpine, 'a junk record from a load stood').toEqual({ index: 3 });
  });
});

it('the card says who speaks, what they say and what is next, as it is', () => {
  talkTo('guide');
  render(<SpineCard />);
  const card = () => screen.getByTestId('spine-card').textContent;
  expect(card()).toMatch(/Old Pike the Warden.*You are its keeper.*Next: Mara/);
  const mara = (more) => { act(() => { useGameStore.setState({ questSpine: { index: 1 }, nightCount: 0, isDay: true, ...more }); talkTo('smith'); }); return card().split('better.')[1]; };
  expect(mara()).toBe('You wear the Wooden Shield.Next: the night. Look around first, or start it at the fire.');
  expect(mara({ isDay: false })).toMatch(/Next: keep them off the fire until dawn/);
  expect(mara({ equipment: { ...S().equipment, offhand: 'Iron Shield' }, nightCount: 3 }), 'a night already held').toBe('The Wooden Shield is in your bag.');
});
