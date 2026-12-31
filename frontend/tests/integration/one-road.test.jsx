// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup, act } from '@testing-library/react';
import { followed } from '../../src/ui/following.js';
import { ObjectiveLine } from '../../src/ui/hud/Way.jsx';
import { QuestLog } from '../../src/ui/QuestLog.tsx';
import { useGameStore } from '../../src/store/useGameStore';
import { GameMethods } from '../../src/GameMethods';
import { makeMissions } from '../../src/missions/missions.ts';
import { missionRuns } from '../../src/missions/live.ts';
import { MissionObjective } from '../../src/missions/hud.tsx';
import { MISSIONS } from '../../src/missions/list.ts';
import { sitesHere } from '../../src/missions/ward.ts';
import { toCopy } from '../../src/missions/tower/plan.ts';
import { mergeStrings } from '../../src/night/nightStrings.ts';
import { STORY_STRINGS } from '../../src/night/storyWords.ts';
import { company } from '../../src/net/company.ts';

const HERE = { x: 0, y: 60, z: 0 };
/** A player whose first night is behind them. */
const state = (more = {}) => ({ questSpine: { index: 3 }, missions: {}, ...more });
const roadTo = (road) => { GameMethods.mission = { road: () => road, mark: () => road?.at ?? null }; };
afterEach(() => { cleanup(); vi.useRealTimers(); delete GameMethods.mission; useGameStore.setState(useGameStore.getInitialState(), true); });

describe('the way follows the one road', () => {
  it('the mission heard of leads, on a trail nothing does, and with a piece won it is home', () => {
    roadTo(null);
    expect(followed(state(), HERE, {}), 'a mission nobody has heard of is no goal yet').toBe(null);
    roadTo({ id: 'bell', at: { x: 0, z: -120 } });
    expect(followed(state(), HERE, {})).toEqual({ kind: 'mission', x: 0, z: -120 });
    roadTo({ id: 'pup', at: null });
    expect(followed(state(), HERE, {}), 'on a trail nothing points, least of all somewhere else').toBe(null);
    expect(followed(state({ missions: { bell: { done: true } } }), HERE, {}).kind).toBe('home');
  });

  it('names what to do', () => {
    vi.useFakeTimers();
    useGameStore.setState(state({ missions: { bell: { heard: true } }, hearthLit: true }));
    roadTo({ id: 'bell', at: null });
    const { getByTestId } = render(<ObjectiveLine quests={[]} />);
    act(() => vi.advanceTimersByTime(1100));
    expect(getByTestId('road-line').textContent).toMatch(/road\.bell|Sunken Bell/);
  });
});

describe('the line, the compass and the Journal name the same next thing', () => {
  for (const words of [STORY_STRINGS, ...MISSIONS.map((m) => m.words)]) if (words) mergeStrings(words);
  const store = useGameStore, S = store.getState;
  const missions = makeMissions({ getState: S, setState: store.setState, methods: GameMethods, deny() {}, sites: sitesHere, mobs: () => [], remove() {}, now: () => 0 });
  /** What the three say to a player `off` metres from the middle of a place, or at the fire. */
  const says = (at, off, more) => {
    const c = at ? missionRuns()[at].middle() : HERE, far = Math.hypot(c.x, c.z) || 1, k = (far - off) / far; // on the village's side of it
    GameMethods.mission = missions.door;
    store.setState({ ...state(more), hearthLit: true, hearthFlame: 1, gameStarted: true, coach: null, missionHere: null, playerPosition: { x: c.x * k, y: 60, z: c.z * k }, spineViews: { Card: () => null },
      missionViews: { Objective: MissionObjective, open: (s) => !!(s.missionHere && missionRuns()[s.missionHere]?.goal?.()), leaving: (s) => !!missionRuns()[s.missionHere]?.leaving?.() } });
    missions.tick();
    const line = render(<ObjectiveLine quests={[]} />).container.textContent, to = followed(S(), S().playerPosition, {});
    const box = render(<QuestLog quests={[]} onClose={() => {}} />).container, now = box.querySelector('[data-now]') ?? box.querySelector('.story-now');
    cleanup();
    return { line, journal: (now?.querySelector('em') ?? now)?.textContent, row: now?.dataset.step, to };
  };
  const mark = (id) => { const { x, z } = missionRuns()[id].mark(); return { kind: 'mission', x, z }; };
  const HOME = { kind: 'home', x: 0, z: 0 };

  it('has the treasure map on its page once there is one, for a hand with no M', () => {
    store.setState({ ...state({ missions: { maps: { heard: true, seen: true } } }), showQuestLog: true, spineViews: {}, missionViews: {} });
    render(<QuestLog quests={[]} onClose={() => {}} />).getByTestId('quest-sea-map').click();
    expect([S().showSeaMap, S().showQuestLog]).toEqual([true, false]);
  });
  it('before the first night: the day is theirs, with the night at the fire for whoever is ready, and home once dusk is near', () => {
    const first = (line, more) => [{ line, journal: line, row: 'night', to: HOME }, { questSpine: { index: 2 }, isDay: true, dawnRush: null, ...more }];
    for (const [says_, more] of [first('Look around, or start the night at the fire', { gameTime: 100 }), first('Night is coming. Go to the fire', { gameTime: 560 })]) {
      for (const id of ['bell', 'mirror']) expect(says(id, 75, more), id).toEqual(says_);
    }
    expect(says(null, 0, { questSpine: { index: 2 }, isDay: true, gameTime: 100 }).line).toBe('Ready? Start the night at the fire');
    // A friend may be anywhere, so nobody calls the night over them (input/talk.ts).
    company.friends = 1;
    try { expect(says('bell', 75, { questSpine: { index: 2 }, isDay: true, gameTime: 100 }).line).toBe('Look around, and be at the fire by dark'); } finally { company.friends = 0; }
  });
  it('by one place on the way to another: the one they look for', () => {
    expect(says('tower', 60, { missions: { bell: { heard: true } } })).toEqual({ line: 'Find the Sunken Bell', journal: 'Find the Sunken Bell', row: 'bell', to: mark('bell') });
  });
  it('by the place they look for, and in one they went into by themselves: its own next step', () => {
    const there = says('bell', 40, { missions: { bell: { heard: true } } });
    expect(there).toMatchObject({ row: 'bell', journal: there.line, to: mark('bell') });
    expect(there.line).toMatch(/^dig out the sand/);
    const inside = says('tower', 5, { missions: { bell: { heard: true }, tower: { heard: true, seen: true } } });
    expect(inside).toMatchObject({ row: 'tower', journal: inside.line });
    expect(inside.line).not.toBe('Find the Sunken Bell');
  });
  it('with a piece won: home, and the next place is not given away', () => {
    const rise = { line: 'Go home and see the ring rise', journal: 'Go home and see the ring rise', row: 'mirror', to: HOME }, bell = { heard: true, seen: true, done: true };
    expect(says(null, 0, { missions: { bell } })).toEqual(rise);
    expect(says('mirror', 70, { missions: { bell } })).toEqual(rise);
    expect(says(null, 0, { missions: { bell, mend: { ring: { bell: true } } } })).toMatchObject({ line: 'Listen for the next piece of the ring', journal: 'Listen for the next piece of the ring', row: 'mirror' });
  });
  it('at the foot of the tower, its hook just won and no door in that copy of it: how to get out, and once out, home', () => {
    const won = (at) => {
      const done = { heard: true, seen: true, done: true }, { x, y, z } = missionRuns().tower.world(at);
      store.setState({ missionHere: null, playerPosition: { x, y, z }, missions: { bell: done, mirror: done, pup: done, tower: { heard: true, done: true }, mend: { ring: { bell: true, mirror: true, pup: true } } } });
      missions.tick();
      const text = render(<ObjectiveLine quests={[]} />).container.textContent;
      cleanup();
      return text;
    };
    says('tower', 0, {});
    expect(won(toCopy('down', { x: 0, n: 1.62, z: -7 }))).toMatch(/turn the tower one last time/);
    expect(won(toCopy('up', { x: 0, n: 10 - 1.62, z: 0 }))).toMatch(/look up at the front door/);
    expect(won({ x: 0, h: 1.62, z: 22 })).toBe('Go home and see the ring rise');
  });
  it('with the last piece won: home, and only then is the ring whole', () => {
    const all = Object.fromEntries(['bell', 'mirror', 'pup', 'tower', 'maps', 'giant'].map((id) => [id, { done: true }]));
    expect(says(null, 0, { bossTier: 1, missions: all })).toMatchObject({ line: 'Go home and see the ring rise', journal: 'Go home and see the ring rise' });
    const ring = Object.fromEntries(Object.keys(all).map((id) => [id, true]));
    expect(says(null, 0, { bossTier: 1, missions: { ...all, mend: { ring } } }).journal).toMatch(/^The ring is whole/);
  });
  it('with a piece won and the dark at the fire: the fire first, and the ring once it is beaten', () => {
    const night = (siege, more = {}) => { const { line, journal, to } = says(null, 0, { missions: { bell: { done: true } }, isDay: false, siege: { night: 3, bearings: [], ...siege }, ...more }); return [line, journal, to]; };
    const fire = 'Keep them off the fire until dawn', rise = 'Go home and see the ring rise';
    expect(night({})).toEqual([fire, fire, HOME]);
    expect(night({ broken: true })).toEqual([rise, rise, HOME]);
  });
});
